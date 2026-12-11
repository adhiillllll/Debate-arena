"use client";

import { useEffect, useMemo, useState } from "react";
import { useRoomContext } from "@livekit/components-react";
import { RoomEvent, type RemoteParticipant } from "livekit-client";

export type LiveTranscriptItem = {
  id?: string;
  transcriptId?: string | null;
  participantIdentity: string;
  participantId?: string | null;
  displayName?: string;
  role?: string;
  text: string;
  timestamp: string;
  language?: string;
};

export type FactCheckVerdict =
  | "SUPPORTED"
  | "REFUTED"
  | "PARTIALLY_SUPPORTED"
  | "CONTRADICTORY_EVIDENCE"
  | "INSUFFICIENT_EVIDENCE";

export type FactCheckSource = {
  chunkId: string;
  sourceId: string;
  chunkIndex: number;
  similarity: number;
  title: string;
  url: string;
  content: string;
};

export type LiveFactCheckItem = {
  localId: string;
  claimId?: string;
  factCheckResultId?: string;
  participantIdentity: string;
  participantId?: string | null;
  displayName?: string;
  role?: string;
  originalText: string;
  normalizedClaim: string;
  verdict: FactCheckVerdict;
  confidence: number;
  uncertaintyNote?: string;
  explanation: string;
  timestamp: string;
  sources: FactCheckSource[];
  reviewStatus: "PENDING" | "REVIEWED" | "DISMISSED";
};

export type RoomParticipantSummary = {
  id: string;
  userId: string;
  role: "MODERATOR" | "DEBATER" | "AUDIENCE";
  status: "APPROVED";
  displayName: string;
};

const VERDICT_STYLES: Record<
  FactCheckVerdict,
  { label: string; badgeClass: string }
> = {
  SUPPORTED: {
    label: "Supported by Evidence",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  REFUTED: {
    label: "Contradicted by Evidence",
    badgeClass: "bg-red-100 text-red-800 border-red-200",
  },
  PARTIALLY_SUPPORTED: {
    label: "Partially Supported",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
  },
  CONTRADICTORY_EVIDENCE: {
    label: "Conflicting Evidence",
    badgeClass: "bg-orange-100 text-orange-800 border-orange-200",
  },
  INSUFFICIENT_EVIDENCE: {
    label: "Insufficient Evidence",
    badgeClass: "bg-slate-200 text-slate-700 border-slate-300",
  },
};

function isSafeHttpUrl(url: string): boolean {
  return url.startsWith("https://") || url.startsWith("http://");
}

export function LiveTranscriptPanel({
  initialUtterances,
  participants = [],
  audience = false,
}: {
  initialUtterances: LiveTranscriptItem[];
  participants?: RoomParticipantSummary[];
  audience?: boolean;
}) {
  const room = useRoomContext();
  const [liveUtterances, setLiveUtterances] = useState<LiveTranscriptItem[]>([]);
  const transcripts = useMemo(() => {
    const byId = new Map<string, LiveTranscriptItem>();
    const withoutId = new Map<string, LiveTranscriptItem>();
    const identified = new Set<string>();
    for (const item of [...initialUtterances, ...liveUtterances]) {
      const fingerprint = JSON.stringify([
        item.participantId ?? item.participantIdentity,
        Date.parse(item.timestamp) || item.timestamp,
        item.text,
      ]);
      const id = item.transcriptId || item.id;
      if (id) {
        byId.set(id, item);
        identified.add(fingerprint);
        withoutId.delete(fingerprint);
      } else if (!identified.has(fingerprint)) {
        withoutId.set(fingerprint, item);
      }
    }
    return [...byId.values(), ...withoutId.values()].sort(
      (a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)
    );
  }, [initialUtterances, liveUtterances]);

  useEffect(() => {
    const handleDataReceived = (
      payload: Uint8Array,
      participant: RemoteParticipant | undefined,
      _kind: unknown,
      topic?: string
    ) => {
      if (topic !== "debate-transcript" || !participant?.isAgent) return;

      try {
        const decoded = new TextDecoder().decode(payload);
        const message = JSON.parse(decoded) as LiveTranscriptItem & {
          type?: string;
        };

        if (
          message.type !== "transcript" ||
          !message.participantIdentity ||
          !message.text
        ) {
          return;
        }

        setLiveUtterances(previous => [...previous, message]);
      } catch (error) {
        console.error("Failed to parse transcript:", error);
      }
    };

    room.on(RoomEvent.DataReceived, handleDataReceived);
    return () => {
      room.off(RoomEvent.DataReceived, handleDataReceived);
    };
  }, [room]);

  const speakerGroups = participants
    .filter(p => p.role === "DEBATER")
    .map(p => ({ participant: p, items: [] as LiveTranscriptItem[] }));
  const groupsById = new Map(speakerGroups.map(group => [group.participant.id, group]));
  const otherTranscripts = [];
  for (const item of transcripts) {
    const group = groupsById.get(item.participantId ?? "") ?? groupsById.get(item.participantIdentity);
    if (group) group.items.push(item);
    else otherTranscripts.push(item);
  }

  return (
    <section className="glass">
      <header><h2>{audience ? "Live Debate Transcript" : "Live Bilingual Transcript"}</h2><small>en-IN / ml-IN</small></header>
      <p>{transcripts.length} utterances</p>
      <div className="speaker-columns">
        {speakerGroups.map(({ participant, items }) => (
          <article key={participant.id}>
            <strong>{participant.displayName}</strong>
            {items.length ? items.map((item, index) => (
              <p key={item.transcriptId || index}><time>{new Date(item.timestamp).toLocaleTimeString()}</time>{item.text}</p>
            )) : <p>Waiting for speech…</p>}
          </article>
        ))}
      </div>
      {otherTranscripts.map((item, index) => (
        <article key={item.transcriptId || index}>
          <time>{new Date(item.timestamp).toLocaleTimeString()}</time>
          <strong>{item.displayName || "Speaker"}</strong>
          <p>{item.text}</p>
        </article>
      ))}
    </section>
  );
}

export function LiveFactCheckPanel({
  debateId,
  initialItems = [],
  canModerate = false,
}: {
  debateId?: string;
  initialItems?: LiveFactCheckItem[];
  canModerate?: boolean;
}) {
  const room = useRoomContext();
  const [items, setItems] = useState<LiveFactCheckItem[]>(initialItems);
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    const handleDataReceived = (
      payload: Uint8Array,
      participant: RemoteParticipant | undefined,
      _kind: unknown,
      topic?: string
    ) => {
      if (topic !== "debate-fact-check" || !participant?.isAgent) return;

      try {
        const decoded = new TextDecoder().decode(payload);
        const message = JSON.parse(decoded) as Omit<
          LiveFactCheckItem,
          "localId" | "reviewStatus"
        > & { type?: string };

        if (
          message.type !== "fact_check" ||
          !message.participantIdentity ||
          !message.normalizedClaim
        ) {
          return;
        }

        const card: LiveFactCheckItem = {
          ...message,
          sources: Array.isArray(message.sources) ? message.sources : [],
          localId:
            message.factCheckResultId ??
            `${message.timestamp}-${Math.random().toString(36).slice(2, 8)}`,
          reviewStatus: "PENDING",
        };

        setItems((previous) => [card, ...previous]);
      } catch (error) {
        console.error("Failed to parse fact-check payload:", error);
      }
    };

    room.on(RoomEvent.DataReceived, handleDataReceived);
    return () => {
      room.off(RoomEvent.DataReceived, handleDataReceived);
    };
  }, [room]);

  async function updateReviewStatus(
    item: LiveFactCheckItem,
    status: "REVIEWED" | "DISMISSED"
  ) {
    const previousStatus = item.reviewStatus;

    // Optimistic UI update
    setItems((previous) =>
      previous.map((entry) =>
        entry.localId === item.localId
          ? { ...entry, reviewStatus: status }
          : entry
      )
    );

    if (!debateId || !item.factCheckResultId) {
      return;
    }

    setSavingId(item.localId);
    try {
      const response = await fetch(`/api/debates/${debateId}/live`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "review_fact_check",
          factCheckResultId: item.factCheckResultId,
          reviewStatus: status,
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to persist moderator review status.");
      }
    } catch (err) {
      console.error("Fact-check review persistence failed:", err);
      setItems((previous) =>
        previous.map((entry) =>
          entry.localId === item.localId
            ? { ...entry, reviewStatus: previousStatus }
            : entry
        )
      );
    } finally {
      setSavingId(null);
    }
  }

  return <section className="glass"><header><h2>AI Evidence Assistant Queue</h2><small>{items.length} claims analyzed</small></header>
    {items.length === 0 && <p>Waiting for a factual claim…</p>}
    {items.map(item => <article key={item.localId}>
      <header><strong>{item.displayName || item.participantIdentity}</strong><small>{VERDICT_STYLES[item.verdict]?.label || item.verdict}</small></header>
      <blockquote>{item.normalizedClaim}</blockquote><p>{item.explanation}</p>
      {item.uncertaintyNote && <p><em>Uncertainty Note: {item.uncertaintyNote}</em></p>}
      {item.sources.map(source => isSafeHttpUrl(source.url) ? <a className="source" key={source.chunkId} href={source.url} target="_blank" rel="noreferrer">{source.title}</a> : <small key={source.chunkId}>{source.title}</small>)}
      {canModerate && <footer><button disabled={savingId === item.localId || item.reviewStatus === "REVIEWED"} onClick={() => updateReviewStatus(item, "REVIEWED")}>{item.reviewStatus === "REVIEWED" ? "Reviewed ✓" : "Mark Reviewed ✓"}</button>
      <button disabled={savingId === item.localId || item.reviewStatus === "DISMISSED"} onClick={() => updateReviewStatus(item, "DISMISSED")}>{item.reviewStatus === "DISMISSED" ? "Dismissed" : "Dismiss"}</button></footer>}
    </article>)}
  </section>;
}
