"""
Entrypoint 2: LiveKit WebRTC transcription & real-time fact-checking worker.

Usage:
    python gemini_transcribe_agent.py dev
"""

import asyncio
import json
import math
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv
from google import genai
from google.genai import types
from livekit import rtc
from livekit.agents import AgentServer, JobContext, cli

from debate_ai.config import (
    GEMINI_API_KEY,
    TRANSCRIPTION_API_VERSION,
    TRANSCRIPTION_DRAIN_TIMEOUT_S,
    TRANSCRIPTION_FRAME_MS,
    TRANSCRIPTION_LANGUAGE_CODES,
    TRANSCRIPTION_MODEL,
    TRANSCRIPTION_SILENCE_MS,
    TRANSCRIPTION_SPEECH_RMS_THRESHOLD,
)
from debate_ai.db.debate_repo import (
    get_debate_transcription_context,
    is_valid_uuid,
    save_fact_check_results,
    save_final_transcript,
)
from debate_ai.services.fact_check_pipeline import process_transcript

ENV_PATH = Path(__file__).resolve().parent.parent / "web" / ".env.local"
load_dotenv(ENV_PATH)

client = genai.Client(
    api_key=GEMINI_API_KEY,
    http_options={"api_version": TRANSCRIPTION_API_VERSION},
)
server = AgentServer()

MODEL = TRANSCRIPTION_MODEL
LANGUAGE_TAG = ",".join(TRANSCRIPTION_LANGUAGE_CODES)


@dataclass(frozen=True)
class SpeakerContext:
    identity: str
    participant_id: str | None
    display_name: str
    role: str


def diagnostic(message: str):
    timestamp = datetime.now().isoformat(timespec="seconds")
    print(f"[{timestamp}] [diagnostic] {message}", flush=True)


def _parse_json_dict(raw: str | None) -> dict:
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {}
    except (json.JSONDecodeError, TypeError):
        return {}


def resolve_debate_id(ctx: JobContext) -> str | None:
    """Resolve real Debate UUID from dispatch metadata, room metadata, or room name."""
    job_meta = _parse_json_dict(getattr(ctx.job, "metadata", None))
    room_meta = _parse_json_dict(getattr(ctx.room, "metadata", None))

    for candidate in (
        job_meta.get("debateId"),
        job_meta.get("debate_id"),
        room_meta.get("debateId"),
        room_meta.get("debate_id"),
        ctx.room.name,
        getattr(getattr(ctx.job, "room", None), "name", None),
    ):
        if is_valid_uuid(candidate):
            return str(candidate).strip()

    return None


def resolve_speaker_context(participant: rtc.RemoteParticipant) -> SpeakerContext:
    """Extract DebateParticipant UUID, role, and display name from LiveKit participant."""
    meta = _parse_json_dict(getattr(participant, "metadata", None))

    raw_pid = (
        meta.get("participantId")
        or meta.get("participant_id")
        or participant.identity
    )
    participant_id = str(raw_pid).strip() if is_valid_uuid(raw_pid) else None

    display_name = (
        meta.get("displayName")
        or getattr(participant, "name", None)
        or participant.identity
    )
    role = str(meta.get("role") or "DEBATER").upper()

    return SpeakerContext(
        identity=participant.identity,
        participant_id=participant_id,
        display_name=str(display_name),
        role=role,
    )


def build_claim_context(debate_ctx: dict | None) -> str | None:
    """Build compact debate topic context for ASR-aware claim extraction."""
    if not debate_ctx:
        return None

    title = debate_ctx.get("title") or debate_ctx.get("topic") or ""
    summary = debate_ctx.get("core_summary") or debate_ctx.get("description") or ""
    concepts = debate_ctx.get("core_concepts") or []

    lines = []
    if title:
        lines.append(f"Debate Motion: {title}")
    if summary:
        lines.append(f"Topic Summary: {summary}")
    if concepts:
        lines.append(f"Key Domain Terms: {', '.join(concepts[:6])}")

    return "\n".join(lines) if lines else None


def describe_track(publication, participant):
    return (
        f"participant={participant.identity} track={publication.sid} "
        f"kind={rtc.TrackKind.Name(publication.kind)} "
        f"source={rtc.TrackSource.Name(publication.source)} "
        f"muted={publication.muted} subscribed={publication.subscribed}"
    )


async def run_fact_check_and_publish(
    text: str,
    speaker: SpeakerContext,
    timestamp: str,
    room: rtc.Room,
    debate_id: str | None,
    transcript_id: str | None,
    debate_context: str | None,
):
    """Run fact-checking in a worker thread, persist to Postgres, and publish to room."""
    try:
        results = await asyncio.to_thread(
            process_transcript,
            text,
            speaker.display_name,
            timestamp,
            debate_context,
            debate_id=debate_id,
        )
        if not results:
            return

        persisted_ids: list[dict[str, str]] = []
        if debate_id and transcript_id:
            try:
                persisted_ids = await asyncio.to_thread(
                    save_fact_check_results,
                    debate_id,
                    transcript_id,
                    speaker.participant_id,
                    results,
                    LANGUAGE_TAG,
                )
                diagnostic(
                    f"Persisted {len(persisted_ids)} fact-check result(s) for "
                    f"debate={debate_id} transcript={transcript_id}"
                )
            except Exception as db_exc:
                diagnostic(
                    f"DB persistence error for fact-checks (continuing broadcast): {db_exc}"
                )

        for idx, result in enumerate(results):
            enriched = {
                **result,
                "participantIdentity": speaker.identity,
                "participantId": speaker.participant_id,
                "displayName": speaker.display_name,
                "role": speaker.role,
                "transcriptId": transcript_id,
            }
            if idx < len(persisted_ids):
                enriched["claimId"] = persisted_ids[idx]["claimId"]
                enriched["factCheckResultId"] = persisted_ids[idx]["factCheckResultId"]

            await room.local_participant.publish_data(
                json.dumps(enriched).encode("utf-8"),
                reliable=True,
                topic="debate-fact-check",
            )
            diagnostic(
                f"Fact-check published: speaker={speaker.display_name} ({speaker.identity}) "
                f"verdict={result['verdict']} claim={result['normalizedClaim']!r}"
            )
    except Exception as exc:
        diagnostic(
            f"Fact-check error (transcription unaffected) for {speaker.identity}: {exc}"
        )


async def transcribe_track(
    track: rtc.Track,
    publication: rtc.RemoteTrackPublication,
    speaker: SpeakerContext,
    room: rtc.Room,
    debate_id: str | None,
    debate_context: str | None,
    track_stopped: asyncio.Event,
    mic_muted: asyncio.Event,
):
    diagnostic(f"Starting Gemini transcription worker: participant={speaker.identity}")
    audio_stream = rtc.AudioStream(
        track=track,
        sample_rate=16000,
        num_channels=1,
        frame_size_ms=TRANSCRIPTION_FRAME_MS,
    )
    audio_iter = audio_stream.__aiter__()
    fact_check_tasks: set[asyncio.Task] = set()
    utterances: asyncio.Queue[tuple[str, str] | None] = asyncio.Queue()

    async def publish_utterances():
        while (utterance := await utterances.get()) is not None:
            text, timestamp = utterance
            transcript_id = None
            persistence_debate_id = debate_id or (room.name if is_valid_uuid(room.name) else None)
            if persistence_debate_id:
                try:
                    transcript_id = await asyncio.to_thread(
                        save_final_transcript,
                        persistence_debate_id,
                        speaker.participant_id,
                        text,
                        LANGUAGE_TAG,
                        timestamp,
                    )
                    diagnostic(f"Transcript saved to Postgres: id={transcript_id}")
                except Exception as exc:
                    diagnostic(f"Transcript persistence failed (continuing broadcast): {exc}")

            message = {
                "type": "transcript",
                "transcriptId": transcript_id,
                "participantIdentity": speaker.identity,
                "participantId": speaker.participant_id,
                "displayName": speaker.display_name,
                "role": speaker.role,
                "text": text,
                "timestamp": timestamp,
                "language": LANGUAGE_TAG,
            }
            try:
                await room.local_participant.publish_data(
                    json.dumps(message).encode("utf-8"),
                    reliable=True,
                    topic="debate-transcript",
                )
                diagnostic(f"Transcript published: participant={speaker.identity}")
            except Exception as exc:
                diagnostic(f"Transcript broadcast failed: {exc}")
                continue

            task = asyncio.create_task(
                run_fact_check_and_publish(
                    text, speaker, timestamp, room, persistence_debate_id, transcript_id, debate_context
                )
            )
            fact_check_tasks.add(task)
            task.add_done_callback(fact_check_tasks.discard)

    def can_send_audio():
        return publication.subscribed and not (
            publication.muted or mic_muted.is_set() or track_stopped.is_set()
        )

    async def run_session(session):
        stop_event = asyncio.Event()
        finalized: list[str] = []
        interim = ""
        received_response = False
        saw_speech = False
        silence_ms = 0
        stream_ended = False
        draining = False

        def flush(include_interim=False):
            nonlocal interim
            if include_interim and interim:
                finalized.append(interim)
                interim = ""
            if finalized:
                utterances.put_nowait((
                    " ".join(finalized),
                    datetime.now(timezone.utc).isoformat(timespec="milliseconds"),
                ))
                finalized.clear()

        async def send_audio():
            nonlocal saw_speech, silence_ms, stream_ended
            frames_seen = 0
            frames_sent = 0
            peak_rms = 0.0
            while can_send_audio():
                try:
                    event = await asyncio.wait_for(audio_iter.__anext__(), timeout=0.25)
                except asyncio.TimeoutError:
                    continue
                except StopAsyncIteration:
                    track_stopped.set()
                    break

                if not can_send_audio():
                    break
                samples = event.frame.data
                rms = (
                    math.sqrt(sum(sample * sample for sample in samples) / len(samples)) / 32768
                    if samples else 0.0
                )
                peak_rms = max(peak_rms, rms)
                frames_seen += 1
                if rms >= TRANSCRIPTION_SPEECH_RMS_THRESHOLD:
                    saw_speech = True
                    silence_ms = 0
                    stream_ended = False
                elif saw_speech and not stream_ended:
                    silence_ms += TRANSCRIPTION_FRAME_MS
                if not stream_ended:
                    await session.send_realtime_input(
                        audio=types.Blob(data=bytes(samples), mime_type="audio/pcm;rate=16000")
                    )
                    frames_sent += 1
                    if silence_ms >= TRANSCRIPTION_SILENCE_MS:
                        flush()
                        await session.send_realtime_input(audio_stream_end=True)
                        stream_ended = True
                if frames_seen == 1 or frames_seen % 50 == 0:
                    diagnostic(
                        f"Gemini audio: participant={speaker.identity} frames={frames_seen} sent={frames_sent} "
                        f"rms={peak_rms:.5f} received_response={received_response}"
                    )
                    peak_rms = 0.0

        async def receive_transcripts():
            nonlocal received_response, interim
            while not stop_event.is_set():
                async for response in session.receive():
                    if not received_response:
                        diagnostic(f"First Gemini response received: participant={speaker.identity}")
                        received_response = True
                    content = response.server_content
                    if content is None:
                        continue
                    partial = content.interim_input_transcription
                    final = content.input_transcription
                    if partial and partial.text:
                        interim = partial.text.strip()
                    if final and final.text and final.text.strip():
                        finalized.append(final.text.strip())
                        interim = ""
                    if content.turn_complete or silence_ms >= TRANSCRIPTION_SILENCE_MS:
                        flush()
                    if draining and content.turn_complete:
                        return

        sender = asyncio.create_task(send_audio())
        receiver = asyncio.create_task(receive_transcripts())
        try:
            done, _ = await asyncio.wait((sender, receiver), return_when=asyncio.FIRST_COMPLETED)
            for task in done:
                task.result()

            # Save finalized text immediately and give Gemini a bounded chance to
            # return the last segment after the microphone stops.
            flush()
            draining = True
            if not receiver.done():
                try:
                    if not stream_ended:
                        await asyncio.wait_for(
                            session.send_realtime_input(audio_stream_end=True),
                            timeout=TRANSCRIPTION_DRAIN_TIMEOUT_S,
                        )
                    await asyncio.wait((receiver,), timeout=TRANSCRIPTION_DRAIN_TIMEOUT_S)
                    if receiver.done():
                        receiver.result()
                except asyncio.TimeoutError:
                    diagnostic(f"Timed out ending Gemini audio: participant={speaker.identity}")
        finally:
            flush(include_interim=not can_send_audio())
            stop_event.set()
            for task in (sender, receiver):
                if not task.done():
                    task.cancel()
            await asyncio.gather(sender, receiver, return_exceptions=True)

    publisher = asyncio.create_task(publish_utterances())
    language_codes = TRANSCRIPTION_LANGUAGE_CODES
    try:
        while publication.subscribed and not track_stopped.is_set():
            if publication.muted:
                try:
                    await asyncio.wait_for(audio_iter.__anext__(), timeout=0.25)
                except asyncio.TimeoutError:
                    continue
                except StopAsyncIteration:
                    break
                continue

            try:
                mic_muted.clear()
                # An empty language list enables multilingual auto-detection.
                config = types.LiveConnectConfig(
                    response_modalities=["TEXT"],
                    input_audio_transcription=types.AudioTranscriptionConfig(
                        language_codes=language_codes,
                    ),
                )
                async with client.aio.live.connect(model=MODEL, config=config) as session:
                    diagnostic(f"Gemini session connected: participant={speaker.identity} model={MODEL}")
                    await run_session(session)
            except Exception as exc:
                detail = str(exc).lower()
                if language_codes and "language" in detail and any(
                    reason in detail for reason in ("unsupported", "not supported", "invalid", "only one", "multiple", "reject")
                ):
                    language_codes = []
                    diagnostic("Gemini rejected language hints. Retrying with automatic detection.")
                    continue
                diagnostic(f"Gemini session failed: participant={speaker.identity} error={exc}")
                await asyncio.sleep(0.5)
    finally:
        utterances.put_nowait(None)
        await publisher
        await audio_stream.aclose()
        diagnostic(f"Transcription stopped: participant={speaker.identity}")


@server.rtc_session(agent_name="gemini-transcriber")
async def entrypoint(ctx: JobContext):
    ctx.log_context_fields = {"room": ctx.room.name}
    tracks: dict[str, tuple[asyncio.Task, asyncio.Event, asyncio.Event]] = {}
    tasks: set[asyncio.Task] = set()
    debate_id = resolve_debate_id(ctx)
    debate_context: str | None = None

    async def on_shutdown(reason):
        diagnostic(f"Job shutdown callback: room={ctx.room.name} reason={reason!r}")

    ctx.add_shutdown_callback(on_shutdown)

    @ctx.room.on("participant_connected")
    def on_participant_connected(participant):
        diagnostic(f"Participant connected: {participant.identity}")

    @ctx.room.on("participant_disconnected")
    def on_participant_disconnected(participant):
        diagnostic(f"Participant disconnected: {participant.identity}")

    @ctx.room.on("track_published")
    def on_track_published(publication, participant):
        diagnostic(f"Track published: {describe_track(publication, participant)}")

    @ctx.room.on("track_unsubscribed")
    def on_track_unsubscribed(track, publication, participant):
        diagnostic(f"Track unsubscribed: {describe_track(publication, participant)}")
        key = f"{participant.identity}:{track.sid}"
        existing = tracks.pop(key, None)
        if existing:
            existing[1].set()

    @ctx.room.on("track_subscription_failed")
    def on_track_subscription_failed(participant, track_sid, error):
        diagnostic(
            f"Track subscription failed: participant={participant.identity} "
            f"track={track_sid} error={error}"
        )

    @ctx.room.on("track_muted")
    def on_track_muted(participant, publication):
        diagnostic(f"Track muted: {describe_track(publication, participant)}")
        existing = tracks.get(f"{participant.identity}:{publication.sid}")
        if existing:
            existing[2].set()

    @ctx.room.on("track_unmuted")
    def on_track_unmuted(participant, publication):
        diagnostic(f"Track unmuted: {describe_track(publication, participant)}")

    @ctx.room.on("connection_state_changed")
    def on_connection_state_changed(state):
        diagnostic(f"Room connection state: {rtc.ConnectionState.Name(state)}")

    @ctx.room.on("disconnected")
    def on_disconnected(reason):
        diagnostic(f"Room disconnected: reason={rtc.DisconnectReason.Name(reason)}")

    @ctx.room.on("track_subscribed")
    def on_track_subscribed(track, publication, participant):
        diagnostic(f"Track subscribed: {describe_track(publication, participant)}")
        if track.kind != rtc.TrackKind.KIND_AUDIO:
            diagnostic("Skipping track: not audio")
            return

        if publication.source != rtc.TrackSource.SOURCE_MICROPHONE:
            diagnostic("Skipping track: source is not microphone")
            return

        speaker = resolve_speaker_context(participant)
        if speaker.role == "AUDIENCE":
            diagnostic(
                f"Skipping track: participant={speaker.identity} has role AUDIENCE"
            )
            return

        key = f"{participant.identity}:{track.sid}"
        existing = tracks.get(key)
        if existing and not existing[0].done():
            return

        track_stopped = asyncio.Event()
        mic_muted = asyncio.Event()
        task = asyncio.create_task(
            transcribe_track(
                track,
                publication,
                speaker,
                ctx.room,
                debate_id,
                debate_context,
                track_stopped,
                mic_muted,
            )
        )
        tracks[key] = (task, track_stopped, mic_muted)
        tasks.add(task)
        task.add_done_callback(tasks.discard)

    diagnostic(f"Connecting to LiveKit room: {ctx.room.name}")
    await ctx.connect()
    debate_id = debate_id or resolve_debate_id(ctx)
    if debate_id:
        try:
            db_ctx = await asyncio.to_thread(
                get_debate_transcription_context, debate_id
            )
            debate_context = build_claim_context(db_ctx)
        except Exception as ctx_exc:
            diagnostic(f"Debate context lookup skipped: {ctx_exc}")

    print(
        f"Gemini transcriber connected to room: {ctx.room.name} "
        f"(debate_id={debate_id or 'sandbox-mode'}, context={'loaded' if debate_context else 'none'})"
    )
    diagnostic(f"Existing remote participants: {len(ctx.room.remote_participants)}")
    for participant in ctx.room.remote_participants.values():
        diagnostic(
            f"Existing participant: {participant.identity} "
            f"tracks={len(participant.track_publications)}"
        )
        for publication in participant.track_publications.values():
            diagnostic(f"Existing track: {describe_track(publication, participant)}")

    try:
        await asyncio.Event().wait()
    finally:
        diagnostic(f"Entrypoint cleanup: transcription_tasks={len(tasks)}")
        for _, track_stopped, _ in tracks.values():
            track_stopped.set()
        await asyncio.gather(*tasks, return_exceptions=True)


if __name__ == "__main__":
    cli.run_app(server)
