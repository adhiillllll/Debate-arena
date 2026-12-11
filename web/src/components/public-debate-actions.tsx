"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export type DebateParticipation = {
  role: "MODERATOR" | "DEBATER" | "AUDIENCE";
  status: "APPROVED" | "INVITED" | "PENDING" | "REJECTED";
};

const button = "rounded-xl px-3 py-2 text-center text-xs font-semibold disabled:opacity-50";
const primary = `${button} bg-[#D9AD60] text-[#192F50] hover:bg-[#e6bd76]`;
const secondary = `${button} border border-[var(--shell-border)] hover:bg-current/5`;

export default function PublicDebateActions({ id, status, participant, onChange, precheck = false }: {
  id: string;
  status: string;
  participant: DebateParticipation | null;
  onChange: (participant: DebateParticipation) => void;
  precheck?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const base = `/debates/${id}`;

  async function join(action: "request_join" | "join_audience") {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ debateId: id, action }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not join this debate.");
      onChange(data.participant);
      if (action === "join_audience") router.push(`${base}/live`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not join this debate.");
    } finally {
      setBusy(false);
    }
  }

  if (participant?.status === "APPROVED") {
    const audience = participant.role === "AUDIENCE";
    const live = status === "LIVE" || audience;
    return <Link className={primary} href={`${base}/${live ? "live" : "precheck"}`}>
      {audience ? "Join as Audience →" : live ? "Rejoin Live →" : "Enter Precheck →"}
    </Link>;
  }
  if (participant?.status === "INVITED") {
    return <Link className={primary} href="/invitations">Accept Invite →</Link>;
  }

  return <div>
    <div className="flex flex-wrap items-center gap-2">
      {participant?.status === "PENDING"
        ? <button className={`${secondary} rounded-full`} type="button" disabled>Approval Pending...</button>
        : <button className={primary} type="button" disabled={busy} onClick={() => void join("request_join")}>
          {precheck ? "Request Debater Seat" : "Request to Debate"}
        </button>}
      <button className={secondary} type="button" disabled={busy} onClick={() => void join("join_audience")}
        title={participant?.status === "PENDING" ? "Withdraw your seat request and join as audience" : undefined}>
        {precheck ? "Join as Audience" : "Audience"}
      </button>
    </div>
    {error && <p className="mt-1 text-xs text-red-700 dark:text-red-300" role="alert">{error}</p>}
  </div>;
}
