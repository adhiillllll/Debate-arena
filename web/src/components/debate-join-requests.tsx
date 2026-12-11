"use client";

import { useState } from "react";

export type DebateJoinRequest = { id: string; displayName: string; debateTitle?: string };

const decisions = [
  ["ACCEPT_DEBATER", "Accept as Debater"],
  ["MOVE_TO_AUDIENCE", "Move to Audience"],
  ["DECLINE", "Decline"],
] as const;

export default function DebateJoinRequests({ requests, onResolved, compact = false }: {
  requests: DebateJoinRequest[];
  onResolved: (id: string) => void;
  compact?: boolean;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; message: string } | null>(null);

  async function decide(id: string, decision: (typeof decisions)[number][0]) {
    setBusyId(id);
    setError(null);
    try {
      const response = await fetch("/api/invitations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ participantId: id, decision }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not update this join request.");
      onResolved(id);
      window.dispatchEvent(new Event("invitations-changed"));
    } catch (error) {
      setError({ id, message: error instanceof Error ? error.message : "Could not update this join request." });
    } finally {
      setBusyId(null);
    }
  }

  return <section className={compact ? "mt-3" : "shell-glass mb-8 border-[#D9AD60]/50 p-5"}>
    <h2 className="text-base font-bold">{compact ? "Pending Requests" : "Public Debate Join Requests"} ({requests.length})</h2>
    {requests.length === 0 && <p className="mt-2 text-sm opacity-75">No pending requests.</p>}
    <ul className="mt-2 space-y-2">
      {requests.map(request => <li key={request.id} className="rounded-xl bg-current/5 px-3 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold">{request.displayName}</div>
            {request.debateTitle && <div className="text-xs opacity-75">{request.debateTitle}</div>}
          </div>
          <div className="flex flex-wrap gap-2">
            {decisions.map(([decision, label]) => <button
              key={decision} type="button" disabled={busyId !== null}
              onClick={() => void decide(request.id, decision)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${decision === "ACCEPT_DEBATER" ? "cream border-[#D9AD60] bg-[#D9AD60] text-[#192F50]" : "border-current/20 hover:bg-current/5"}`}
            >{label}</button>)}
          </div>
        </div>
        {error?.id === request.id && <p className="mt-1 text-xs text-red-700 dark:text-red-300" role="alert">{error.message}</p>}
      </li>)}
    </ul>
  </section>;
}
