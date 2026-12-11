"use client";

import { Suspense, use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { LiveKitRoom, RoomAudioRenderer, useRoomContext, useParticipants, useSpeakingParticipants, useLocalParticipant } from "@livekit/components-react";
import { RoomEvent } from "livekit-client";
import { FiChevronDown } from "react-icons/fi";
import { LiveTranscriptPanel, LiveFactCheckPanel, type LiveTranscriptItem, type LiveFactCheckItem, type RoomParticipantSummary } from "@/components/live-debate-panels";
import ThemeToggle from "@/components/theme-toggle";
import DebateJoinRequests, { type DebateJoinRequest } from "@/components/debate-join-requests";
import "./room.css";

const MIC_DEVICE_KEY = "debate-arena-mic-device";

function savedMicDevice() {
  try {
    return window.localStorage.getItem(MIC_DEVICE_KEY) || "default";
  } catch {
    return "default";
  }
}

type Role = RoomParticipantSummary["role"];
type SeatStatus = "APPROVED" | "PENDING" | "INVITED" | "DECLINED";
type Connection = { token: string; serverUrl: string; participant: { id: string; displayName: string; role: Role; status: SeatStatus; canPublish: boolean } };
type Round = { id: string; roundNumber: number; title: string; durationSeconds: number; startedAt: string | null; endedAt: string | null; pausedRemainingSeconds: number | null };
type DebateComment = { id: string; displayName: string; content: string; stance: string | null; createdAt: string };
type Snapshot = {
  debate: { title: string; topic: string; coreSummary: string | null; description: string | null; category: string | null; status: string; durationMinutes: number; maxDebaters: number; audienceCommentsEnabled: boolean };
  rounds: Round[]; participants: RoomParticipantSummary[]; transcripts: LiveTranscriptItem[]; factChecks: LiveFactCheckItem[];
  joinRequests: DebateJoinRequest[];
  myStatus: Exclude<SeatStatus, "DECLINED"> | "REJECTED" | null;
  sources: { title: string; url: string }[];
  comments: DebateComment[];
};
type Votes = { tally: { participantId: string; votes: number }[]; myVoteParticipantId: string | null };
type Peer = {
  id: string;
  name: string;
  username: string;
  status: "online" | "offline";
  debateParticipantStatus: "APPROVED" | "INVITED" | "PENDING" | "REJECTED" | null;
  debateRole: Role | null;
};
class RoomRequestError extends Error {
  constructor(message: string, readonly redirectTo?: string) {
    super(message);
  }
}
async function request<T>(url: string, method = "GET", body?: object): Promise<T> {
  const res = await fetch(url, { method, cache: "no-store", headers: body ? { "Content-Type": "application/json" } : undefined, body: body && JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new RoomRequestError(data.error || "Room request failed.", res.status === 410 ? data.redirectTo : undefined);
  return data;
}
function message(e: unknown) { return e instanceof Error ? e.message : "Room request failed."; }
function clock(seconds: number) {
  const value = Math.max(0, Math.ceil(seconds));
  return [Math.floor(value / 60), value % 60].map(n => String(n).padStart(2, "0")).join(":");
}

function RoomConnectionStatus({ error }: { error?: string }) {
  return <main className="arena-room flex min-h-screen items-center justify-center p-6">
    <div className="glass connection-card" role={error ? "alert" : "status"}>
      {!error && <span className="connection-spinner" aria-hidden="true" />}
      <span>{error || "Connecting to debate room..."}</span>
    </div>
  </main>;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<RoomConnectionStatus />}>
      <LiveDebateContent params={params} />
    </Suspense>
  );
}

function LiveDebateContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const spectating = useSearchParams().get("as") === "audience";
  return <RoomEntry key={`${id}:${spectating}`} id={id} spectating={spectating} />;
}
function RoomEntry({ id, spectating }: { id: string; spectating: boolean }) {
  const router = useRouter();
  const [entry, setEntry] = useState<{ connection: Connection; initial: Snapshot; deviceId: string }>();
  const [renewed, setRenewed] = useState<Connection>();
  const [error, setError] = useState("");
  const onConnectionError = useCallback((error: Error) => setError(message(error)), []);
  const getToken = useCallback(() => request<Connection>("/api/livekit-token", "POST", {
    debateId: id, ...(spectating ? { joinAs: "AUDIENCE" } : {}),
  }), [id, spectating]);
  const connect = useCallback(async () => {
    const connection = await getToken();
    const initial = await request<Snapshot>(`/api/debates/${id}/live`);
    return { connection, initial, deviceId: savedMicDevice() };
  }, [getToken, id]);
  const initialRequest = useRef<ReturnType<typeof connect> | null>(null);
  useEffect(() => {
    let active = true;
    initialRequest.current ??= connect();
    initialRequest.current.then(value => { if (active) setEntry(value); }).catch(error => {
      if (!active) return;
      if (error instanceof RoomRequestError && error.redirectTo) router.replace(error.redirectTo);
      else setError(message(error));
    });
    return () => { active = false; };
  }, [connect, router]);
  const renewal = useRef<Promise<void> | null>(null);
  const renew = useCallback(() => {
    renewal.current ??= getToken().then(setRenewed).finally(() => { renewal.current = null; });
    return renewal.current;
  }, [getToken]);
  if (!entry) return <RoomConnectionStatus error={error} />;
  const connection = renewed ?? entry.connection;
  const canSpeak = !spectating && connection.participant.canPublish;
  // LiveKit updates the connected participant's permissions and refreshes its session token.
  return <main className="arena-room"><LiveKitRoom token={entry.connection.token} serverUrl={entry.connection.serverUrl}
    audio={canSpeak} video={false} options={{ audioCaptureDefaults: { deviceId: entry.deviceId } }} onError={onConnectionError}>
    <Workspace id={id} initial={entry.initial} connection={connection} renew={renew} spectating={spectating} />
  </LiveKitRoom>{error && <p role="alert">{error}</p>}</main>;
}

function Workspace({ id, connection, initial, renew, spectating }: {
  id: string; connection: Connection; initial: Snapshot; renew: () => Promise<void>; spectating: boolean;
}) {
  const room = useRoomContext(), router = useRouter();
  const connected = useParticipants(), speakers = useSpeakingParticipants();
  const [snapshot, setSnapshot] = useState(initial);
  const [votes, setVotes] = useState<Votes>({ tally: [], myVoteParticipantId: null });
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sound, setSound] = useState(true);
  const [brief, setBrief] = useState(false);
  const [draft, setDraft] = useState("");
  const [postingComment, setPostingComment] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const base = `/api/debates/${id}`;
  const me = connection.participant;
  const mod = me.role === "MODERATOR", audience = me.role === "AUDIENCE";
  const { debate, rounds } = snapshot;
  const commentsOn = debate.audienceCommentsEnabled;
  const participants = snapshot.participants.filter(p => p.status === "APPROVED");
  const assignedDebaters = participants.filter(p => p.role === "DEBATER");
  const connectedById = new Map(connected.map(p => [p.identity, p]));
  const speakingIds = new Set(speakers.map(p => p.identity));
  const compactStage = assignedDebaters.length > 2;
  const round = rounds.find(r => r.startedAt && !r.endedAt);
  const paused = round?.pausedRemainingSeconds != null;
  const remaining = round?.pausedRemainingSeconds ??
    (round?.startedAt ? round.durationSeconds - Math.max(0, now - Date.parse(round.startedAt)) / 1000 : 0);
  const roundLabel = round ? `Round ${round.roundNumber} of ${rounds.length} · ${round.title}` : "Round timer";
  const roundControlsDisabled = busy || debate.status === "ENDED" || debate.status === "CANCELLED";
  const generation = useRef(0);
  const refreshRoomRoster = useCallback(async () => {
    const seq = ++generation.current;
    try {
      const [state, tally] = await Promise.all([request<Snapshot>(base + "/live?sync=1"), request<Votes>(base + "/vote")]);
      if (seq !== generation.current) return;
      const participant = state.participants.find(p => p.id === me.id);
      const status = state.myStatus === "REJECTED" ? "DECLINED" : state.myStatus;
      const role = spectating ? "AUDIENCE" : participant?.role ?? "AUDIENCE";
      setSnapshot(state);
      setVotes(tally);
      if (role !== me.role || (status && status !== me.status)) {
        if (role === "AUDIENCE" && me.canPublish) {
          await room.localParticipant.setMicrophoneEnabled(false).catch(error => {
            if (seq === generation.current) setError(message(error));
          });
        }
        if (seq === generation.current) await renew();
      }
    } catch (error) {
      if (seq !== generation.current) return;
      if (error instanceof RoomRequestError && error.redirectTo) router.replace(error.redirectTo);
      else setError(message(error));
    }
  }, [base, me, renew, room, router, spectating]);
  useEffect(() => {
    const invalidate = () => { generation.current += 1; };
    let pending: ReturnType<typeof setTimeout>;
    const schedule = () => { clearTimeout(pending); pending = setTimeout(() => void refreshRoomRoster(), 200); };
    const events = [RoomEvent.Connected, RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.Reconnected, RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.ParticipantPermissionsChanged] as const;
    for (const event of events) room.on(event, schedule);
    schedule();
    const poll = setInterval(schedule, 10000), timer = setInterval(() => setNow(Date.now()), 1000);
    return () => { invalidate(); clearInterval(timer); clearInterval(poll); clearTimeout(pending); for (const event of events) room.off(event, schedule); };
  }, [room, refreshRoomRoster]);
  async function action(body: object, voting = false) {
    setBusy(true); setError("");
    try {
      const { rounds: updatedRounds, debate: updatedDebate } = await request<{ rounds?: Round[]; debate?: { status: string } }>(
        base + (voting ? "/vote" : "/live"), voting ? "POST" : "PATCH", body
      );
      if (updatedDebate?.status === "ENDED" && mod) {
        router.replace(`/debates/${id}/report`);
        return;
      }
      if (updatedRounds) setSnapshot(current => ({ ...current, rounds: updatedRounds }));
      await refreshRoomRoster();
    }
    catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  async function postComment() {
    const content = draft.trim();
    if (!content || !commentsOn || postingComment) return;
    setPostingComment(true);
    setError("");
    try {
      await request(base + "/comments", "POST", { content });
      setDraft("");
      await refreshRoomRoster();
    } catch (e) {
      setError(message(e));
    } finally {
      setPostingComment(false);
    }
  }
  async function leave() { await room.disconnect(); router.replace(audience ? "/debates/discover" : "/debates"); }
  const progress = <progress aria-label="Round elapsed time" max={round?.durationSeconds || 1} value={round ? Math.min(round.durationSeconds, Math.max(0, round.durationSeconds - remaining)) : 0} />;
  const stages = <ol className="stages">{rounds.map(r => <li key={r.id} aria-current={round?.id === r.id ? "step" : undefined}>
    {mod ? <button disabled={roundControlsDisabled} title={r.title} onClick={() => action({ action: "start_round", roundId: r.id })}>{r.roundNumber}. {["Opening", "Main", "Rebuttal", "Closing"][r.roundNumber - 1] ?? r.title}</button> : <>{r.roundNumber}. {r.title} <time>{clock(r.durationSeconds)}</time></>}</li>)}</ol>;
  const transcript = <LiveTranscriptPanel initialUtterances={snapshot.transcripts} participants={assignedDebaters} audience={audience} />;
  const votesById = new Map(votes.tally.map(candidate => [candidate.participantId, candidate.votes]));
  const totalVotes = assignedDebaters.reduce((total, debater) => total + (votesById.get(debater.id) ?? 0), 0);
  const poll = <section className="glass"><header><h2>{audience ? "Audience Poll · Cast Your Vote" : "Audience Pulse & Live Poll"}</h2><small>{totalVotes} votes</small></header>
    {assignedDebaters.length === 0 && <p>Waiting for debaters.</p>}{assignedDebaters.map(debater => {
      const count = votesById.get(debater.id) ?? 0;
      const pct = totalVotes ? Math.round(100 * count / totalVotes) : 0;
      const voted = votes.myVoteParticipantId === debater.id;
      return <article key={debater.id}><header><strong>{debater.displayName}</strong><small>{connectedById.has(debater.id) ? "Online" : "Offline"} · {pct}% · {count} votes</small></header><progress max={100} value={pct} />
        {audience && <button className="cream" disabled={busy || voted} onClick={() => action({ participantId: debater.id }, true)}>{voted ? "Vote recorded" : "Cast Vote"}</button>}</article>;
    })}</section>;
  const discussion = <section className="glass"><header><h2>{audience ? "Live Audience Comments" : "Audience Comments & Pulse"}</h2>{mod && <button disabled={busy} aria-pressed={commentsOn} onClick={() => action({ action: "set_audience_comments", enabled: !commentsOn })}>Comments: {commentsOn ? "ON" : "OFF"}</button>}</header>
    {snapshot.comments.map(comment => <article key={comment.id}>
      <strong>{comment.displayName}</strong> {comment.stance && <small>{comment.stance}</small>}
      <time dateTime={comment.createdAt}>{new Date(comment.createdAt).toLocaleTimeString()}</time>
      <p>{comment.content}</p>
    </article>)}
    {!commentsOn && <p>The moderator has paused comments.</p>}
    {commentsOn && snapshot.comments.length === 0 && <p>No comments yet.</p>}
    {audience && <form onSubmit={e => { e.preventDefault(); void postComment(); }}>
      <input ref={input} aria-label="Audience comment" value={draft} onChange={e => setDraft(e.target.value)} placeholder="Write a comment" maxLength={1000} disabled={!commentsOn || postingComment} /><button disabled={!commentsOn || postingComment || !draft.trim()}>{postingComment ? "Posting…" : "Comment"}</button></form>}</section>;
  return <div className={"room-shell " + me.role.toLowerCase()}>
    <RoomAudioRenderer muted={!sound} />
    <header className="glass command">{audience && <button onClick={leave}>← Back to Discover</button>}<small className="status">{debate.status}</small>
      {audience ? <span>Listen-Only Audio</span> : <strong>{mod ? [debate.category, debate.durationMinutes + " min", `Debaters: ${assignedDebaters.length}/${debate.maxDebaters}`].filter(Boolean).join(" · ") : debate.title}</strong>}
      {mod && <Invite id={id} />}<span>{me.displayName} · {me.role}</span>
      <div className="room-theme-toggle"><ThemeToggle /></div>
      {(mod || audience) && <Link href={`/debates/${id}/report${mod && debate.status === "LIVE" ? "?generate=1" : ""}`}
        title={mod && debate.status === "LIVE" ? "End the debate and generate its report" : undefined}>Post-Debate Report →</Link>}
      {audience && <button onClick={leave}>Leave Room</button>}
      {mod && debate.status !== "ENDED" && <button className="danger" disabled={busy} onClick={() => action({ status: debate.status === "LIVE" ? "ENDED" : "LIVE" })}>{debate.status === "LIVE" ? "End Debate" : "Start Debate"}</button>}</header>
    {error && <p role="alert">{error}</p>}
    {me.status === "PENDING" && <p role="status">Your debater seat is awaiting moderator approval.</p>}
    {me.status === "DECLINED" && <p role="status">Your debater seat was declined. You can still watch as Audience.</p>}
    {me.status === "INVITED" && <p><Link href="/invitations" className="underline">Accept your invitation →</Link></p>}
    <div className="workspace"><div className="glass round">
      {audience && <><h1>{debate.title}</h1><p>{debate.coreSummary || debate.description || debate.topic}</p></>}
      {mod ? <>
        <div className="timer-capsule">
          <button type="button" aria-label={paused ? "Resume timer" : "Pause timer"} title={paused ? "Resume timer" : "Pause timer"}
            disabled={roundControlsDisabled || !round} onClick={() => action({ action: paused ? "RESUME" : "PAUSE", roundId: round?.id })}>{paused ? "▶" : "⏸"}</button>
          <div className="timer-display">
            <h2>{roundLabel}</h2>
            <b className="clock">{round ? clock(remaining) : "––:––"}</b>
            {progress}
          </div>
          <button type="button" aria-label="Restart timer" title="Restart timer" disabled={roundControlsDisabled || !round}
            onClick={() => action({ action: "RESTART", roundId: round?.id })}>↻</button>
        </div>
        <div className="timer-navigation">{stages}
          <button type="button" className="cream" disabled={roundControlsDisabled || (!!round && !rounds.some(r => r.roundNumber > round.roundNumber && !r.endedAt))}
            onClick={() => action({ action: "NEXT_ROUND", roundId: round?.id })}>Next Round →</button>
        </div>
        <details className="mt-3 rounded-xl border border-[var(--room-border)] px-3 py-2">
          <summary className="cursor-pointer text-sm font-semibold">
            Room Roster{snapshot.joinRequests.length > 0 && ` · Pending Requests (${snapshot.joinRequests.length})`}
          </summary>
          {snapshot.joinRequests.length > 0 && <DebateJoinRequests compact requests={snapshot.joinRequests} onResolved={requestId => {
            setSnapshot(current => ({ ...current, joinRequests: current.joinRequests.filter(item => item.id !== requestId) }));
            void refreshRoomRoster();
          }} />}
          <div className="mt-2 flex flex-wrap gap-2">
            {participants.map(p => {
              const peer = connectedById.get(p.id);
              return <small key={p.id}>
                {p.displayName} · {p.role} · <span className={peer ? "status" : undefined}>{peer ? "Online" : "Offline"}</span>
                {peer && p.role !== "AUDIENCE" && (peer.isMicrophoneEnabled ? " · Mic on " : " · Muted ")}
                {p.role !== "MODERATOR" && <button className="ml-1" disabled={busy} onClick={() => action({ participantId: p.id, role: p.role === "DEBATER" ? "AUDIENCE" : "DEBATER" })}>{p.role === "DEBATER" ? "Set Audience" : "Make Debater"}</button>}
              </small>;
            })}
          </div>
        </details>
      </> : <><header><h2>{roundLabel}{paused && " · Paused"}</h2><b className="clock">{round ? clock(remaining) : "––:––"}</b></header>{progress}</>}
    </div>
    {me.role === "DEBATER" && <section aria-label="Debater stage" className={`speaker-cards ${compactStage ? "grid-cols-2! lg:grid-cols-3! max-h-[35vh] overflow-y-auto p-1" : "grid-cols-1! sm:grid-cols-2! p-1"}`}>
      {assignedDebaters.map((debater, index) => {
        const online = connectedById.has(debater.id);
        const speaking = online && speakingIds.has(debater.id);
        return <article key={debater.id} className={`${compactStage ? "my-0! min-h-0! py-2!" : ""} ${speaking ? "speaking shadow-[0_0_12px_color-mix(in_srgb,var(--room-positive)_25%,transparent)]!" : ""}`}>
          <small>Debater {index + 1}</small>
          <b className={compactStage ? "avatar my-1! size-8! text-sm!" : "avatar"}>{debater.displayName.slice(0, 1)}</b>
          <strong>{debater.displayName}</strong>
          <p>{speaking ? "● Speaking" : online ? "Listening" : "Offline · Not joined yet"}</p>
        </article>;
      })}
    </section>}
    {transcript}{mod && <LiveFactCheckPanel debateId={id} initialItems={initial.factChecks} canModerate />}
    <aside>{me.role === "DEBATER" ? <section className="glass"><h2>Debate Progress</h2>{stages}</section> : poll}{discussion}</aside></div>
    {brief && <section className="glass brief" role="dialog" aria-label="Topic brief and sources"><header><h2>{debate.title}</h2><button onClick={() => setBrief(false)}>Close</button></header><p>{debate.coreSummary || debate.description || debate.topic}</p>
      {initial.sources.map(source => /^https?:\/\//i.test(source.url) && <a className="source" key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.title}</a>)}</section>}
    <nav className="dock" aria-label="Room controls">{audience ? <><button onClick={async () => { try { if (!sound) await room.startAudio(); setSound(!sound); } catch(e) { setError(message(e)); } }}>Sound {sound ? "On" : "Off"}</button><button onClick={() => input.current?.focus()}>Comment</button></> :
      <>{me.canPublish && participants.some(p => p.id === me.id && p.role === me.role) && <MicrophoneControls onError={setError} />}<button onClick={() => setBrief(!brief)}>{mod ? "Topic Brief & Sources" : "Topic Brief"}</button></>}
      <button className="danger" onClick={leave}>Leave</button></nav></div>;
}

function MicrophoneControls({ onError }: { onError: (error: string) => void }) {
  const room = useRoomContext();
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState(savedMicDevice);
  const [busy, setBusy] = useState(false);
  const [level, setLevel] = useState(0);
  const selectedDevice = devices.length && !devices.some(device => device.deviceId === deviceId)
    ? "default"
    : deviceId;

  useEffect(() => {
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices?.enumerateDevices) return;
    let active = true;
    let revision = 0;
    async function refreshDevices() {
      const request = ++revision;
      try {
        const available = await mediaDevices.enumerateDevices();
        if (active && request === revision) {
          setDevices(available.filter(device => device.kind === "audioinput" && device.deviceId));
        }
      } catch (error) {
        if (active && request === revision) onError(message(error));
      }
    }
    void refreshDevices();
    mediaDevices.addEventListener("devicechange", refreshDevices);
    return () => {
      active = false;
      mediaDevices.removeEventListener("devicechange", refreshDevices);
    };
  }, [isMicrophoneEnabled, onError]);

  useEffect(() => {
    if (!isMicrophoneEnabled) return;
    const timer = setInterval(() => setLevel(localParticipant.audioLevel), 100);
    return () => clearInterval(timer);
  }, [isMicrophoneEnabled, localParticipant]);

  async function switchDevice(nextDevice: string) {
    setBusy(true);
    onError("");
    try {
      if (!await room.switchActiveDevice("audioinput", nextDevice)) {
        throw new Error("Could not switch microphones.");
      }
      setDeviceId(nextDevice);
      try {
        window.localStorage.setItem(MIC_DEVICE_KEY, nextDevice);
      } catch {
        // Device selection still applies when storage is disabled.
      }
    } catch (error) {
      onError(message(error));
    } finally {
      setBusy(false);
    }
  }

  async function toggleMic() {
    setBusy(true);
    onError("");
    try {
      await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled, { deviceId: selectedDevice });
      setLevel(0);
    } catch (error) {
      onError(message(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-1">
      <button type="button" aria-pressed={isMicrophoneEnabled} disabled={busy} onClick={toggleMic}>
        Mic {isMicrophoneEnabled ? "On" : "Off"}
        {isMicrophoneEnabled && <span aria-hidden="true" className="ml-2 inline-block h-1.5 w-8 overflow-hidden rounded-full bg-emerald-950/20 align-middle">
          <span className="block h-full origin-left bg-emerald-600 transition-transform duration-100" style={{ transform: `scaleX(${Math.min(1, Math.max(0, level))})` }} />
        </span>}
      </button>
      <label className="relative grid min-h-8 min-w-8 place-items-center rounded-lg bg-black/10 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-current">
        <FiChevronDown aria-hidden="true" />
        <select aria-label="Microphone device" disabled={busy} value={selectedDevice} onChange={event => void switchDevice(event.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0">
          <option value="default">Default microphone</option>
          {selectedDevice !== "default" && !devices.some(device => device.deviceId === selectedDevice) &&
            <option value={selectedDevice}>Saved microphone</option>}
          {devices.filter(device => device.deviceId !== "default").map((device, index) =>
            <option key={device.deviceId} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</option>)}
        </select>
      </label>
    </div>
  );
}

function Invite({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [result, setResult] = useState<{ query: string; peers: Peer[]; error?: string }>();
  const [linkFeedback, setLinkFeedback] = useState("");
  const [invitingId, setInvitingId] = useState<string>();
  const [peerFeedback, setPeerFeedback] = useState<Record<string, string>>({});
  const query = search.trim();
  const listing = result?.query === query ? result : undefined;

  useEffect(() => {
    if (!open) return;
    let active = true;
    const params = new URLSearchParams({ friendsOnly: "true", debateId: id, q: query });
    const timer = setTimeout(async () => {
      try {
        const { peers } = await request<{ peers: Peer[] }>(`/api/friends?${params}`);
        if (active) setResult({ query, peers });
      } catch (error) {
        if (active) setResult({ query, peers: [], error: message(error) });
      }
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id, open, query]);

  async function invite(peer: Peer, role: "DEBATER" | "AUDIENCE") {
    if (invitingId) return;
    setInvitingId(peer.id);
    setPeerFeedback(current => ({ ...current, [peer.id]: "" }));
    try {
      await request("/api/invitations", "POST", { debateId: id, targetUserId: peer.id, role });
      setResult(current => current && ({
        ...current,
        peers: current.peers.map(p => p.id === peer.id
          ? { ...p, debateParticipantStatus: "INVITED", debateRole: role }
          : p),
      }));
      setPeerFeedback(current => ({ ...current, [peer.id]: `Invitation sent to ${peer.name} as ${role === "DEBATER" ? "Debater" : "Audience"}.` }));
    } catch (e) {
      setPeerFeedback(current => ({ ...current, [peer.id]: message(e) }));
    } finally {
      setInvitingId(undefined);
    }
  }

  async function copy(path: string) {
    try { await navigator.clipboard.writeText(`${window.location.origin}/debates/${id}/${path}`); setLinkFeedback("Link copied."); } catch(e) { setLinkFeedback(message(e)); }
  }

  return <div className="invite">
    <button className="cream" aria-expanded={open} onClick={() => {
      if (!open) {
        setResult(undefined);
        setLinkFeedback("");
        setPeerFeedback({});
      }
      setOpen(!open);
    }}>Invite Peers & Links</button>
    {open && <section className="glass popover">
      <h2>Invite Arena Peers</h2>
      <input aria-label="Search Arena Peers" placeholder="Search name or @username" value={search}
        onChange={event => setSearch(event.target.value)} />
      {!listing && <p role="status">Loading Arena Peers...</p>}
      {listing?.error && <p role="alert">{listing.error}</p>}
      {listing && !listing.error && !listing.peers.length && <p>{query ? "No matching Arena Peers." : "No accepted peers available."}</p>}
      {listing?.peers.map(peer => {
        const statusLabel = peer.debateParticipantStatus === "APPROVED" ? "In Roster"
          : peer.debateParticipantStatus === "INVITED" ? "Invited"
          : peer.debateParticipantStatus === "PENDING" ? "Pending" : null;
        return <article key={peer.id} className="invite-peer">
          <div className="invite-peer-row">
            <span className="invite-peer-avatar" aria-hidden="true">{peer.name.slice(0, 1).toUpperCase()}</span>
            <div className="invite-peer-name" title={`${peer.name} (${peer.username})`}>
              <strong>{peer.name}</strong><span>{peer.username}</span>
            </div>
            <small className={peer.status === "online" ? "status" : "invite-offline"}>{peer.status === "online" ? "Online" : "Offline"}</small>
            {statusLabel
              ? <small title={peer.debateRole ?? undefined}>{statusLabel}</small>
              : <div className="invite-peer-actions">
                <button disabled={!!invitingId} onClick={() => invite(peer, "DEBATER")}>Debater</button>
                <button disabled={!!invitingId} onClick={() => invite(peer, "AUDIENCE")}>Audience</button>
              </div>}
          </div>
          {(invitingId === peer.id || peerFeedback[peer.id]) && <p role="status">{invitingId === peer.id ? "Sending invitation…" : peerFeedback[peer.id]}</p>}
        </article>;
      })}
      <button onClick={() => copy("precheck")}>Copy Debater Precheck Link</button>
      <button onClick={() => copy("live?as=audience")}>Copy Audience Link</button>
      {linkFeedback && <p role="status">{linkFeedback}</p>}
    </section>}
  </div>;
}
