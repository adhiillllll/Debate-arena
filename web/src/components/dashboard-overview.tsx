"use client";

import { createContext, useContext, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { FiBell, FiFileText, FiMessageSquare, FiSearch, FiUsers } from "react-icons/fi";
import { LuShieldCheck } from "react-icons/lu";
import { SidebarAccount } from "@/components/dashboard-sidebar";

type DebateRow = { id: string; title: string; status: string; role: string };
type PublicArenaRow = {
  id: string;
  title: string;
  category: string;
  status: string;
  approvedCount: number;
  maxDebaters: number;
};
type RecentClaimRow = {
  id: string;
  debateId: string;
  verdict: string;
  claimText: string;
  debateTitle: string;
};
type Overview = {
  upcoming: number;
  completed: number;
  friends: number;
  debates: DebateRow[];
  reports: { debateId: string; title: string; date: string }[];
  publicDebates: PublicArenaRow[];
  recentClaims: RecentClaimRow[];
};
const DashboardSnapshot = createContext<Overview | null>(null);

export function DashboardProvider({ overview, account, children }: {
  overview: Overview; account: { name: string; pending: number }; children: ReactNode;
}) {
  return <SidebarAccount.Provider value={account}><DashboardSnapshot.Provider value={overview}>{children}</DashboardSnapshot.Provider></SidebarAccount.Provider>;
}

type Room = { id: string; title: string; category: string; role: string };
type Metrics = { hosted: number; joined: number; claims: number; reports: number };

const goldButton = "inline-flex shrink-0 items-center rounded-xl bg-[#D9AD60] px-4 py-2 text-sm font-semibold text-[#192F50] hover:bg-[#e6bd76]";
const card = "shell-glass rounded-2xl! px-4 py-3 sm:px-5";
const reportDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
const utility = "relative grid size-10 shrink-0 place-items-center rounded-full border border-[var(--shell-border)] bg-[var(--shell-surface)] backdrop-blur-sm hover:border-[#D9AD60]";

function getVerdictBadge(verdict: string) {
  if (verdict === "SUPPORTED") {
    return {
      label: "SUPPORTED",
      className: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200",
    };
  }
  if (verdict === "REFUTED") {
    return {
      label: "CONTRADICTED",
      className: "bg-red-500/15 text-red-800 dark:text-red-200",
    };
  }
  return {
    label: "INSUFFICIENT EVIDENCE",
    className: "bg-amber-500/15 text-amber-800 dark:text-amber-200",
  };
}
type PublicDebate = { id: string; title: string; topic: string; description: string | null; status: string; report: { id: string } | null };

function DashboardUtilities({ name, pending }: { name: string; pending: number }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<PublicDebate[] | null>(null);
  const [error, setError] = useState("");
  const [searching, setSearching] = useState(false);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = query.trim().toLowerCase();
    if (!term || searching) return;
    setSearching(true);
    setMatches(null);
    setError("");
    try {
      const response = await fetch("/api/debates");
      if (!response.ok) throw new Error("Search unavailable.");
      const { debates }: { debates: PublicDebate[] } = await response.json();
      setMatches(debates.filter(debate =>
        [debate.title, debate.topic, debate.description].some(value => value?.toLowerCase().includes(term))
      ).slice(0, 5));
    } catch {
      setError("Search unavailable. Try again or browse public arenas.");
    } finally {
      setSearching(false);
    }
  }

  return (
    <div className="relative z-10 flex items-center justify-end gap-2">
      {open && <form onSubmit={search} className="flex min-w-0 gap-2">
        <input id="dashboard-search" type="search" autoFocus required maxLength={120} value={query} readOnly={searching}
          onChange={event => { setQuery(event.target.value); setMatches(null); setError(""); }}
          aria-label="Search public debates and topics" placeholder="Search debates"
          className="w-full max-w-56 rounded-full border border-[var(--shell-border)] px-3 py-2 text-sm" />
        <button type="submit" className="shrink-0 rounded-full border border-[var(--shell-border)] px-3 text-sm hover:bg-current/5 disabled:opacity-60" disabled={searching}>Search</button>
      </form>}
      <button type="button" aria-label={open ? "Close search" : "Open search"} aria-expanded={open}
        className={utility} onClick={() => setOpen(!open)}><FiSearch aria-hidden="true" /></button>
      <Link href="/invitations" aria-label={pending > 0 ? `Invitations, ${pending} pending` : "Invitations"} className={utility}>
        <FiBell aria-hidden="true" />
        {pending > 0 && <span className="absolute top-1 right-1 size-2 rounded-full bg-[#D9AD60]" aria-hidden="true" />}
      </Link>
      <Link href="/profile" aria-label="My profile" className={`${utility} text-sm font-bold`}>{name.replace(/^@/, "").slice(0, 1).toUpperCase()}</Link>
      {open && (searching || error || matches) && <div className="absolute top-full right-0 mt-2 w-full max-w-sm rounded-2xl border border-[var(--shell-border)] bg-[var(--shell-field)] p-3 shadow-lg" aria-live="polite">
        {searching ? <p>Searching…</p> : error ? <p>{error}</p> : matches?.length ?
          <ul>{matches.map(debate => <li key={debate.id}>
            <Link className="block rounded-lg p-2 text-sm hover:bg-current/5" href={`/debates/${debate.id}/${debate.status === "LIVE" ? "live" : debate.report ? "report" : "precheck"}`}>{debate.title}</Link>
          </li>)}</ul> : <p>No matching public debates.</p>}
        <Link href="/debates/discover" className="mt-2 inline-block text-sm underline">Browse public arenas</Link>
      </div>}
    </div>
  );
}

export default function DashboardOverview({ live, upcoming, metrics }: {
  live: Room | null; upcoming: Room[]; metrics: Metrics;
}) {
  const data = useContext(DashboardSnapshot);
  const account = useContext(SidebarAccount);
  if (!data || !account) return null;

  const hasLive = Boolean(live);
  const rowsPerCard = hasLive ? 2 : 3;

  const stats = [
    ["Debates hosted", metrics.hosted, FiMessageSquare],
    ["Sessions joined", metrics.joined, FiUsers],
    ["Claims checked", metrics.claims, LuShieldCheck],
    ["Reports", metrics.reports, FiFileText],
  ] as const;

  return (
    <div className="space-y-3.5">
      <DashboardUtilities name={account.name} pending={account.pending} />
      <header className="flex flex-wrap items-center justify-between gap-3 lg:flex-nowrap">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl lg:truncate" title={`Welcome back, ${account.name}.`}>Welcome back, {account.name}.</h1>
          <p className="mt-1 text-sm opacity-75">Ready to challenge an idea today?</p>
        </div>
        <Link className={goldButton} href="/debates/create">+ Create debate</Link>
      </header>

      {live && <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#D9AD60]/50 bg-[#D9AD60]/10 px-5 py-2.5 lg:flex-nowrap">
        <div className="min-w-0">
          <div className="mb-1.5 flex items-center gap-3 text-xs font-semibold">
            <span className="text-emerald-800 dark:text-emerald-200">● LIVE NOW</span>
            <span className="rounded-full border border-[var(--shell-border)] px-2 py-0.5">{live.role}</span>
          </div>
          <h2 className="text-xl font-bold lg:truncate" title={live.title}>{live.title}</h2>
          <p className="text-sm opacity-75 lg:truncate" title={live.category}>{live.category}</p>
        </div>
        <Link className={goldButton} href={`/debates/${live.id}/live`}>Rejoin room →</Link>
      </section>}
      {!live && <section className={`${card} flex flex-wrap items-center justify-between gap-3`}>
        <div>
          <h2 className="text-lg font-bold">Ready for your next round?</h2>
          {account.pending > 0 && <p className="text-sm opacity-75">{account.pending} pending invitation{account.pending === 1 ? "" : "s"}</p>}
        </div>
        {account.pending > 0
          ? <Link className={goldButton} href="/invitations">Review invitations →</Link>
          : <div className="flex flex-wrap items-center gap-3">
            <Link className={goldButton} href="/debates/create">Start a new debate →</Link>
            <Link className="text-sm font-semibold hover:underline" href="/debates/discover">Browse public arenas</Link>
          </div>}
      </section>}

      {/* Row 1: Upcoming debates + Recent reports */}
      <div className="grid gap-3.5 lg:grid-cols-2">
        <section className={card}>
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold">Upcoming debates</h2>
            <Link className="text-sm hover:underline" href="/debates">View all →</Link>
          </header>
          {upcoming.length ? <ul className="mt-2 space-y-1.5">{upcoming.slice(0, rowsPerCard).map(room => (
            <li key={room.id} className="flex items-center gap-3 rounded-xl bg-current/5 px-3 py-1.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#D9AD60]/20 font-bold" aria-hidden="true">{room.title.slice(0, 1).toUpperCase()}</span>
              <div className="min-w-0 flex-1"><h3 className="truncate text-sm font-semibold" title={room.title}>{room.title}</h3>
                <p className="truncate text-xs opacity-75">{room.category} · {room.role}</p></div>
              <Link className="shrink-0 rounded-full border border-[var(--shell-border)] px-3 py-1 text-xs font-semibold hover:bg-current/5" href={`/debates/${room.id}/precheck`} aria-label={`Prepare for ${room.title}`}>Prepare →</Link>
            </li>
          ))}</ul> : <p className="mt-2 text-sm opacity-75">No upcoming debates.</p>}
        </section>

        <section className={card}>
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold">Recent reports</h2>
            <Link href="/reports" className="text-sm hover:underline">All reports →</Link>
          </header>
          {data.reports.length ? <ul className="mt-2 space-y-1.5">{data.reports.slice(0, rowsPerCard).map(report => (
            <li key={report.debateId}>
              <Link href={`/debates/${report.debateId}/report`} className="flex items-center gap-3 rounded-xl bg-current/5 px-3 py-2 text-sm hover:bg-current/10">
                <FiFileText className="shrink-0 text-[var(--shell-accent)]" aria-hidden="true" />
                <strong className="min-w-0 flex-1 truncate" title={report.title}>{report.title}</strong>
                <time className="shrink-0 text-xs opacity-75" dateTime={report.date}>{reportDate.format(new Date(report.date))}</time>
                <span aria-hidden="true">→</span>
              </Link>
            </li>
          ))}</ul> : <p className="mt-2 text-sm opacity-75">No completed reports yet.</p>}
        </section>
      </div>

      {/* Row 2: Unified 4-icon stats bar */}
      <dl className="shell-glass grid grid-cols-2 gap-y-2 divide-x divide-[var(--shell-border)] rounded-2xl! py-2 sm:grid-cols-4">
        {stats.map(([label, value, Icon]) => <div key={label} className="flex flex-col px-3 sm:px-5">
          <dt className="order-last text-xs opacity-75">{label}</dt>
          <dd className="text-xl font-bold tabular-nums"><Icon size={18} aria-hidden="true" className="mb-1 text-[#B58A42] dark:text-[#D9AD60]" />{value}</dd>
        </div>)}
      </dl>

      {/* Row 3: Open Public Arenas + Recent Fact-Checked Claims */}
      <div className="grid gap-3.5 lg:grid-cols-2">
        <section className={card}>
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold">Open Public Arenas</h2>
            <Link className="text-sm hover:underline" href="/debates/discover">Explore all →</Link>
          </header>
          {data.publicDebates.length ? <ul className="mt-2 space-y-1.5">{data.publicDebates.slice(0, rowsPerCard).map(arena => {
            const isLive = arena.status === "LIVE";
            return (
              <li key={arena.id} className="flex items-center gap-2.5 rounded-xl bg-current/5 px-3 py-1.5">
                <span className="hidden shrink-0 rounded-full bg-[#D9AD60]/20 px-2 py-0.5 text-[11px] font-semibold sm:inline-block">{arena.category}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="truncate text-sm font-semibold" title={arena.title}>{arena.title}</h3>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide ${isLive ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200" : "bg-amber-500/15 text-amber-800 dark:text-amber-200"}`}>
                      {isLive ? "LIVE" : "UPCOMING"}
                    </span>
                  </div>
                  <p className="truncate text-xs opacity-70">{arena.category} · {arena.approvedCount}/{arena.maxDebaters} seats</p>
                </div>
                <Link className="shrink-0 rounded-full border border-[var(--shell-border)] px-3 py-1 text-xs font-semibold hover:bg-current/5" href={`/debates/${arena.id}/${isLive ? "live" : "precheck"}`}>
                  Join →
                </Link>
              </li>
            );
          })}</ul> : <p className="mt-2 text-sm opacity-75">No open public arenas right now. <Link href="/debates/create" className="font-semibold underline">Host one →</Link></p>}
        </section>

        <section className={card}>
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold">Recent Fact-Checked Claims</h2>
            <Link className="text-sm hover:underline" href="/reports">All reports →</Link>
          </header>
          {data.recentClaims.length ? <ul className="mt-2 space-y-1.5">{data.recentClaims.slice(0, rowsPerCard).map(item => {
            const badge = getVerdictBadge(item.verdict);
            return (
              <li key={item.id}>
                <Link href={`/debates/${item.debateId}/report`} className="flex items-center gap-2.5 rounded-xl bg-current/5 px-3 py-1.5 text-sm hover:bg-current/10">
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide ${badge.className}`}>
                    {badge.label}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium" title={item.claimText}>{item.claimText}</p>
                    <p className="truncate text-xs opacity-70">{item.debateTitle}</p>
                  </div>
                  <span className="shrink-0 text-xs opacity-75" aria-hidden="true">→</span>
                </Link>
              </li>
            );
          })}</ul> : <p className="mt-2 text-sm opacity-75">No fact-checked claims yet. <Link href="/debates/create" className="font-semibold underline">Run a live debate →</Link></p>}
        </section>
      </div>
    </div>
  );
}
