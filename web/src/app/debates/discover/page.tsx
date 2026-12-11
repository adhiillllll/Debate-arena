"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FiX } from "react-icons/fi";
import DashboardSidebar from "@/components/dashboard-sidebar";
import PublicDebateActions, { type DebateParticipation } from "@/components/public-debate-actions";

type DebateStatus = "DRAFT" | "SCHEDULED" | "LIVE" | "EXPIRED" | "ENDED";
type DiscoverDebate = {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  status: DebateStatus;
  scheduledAt: string | null;
  host: { displayName: string; username: string | null };
  topicBrief: { coreSummary: string; coreConcepts: string[]; keyPremises: string[] } | null;
  approvedDebaterCount: number;
  maxDebaters: number;
  audienceCount: number;
  hasReport: boolean;
  myRole: DebateParticipation["role"] | null;
  myStatus: DebateParticipation["status"] | null;
};

const categories = [
  "Technology", "Education", "Politics", "Science", "Society", "Environment",
  "Economics", "Health", "General", "Other",
];
const states = {
  LIVE: { label: "● LIVE", group: "Live", rank: 0, color: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200" },
  DRAFT: { label: "UPCOMING", group: "Upcoming", rank: 1, color: "bg-amber-500/15 text-amber-800 dark:text-amber-200" },
  SCHEDULED: { label: "UPCOMING", group: "Upcoming", rank: 1, color: "bg-amber-500/15 text-amber-800 dark:text-amber-200" },
  EXPIRED: { label: "EXPIRED", group: "Expired", rank: 3, color: "bg-current/10" },
  ENDED: { label: "ENDED", group: "Ended", rank: 2, color: "bg-[#EDE8F5] text-[#79649A] dark:bg-[#38324B] dark:text-[#C7B4E3]" },
} as const;
const scheduleDate = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true,
});
const gold = "rounded-xl bg-[#D9AD60] px-3 py-2 text-center text-xs font-semibold text-[#192F50] hover:bg-[#e6bd76]";
const briefButton = "rounded-xl border border-[var(--shell-border)] px-3 py-2 text-xs font-semibold hover:bg-current/5";

function Badge({ status }: { status: DebateStatus }) {
  const { label, color } = states[status];
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold tracking-wide ${color}`}>{label}</span>;
}

function participation(debate: DiscoverDebate): DebateParticipation | null {
  return debate.myRole && debate.myStatus ? { role: debate.myRole, status: debate.myStatus } : null;
}

function scheduledTime(debate: DiscoverDebate) {
  return debate.scheduledAt ? scheduleDate.format(new Date(debate.scheduledAt)) : "Unscheduled";
}

function ArenaAction({ debate, onChange, drawer = false }: {
  debate: DiscoverDebate;
  onChange: (participant: DebateParticipation) => void;
  drawer?: boolean;
}) {
  const base = `/debates/${debate.id}`;
  const className = drawer ? `${gold} block w-full py-3 text-sm` : gold;
  if (debate.status === "EXPIRED" || debate.status === "ENDED") {
    const report = debate.status === "ENDED" && debate.hasReport;
    return <Link className={className} href={`${base}/${report ? "report" : "precheck"}`}>
      {report ? "View Report →" : drawer ? "View Full Precheck Page" : debate.status === "EXPIRED" ? "View Topic Brief" : "View Brief"}
    </Link>;
  }

  const participant = participation(debate);
  if (debate.status === "LIVE" && !drawer) {
    const canRejoin = participant?.status === "APPROVED" && participant.role !== "AUDIENCE";
    const hasRequestOrInvite = participant?.status === "PENDING" || participant?.status === "INVITED";
    return <Link className={className} href={`${base}/live${canRejoin || hasRequestOrInvite ? "" : "?as=audience"}`}
      title={hasRequestOrInvite && debate.approvedDebaterCount >= debate.maxDebaters ? "Watching a full arena switches your seat to Audience" : undefined}>
      {canRejoin ? "Rejoin Live →" : "Watch Live →"}
    </Link>;
  }

  return <PublicDebateActions id={debate.id} status={debate.status} participant={participant}
    onChange={onChange} variant={drawer ? "drawer" : "discover"} />;
}

function DiscoverContent({ query }: { query: string }) {
  const [debates, setDebates] = useState<DiscoverDebate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState(query);
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [selection, setSelection] = useState<DiscoverDebate | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    let fetching = false;
    async function load() {
      if (fetching) return;
      fetching = true;
      try {
        const response = await fetch("/api/debates/discover", { signal: controller.signal, cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Could not load public debates.");
        if (!controller.signal.aborted) {
          setDebates(data.debates);
          setError("");
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Could not load public debates.");
        }
      } finally {
        fetching = false;
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    const timer = setInterval(load, 10_000);
    window.addEventListener("focus", load);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, [refreshKey]);

  useEffect(() => {
    const panel = dialog.current;
    if (!selection || !panel) return;
    if (!panel.open) panel.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [selection]);

  function updateSeat(id: string, participant: DebateParticipation) {
    setDebates(current => current.map(debate => debate.id === id
      ? { ...debate, myRole: participant.role, myStatus: participant.status }
      : debate));
    setRefreshKey(current => current + 1);
  }

  const term = search.trim().toLowerCase();
  const filtered = debates.filter(debate =>
    (!category || (debate.category ?? "General") === category) &&
    (!status || states[debate.status].group === status) &&
    (!term || [debate.title, debate.description, debate.host.displayName,
      debate.host.username && `@${debate.host.username}`, debate.topicBrief?.coreSummary]
      .some(value => value?.toLowerCase().includes(term)))
  ).sort((a, b) => states[a.status].rank - states[b.status].rank);
  const active = selection && (debates.find(debate => debate.id === selection.id) ?? selection);

  return <main className="dashboard-shell flex min-h-dvh flex-col md:h-dvh md:flex-row md:overflow-y-auto dark:[color-scheme:dark]">
    <DashboardSidebar />
    <div className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-7xl">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold">Discover Debates</h1>
          <div className="flex gap-2">
            <button className={briefButton} type="button" disabled={loading} onClick={() => {
              setLoading(true);
              setRefreshKey(current => current + 1);
            }}>Refresh</button>
            <Link className={gold} href="/debates/create">+ Host a Debate</Link>
          </div>
        </header>

        <section className="shell-glass mb-5 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_12rem_10rem]">
          <label className="grid gap-1 text-xs font-semibold sm:col-span-2 lg:col-span-1">Search debates
            <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Topic, summary, or moderator"
              className="rounded-xl border border-[var(--shell-border)] px-3 py-2 text-sm font-normal" />
          </label>
          <label className="grid gap-1 text-xs font-semibold">Category
            <select value={category} onChange={event => setCategory(event.target.value)}
              className="rounded-xl border border-[var(--shell-border)] px-3 py-2 text-sm font-normal">
              <option value="">All Categories</option>
              {categories.map(item => <option key={item}>{item}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold">Status
            <select value={status} onChange={event => setStatus(event.target.value)}
              className="rounded-xl border border-[var(--shell-border)] px-3 py-2 text-sm font-normal">
              <option value="">All Statuses</option>
              {["Live", "Upcoming", "Expired", "Ended"].map(item => <option key={item}>{item}</option>)}
            </select>
          </label>
        </section>

        {error && <p role="alert" className="mb-4 text-sm text-red-700 dark:text-red-300">{error}</p>}
        {loading && <p role="status" className="mb-4 text-sm opacity-75">Loading public debates…</p>}
        {!loading && !error && filtered.length === 0 && <p className="shell-glass p-6 text-sm">No matching public debates.</p>}
        <div className="grid auto-rows-fr gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          {filtered.map(debate => <article key={debate.id} className="shell-glass relative flex flex-col rounded-2xl! p-4 transition hover:border-[#D9AD60]">
            <button type="button" tabIndex={-1} aria-label={`Open topic brief for ${debate.title}`}
              className="absolute inset-0 w-full cursor-pointer rounded-2xl" onClick={() => setSelection(debate)} />
            <div className="pointer-events-none relative flex flex-1 flex-col">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="truncate text-xs font-semibold text-[#9A7B43] dark:text-[#D9AD60]">{debate.category ?? "General"}</p>
                <Badge status={debate.status} />
              </div>
              <h2 className="line-clamp-2 min-h-12 text-base leading-6 font-bold" title={debate.title}>{debate.title}</h2>
              <p className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm leading-5 opacity-75">
                {debate.description || debate.topicBrief?.coreSummary || "No description available."}
              </p>
              <div className="mt-auto space-y-1 pt-3 text-xs opacity-75">
                <p>{scheduledTime(debate)}</p>
                <p>Debaters: {debate.approvedDebaterCount}/{debate.maxDebaters} · Audience: {debate.audienceCount}</p>
              </div>
            </div>
            <div className="pointer-events-none relative mt-3 flex flex-wrap items-start gap-2 [&>*]:pointer-events-auto">
              <ArenaAction debate={debate} onChange={seat => updateSeat(debate.id, seat)} />
              <button className={briefButton} type="button" onClick={() => setSelection(debate)}>Topic Brief</button>
            </div>
          </article>)}
        </div>
      </div>
    </div>

    <dialog ref={dialog} aria-labelledby="discover-brief-title"
      onClose={() => setSelection(null)}
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}
      className="fixed inset-y-0 right-0 left-auto z-50 m-0 h-dvh max-h-dvh w-full max-w-lg translate-x-full border-l border-[var(--shell-border)] bg-[var(--shell-surface)]/95 text-[var(--shell-text)] shadow-2xl backdrop-blur-lg backdrop:bg-black/35 backdrop:backdrop-blur-[2px] open:translate-x-0 motion-safe:transition-[translate,display,overlay] motion-safe:transition-discrete motion-safe:duration-300 starting:open:translate-x-full">
      {active && <div className="flex h-full flex-col">
        <header className="shrink-0 border-b border-[var(--shell-border)] p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge status={active.status} />
              <span className="text-xs font-semibold text-[#9A7B43] dark:text-[#D9AD60]">{active.category ?? "General"}</span>
            </div>
            <button type="button" className={briefButton} aria-label="Close topic brief" onClick={() => dialog.current?.close()}>
              <FiX size={18} aria-hidden="true" />
            </button>
          </div>
          <h2 id="discover-brief-title" className="mt-3 text-2xl font-bold">{active.title}</h2>
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs sm:text-sm">
            <dt className="opacity-75">Scheduled time</dt><dd>{scheduledTime(active)}</dd>
            <dt className="opacity-75">Host</dt><dd>{active.host.username ? `@${active.host.username}` : active.host.displayName}</dd>
            <dt className="opacity-75">Seats</dt><dd>Debaters ({active.approvedDebaterCount}/{active.maxDebaters}) · Audience ({active.audienceCount})</dd>
          </dl>
        </header>
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-5 sm:p-6">
          <section>
            <h3 className="mb-2 font-bold">Background / Core Summary</h3>
            <p className="whitespace-pre-line text-sm leading-6 opacity-85">
              {active.topicBrief?.coreSummary || active.description || "The topic brief has not been generated yet."}
            </p>
          </section>
          <BriefList title="Core Concepts" items={active.topicBrief?.coreConcepts} />
          <BriefList title="Key Premises" items={active.topicBrief?.keyPremises}>
            Consider how each premise supports or challenges the motion.
          </BriefList>
        </div>
        <footer className="shrink-0 border-t border-[var(--shell-border)] p-5 sm:p-6">
          <ArenaAction key={active.id} debate={active} onChange={seat => updateSeat(active.id, seat)} drawer />
        </footer>
      </div>}
    </dialog>
  </main>;
}

function BriefList({ title, items, children }: { title: string; items?: string[]; children?: string }) {
  if (!items?.length) return null;
  return <section>
    <h3 className="font-bold">{title}</h3>
    {children && <p className="mt-1 text-sm opacity-75">{children}</p>}
    <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-6 opacity-85">
      {items.map((item, index) => <li key={index}>{item}</li>)}
    </ul>
  </section>;
}

function DiscoverSearch() {
  const query = useSearchParams().get("q") ?? "";
  return <DiscoverContent key={query} query={query} />;
}

export default function DiscoverDebatesPage() {
  return <Suspense fallback={<main className="dashboard-shell p-6" role="status">Loading public debates…</main>}>
    <DiscoverSearch />
  </Suspense>;
}
