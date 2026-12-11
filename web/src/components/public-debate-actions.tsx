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

export default function PublicDebateActions({ id, status, participant, onChange, variant }: {
  id: string;
  status: string;
  participant: DebateParticipation | null;
  onChange: (participant: DebateParticipation) => void;
  variant?: "precheck" | "discover" | "drawer";
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const precheck = variant === "precheck";
  const discover = variant === "discover";
  const drawer = variant === "drawer";
  const base = `/debates/${id}`;
  const primaryClass = drawer ? `${primary} block w-full py-3 text-sm` : primary;
  const audienceLink = <Link href={`${base}/live?as=audience`}
    className={drawer ? `${secondary} block w-full py-3 text-sm` : "px-1 py-2 text-xs font-semibold hover:underline"}>
    {drawer ? "Join as Audience" : "Audience"}
  </Link>;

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
      if (action === "join_audience") router.push(`${base}/live?as=audience`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not join this debate.");
    } finally {
      setBusy(false);
    }
  }

  const approved = participant?.status === "APPROVED";
  const audience = approved && participant.role === "AUDIENCE";
  const invited = participant?.status === "INVITED";
  const pending = participant?.status === "PENDING";
  const mainAction = approved
    ? <Link className={primaryClass} href={`${base}/${audience ? "live?as=audience" : status === "LIVE" ? "live" : "precheck"}`}>
      {audience ? "Join as Audience →" : status === "LIVE" ? "Rejoin Live →" : "Enter Precheck →"}
    </Link>
    : invited
      ? <Link className={primaryClass} href="/invitations">Accept Invite →</Link>
      : pending
        ? <button className={`${secondary} ${drawer ? "w-full py-3 text-sm" : "rounded-full"}`} type="button" disabled>
          {discover || drawer ? "Approval Pending" : "Approval Pending..."}
        </button>
        : <button className={primaryClass} type="button" disabled={busy} onClick={() => void join("request_join")}>
          {precheck ? "Request Debater Seat" : "Request to Debate"}
        </button>;

  return <div className={drawer ? "w-full" : undefined}>
    <div className={drawer ? "space-y-2" : "flex flex-wrap items-center gap-2"}>
      {mainAction}
      {!audience && (drawer || (discover && !approved)) && audienceLink}
      {!discover && !drawer && !approved && !invited && <button className={secondary} type="button" disabled={busy}
        onClick={() => void join("join_audience")}
        title={pending ? "Withdraw your seat request and join as audience" : undefined}>
        {precheck ? "Join as Audience" : "Audience"}
      </button>}
    </div>
    {error && <p className="mt-1 text-xs text-red-700 dark:text-red-300" role="alert">{error}</p>}
  </div>;
}
