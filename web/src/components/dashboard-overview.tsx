"use client";

import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiBell, FiFileText, FiMessageSquare, FiSearch, FiUsers } from "react-icons/fi";
import { LuShieldCheck } from "react-icons/lu";
import { SidebarAccount, useInvitationCount } from "@/components/dashboard-sidebar";
import PublicDebateActions, { type DebateParticipation } from "@/components/public-debate-actions";

type DebateRow = { id: string; title: string; status: string; role: string };
type PublicArenaRow = {
  id: string;
  title: string;
  category: string;
  status: string;
  approvedCount: number;
  maxDebaters: number;
};
type PublicArena = Omit<PublicArenaRow, "approvedCount"> & {
  myParticipation: DebateParticipation | null;
  _count: { participants: number };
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
  const pending = useInvitationCount();
  return <SidebarAccount.Provider value={{ name: account.name, pending }}><DashboardSnapshot.Provider value={overview}>{children}</DashboardSnapshot.Provider></SidebarAccount.Provider>;
}

type Room = { id: string; title: string; category: string; role: string };
type Metrics = { hosted: number; joined: number; claims: number; reports: number };

const goldButton = "inline-flex shrink-0 items-center rounded-xl bg-[#D9AD60] px-4 py-2 text-sm font-semibold text-[#192F50] hover:bg-[#e6bd76]";
const card = "shell-glass min-w-0 w-full overflow-hidden rounded-2xl! p-3.5";
const reportDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
const dockButton =
  "relative flex h-9 w-9 items-center justify-center rounded-full transition-all hover:bg-white hover:shadow-[0_2px_8px_rgba(15,23,42,0.12)] hover:ring-1 hover:ring-black/5 dark:hover:bg-white/15 dark:hover:ring-white/20";
const dockActiveRing =
  "bg-white shadow-[0_2px_8px_rgba(15,23,42,0.12)] ring-1 ring-black/5 dark:bg-white/15 dark:ring-white/20";

function OpenPublicArenas() {
  const [arenas, setArenas] = useState<PublicArena[]>();
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    async function refresh() {
      if (loading) return;
      loading = true;
      try {
        const response = await fetch("/api/debates?scope=open", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Could not load open public arenas.");
        const { debates } = await response.json();
        if (!controller.signal.aborted) {
          setArenas(debates);
          setError("");
        }
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Could not load open public arenas.");
      } finally {
        loading = false;
      }
    }
    void refresh();
    const timer = setInterval(refresh, 10_000);
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  return <section className={card}>
    <header className="flex items-center justify-between gap-2">
      <h2 className="min-w-0 truncate text-base font-bold">Open Public Arenas</h2>
      <Link className="shrink-0 text-xs font-medium hover:underline" href="/debates/discover">Explore all →</Link>
    </header>
    {error && <p className="mt-2 text-sm" role="alert">{error}</p>}
    {!arenas && !error && <p className="mt-2 text-sm opacity-75" role="status">Loading public arenas…</p>}
    {arenas?.length === 0 && <p className="mt-2 text-sm opacity-75">No open public arenas right now. <Link href="/debates/create" className="font-semibold underline">Host one →</Link></p>}
    {!!arenas?.length && <ul className="mt-2 space-y-1.5">
      {arenas.slice(0, 2).map(arena => <li key={arena.id} className="flex min-w-0 flex-wrap items-center gap-2.5 rounded-xl bg-current/5 px-3 py-2">
        <div className="min-w-0 flex-1 basis-36">
          <div className="flex min-w-0 items-center gap-2">
            <h3 className="min-w-0 truncate text-sm font-semibold" title={arena.title}>{arena.title}</h3>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide ${arena.status === "LIVE" ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200" : "bg-amber-500/15 text-amber-800 dark:text-amber-200"}`}>
              {arena.status === "LIVE" ? "LIVE" : "UPCOMING"}
            </span>
          </div>
          <p className="truncate text-xs opacity-70">{arena.category ?? "General"} · {arena._count.participants}/{arena.maxDebaters} seats</p>
        </div>
        <PublicDebateActions id={arena.id} status={arena.status} participant={arena.myParticipation}
          onChange={myParticipation => setArenas(current => current?.map(item => item.id === arena.id ? { ...item, myParticipation } : item))} />
      </li>)}
    </ul>}
  </section>;
}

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

function DashboardUtilities({ name, pending }: { name: string; pending: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = query.trim();
    if (!term) return;
    router.push(`/debates/discover?q=${encodeURIComponent(term)}`);
  }

  return (
    <div className="relative z-10 flex w-full min-w-0 items-center justify-end">
      <div className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-stone-900/10 bg-white/80 p-1.5 shadow-[0_6px_20px_rgba(15,23,42,0.06)] backdrop-blur-md dark:border-white/15 dark:bg-white/[0.07]">
        {open && (
          <form onSubmit={handleSearchSubmit} className="flex min-w-0 items-center pl-2">
            <input
              id="dashboard-search"
              type="search"
              autoFocus
              maxLength={120}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Search public debates and topics"
              placeholder="Search debates..."
              className="w-40 min-w-0 bg-transparent text-sm outline-none placeholder:opacity-60 sm:w-56"
            />
          </form>
        )}
        <button
          type="button"
          aria-label={open ? "Close search" : "Open search"}
          aria-expanded={open}
          className={`${dockButton} ${open ? dockActiveRing : ""}`}
          onClick={() => setOpen((prev) => !prev)}
        >
          <FiSearch aria-hidden="true" />
        </button>
        <Link
          href="/invitations"
          aria-label={pending > 0 ? `Invitations, ${pending} pending` : "Invitations"}
          className={dockButton}
        >
          <FiBell aria-hidden="true" />
          {pending > 0 && (
            <span
              className="absolute top-1.5 right-1.5 size-2 rounded-full bg-[#D9AD60]"
              aria-hidden="true"
            />
          )}
        </Link>
        <Link
          href="/profile"
          aria-label="My profile"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-sm font-semibold text-[#141413] shadow-[0_2px_10px_rgba(15,23,42,0.12)] ring-2 ring-stone-900/5 transition-all hover:brightness-95 dark:bg-white/15 dark:text-[#F8F5EC] dark:ring-white/20"
        >
          {name.replace(/^@/, "").slice(0, 1).toUpperCase()}
        </Link>
      </div>
    </div>
  );
}

export default function DashboardOverview({ live, upcoming, metrics }: {
  live: Room | null; upcoming: Room[]; metrics: Metrics;
}) {
  const data = useContext(DashboardSnapshot);
  const account = useContext(SidebarAccount);
  if (!data || !account) return null;

  const stats = [
    ["Debates hosted", metrics.hosted, FiMessageSquare],
    ["Sessions joined", metrics.joined, FiUsers],
    ["Claims checked", metrics.claims, LuShieldCheck],
    ["Reports", metrics.reports, FiFileText],
  ] as const;

  return (
    <div className="min-w-0 w-full space-y-3">
      <DashboardUtilities name={account.name} pending={account.pending} />
      <header className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-bold tracking-tight sm:text-3xl" title={`Welcome back, ${account.name}.`}>Welcome back, {account.name}.</h1>
          <p className="mt-0.5 text-sm opacity-75">Ready to challenge an idea today?</p>
        </div>
        <Link className={`${goldButton} self-start sm:self-auto`} href="/debates/create">+ Create debate</Link>
      </header>

      {live && <section className="flex min-w-0 w-full flex-col gap-3 overflow-hidden rounded-2xl border border-[#D9AD60]/50 bg-[#D9AD60]/10 px-5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-center gap-3 text-xs font-semibold">
            <span className="shrink-0 text-emerald-800 dark:text-emerald-200">● LIVE NOW</span>
            <span className="shrink-0 rounded-full border border-[var(--shell-border)] px-2 py-0.5">{live.role}</span>
          </div>
          <h2 className="truncate text-lg font-bold" title={live.title}>{live.title}</h2>
          <p className="truncate text-xs opacity-75" title={live.category}>{live.category}</p>
        </div>
        <Link className={`${goldButton} self-start sm:self-auto`} href={`/debates/${live.id}/live`}>Rejoin room →</Link>
      </section>}
      {!live && <section className={`${card} flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-bold">Ready for your next round?</h2>
          {account.pending > 0 && <p className="text-xs opacity-75">{account.pending} invitation or join request{account.pending === 1 ? "" : "s"} to review</p>}
        </div>
        {account.pending > 0
          ? <Link className={`${goldButton} self-start sm:self-auto`} href="/invitations">Review invitations →</Link>
          : <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link className={goldButton} href="/debates/create">Start a new debate →</Link>
            <Link className="text-sm font-semibold hover:underline" href="/debates/discover">Browse public arenas</Link>
          </div>}
      </section>}

      {/* Row 1: Upcoming debates + Recent reports */}
      <div className="grid min-w-0 gap-3 lg:grid-cols-2">
        <section className={card}>
          <header className="flex items-center justify-between gap-2">
            <h2 className="min-w-0 truncate text-base font-bold">Upcoming debates</h2>
            <Link className="shrink-0 text-xs font-medium hover:underline" href="/debates">View all →</Link>
          </header>
          {upcoming.length ? <ul className="mt-2 space-y-1.5">{upcoming.slice(0, 2).map(room => (
            <li key={room.id} className="flex min-w-0 w-full items-center gap-3 overflow-hidden rounded-xl bg-current/5 px-3 py-2">
              <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[#D9AD60]/20 text-xs font-bold" aria-hidden="true">{room.title.slice(0, 1).toUpperCase()}</span>
              <div className="min-w-0 flex-1"><h3 className="truncate text-sm font-semibold" title={room.title}>{room.title}</h3>
                <p className="truncate text-xs opacity-75">{room.category} · {room.role}</p></div>
              <Link className="shrink-0 rounded-full border border-[var(--shell-border)] px-3 py-1 text-xs font-semibold hover:bg-current/5" href={`/debates/${room.id}/precheck`} aria-label={`Prepare for ${room.title}`}>Prepare →</Link>
            </li>
          ))}</ul> : <p className="mt-2 text-sm opacity-75">No upcoming debates.</p>}
        </section>

        <section className={card}>
          <header className="flex items-center justify-between gap-2">
            <h2 className="min-w-0 truncate text-base font-bold">Recent reports</h2>
            <Link href="/reports" className="shrink-0 text-xs font-medium hover:underline">All reports →</Link>
          </header>
          {data.reports.length ? <ul className="mt-2 space-y-1.5">{data.reports.slice(0, 2).map(report => (
            <li key={report.debateId} className="min-w-0 w-full overflow-hidden">
              <Link href={`/debates/${report.debateId}/report`} className="flex min-w-0 w-full items-center gap-3 rounded-xl bg-current/5 px-3 py-2 text-sm hover:bg-current/10">
                <FiFileText className="shrink-0 text-[var(--shell-accent)]" aria-hidden="true" />
                <strong className="min-w-0 flex-1 truncate" title={report.title}>{report.title}</strong>
                <time className="shrink-0 text-xs opacity-75" dateTime={report.date}>{reportDate.format(new Date(report.date))}</time>
                <span className="shrink-0" aria-hidden="true">→</span>
              </Link>
            </li>
          ))}</ul> : <p className="mt-2 text-sm opacity-75">No completed reports yet.</p>}
        </section>
      </div>

      {/* Row 2: Unified 4-icon stats bar */}
      <dl className="shell-glass grid min-w-0 w-full grid-cols-2 divide-y divide-[var(--shell-border)] overflow-hidden rounded-2xl! px-4 py-2 sm:grid-cols-4 sm:divide-y-0 sm:divide-x sm:px-5 sm:py-3">
        {stats.map(([label, value, Icon]) => <div key={label} className="flex min-w-0 flex-col px-3 py-2 sm:py-0 sm:first:pl-0 sm:last:pr-0">
          <dt className="order-last truncate text-xs opacity-75">{label}</dt>
          <dd className="flex items-center gap-2 text-xl font-bold tabular-nums"><Icon size={17} aria-hidden="true" className="shrink-0 text-[#B58A42] dark:text-[#D9AD60]" />{value}</dd>
        </div>)}
      </dl>

      {/* Row 3: Open Public Arenas + Recent Fact-Checked Claims */}
      <div className="grid min-w-0 gap-3 lg:grid-cols-2">
        <OpenPublicArenas />

        <section className={card}>
          <header className="flex items-center justify-between gap-2">
            <h2 className="min-w-0 truncate text-base font-bold">Recent Fact-Checked Claims</h2>
            <Link className="shrink-0 text-xs font-medium hover:underline" href="/reports">All reports →</Link>
          </header>
          {data.recentClaims.length ? <ul className="mt-2 space-y-1.5">{data.recentClaims.slice(0, 2).map(item => {
            const badge = getVerdictBadge(item.verdict);
            return (
              <li key={item.id} className="min-w-0 w-full overflow-hidden">
                <Link href={`/debates/${item.debateId}/report`} className="flex min-w-0 w-full items-center gap-2.5 rounded-xl bg-current/5 px-3 py-2 text-sm hover:bg-current/10">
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
