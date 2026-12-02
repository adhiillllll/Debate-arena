"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import DashboardSidebar from "@/components/dashboard-sidebar";

type DbDebateStatus = "DRAFT" | "SCHEDULED" | "LIVE" | "ENDED" | "CANCELLED";

type DiscoverDebateItem = {
  id: string;
  title: string;
  topic: string;
  description: string | null;
  category: string | null;
  durationMinutes: number;
  visibility: "PUBLIC" | "PRIVATE";
  status: DbDebateStatus;
  maxDebaters: number;
  startsAt: string | null;
  createdAt: string;
  host: {
    id: string;
    displayName: string | null;
    username: string | null;
  };
  topicBrief: {
    id: string;
    coreSummary: string;
  } | null;
  report: {
    id: string;
    generatedAt: string;
  } | null;
  myParticipation: {
    id: string;
    role: "MODERATOR" | "DEBATER" | "AUDIENCE";
    status: string;
  } | null;
  _count: {
    participants: number;
    votes: number;
    factualClaims: number;
  };
};

const CATEGORIES = [
  "All Categories",
  "Technology",
  "Education",
  "Politics",
  "Science",
  "Society",
  "Environment",
  "Economics",
  "Health",
  "General",
  "Other",
];

const STATUSES = ["All Statuses", "Live", "Upcoming", "Completed"] as const;

function mapStatusGroup(
  status: DbDebateStatus
): "Live" | "Upcoming" | "Completed" {
  if (status === "LIVE") return "Live";
  if (status === "ENDED") return "Completed";
  return "Upcoming";
}

export default function DiscoverDebatesPage() {
  const [debates, setDebates] = useState<DiscoverDebateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All Categories");
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("All Statuses");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadPublicDebates() {
      try {
        const response = await fetch("/api/debates", { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error ?? "Failed to load public debates.");
        }
        if (!active) return;
        setDebates(Array.isArray(data.debates) ? data.debates : []);
        setError("");
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load public debates."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadPublicDebates();

    return () => {
      active = false;
    };
  }, [refreshKey]);

  const refreshPublicDebates = () => {
    setLoading(true);
    setError("");
    setRefreshKey((prev) => prev + 1);
  };

  const filteredDebates = useMemo(() => {
    const query = search.trim().toLowerCase();

    return debates.filter((debate) => {
      const displayStatus = mapStatusGroup(debate.status);
      const debateCategory = debate.category || "General";
      const hostName =
        debate.host.displayName ?? debate.host.username ?? "Moderator";

      const matchesSearch =
        !query ||
        debate.title.toLowerCase().includes(query) ||
        (debate.description ?? "").toLowerCase().includes(query) ||
        (debate.topicBrief?.coreSummary ?? "").toLowerCase().includes(query) ||
        hostName.toLowerCase().includes(query);

      const matchesCategory =
        category === "All Categories" ||
        debateCategory.toLowerCase() === category.toLowerCase();

      const matchesStatus =
        status === "All Statuses" || displayStatus === status;

      return matchesSearch && matchesCategory && matchesStatus;
    });
  }, [debates, search, category, status]);

  return (
    <main className="dashboard-shell flex min-h-screen flex-col bg-[#F8F5EC] text-[#192F50] md:flex-row dark:bg-[#101D30] dark:text-[#F8F5EC] dark:[color-scheme:dark]">
      <DashboardSidebar />

      <div className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-7xl">
          {/* Header */}
          <header className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-sm font-medium text-[#B58A42] dark:text-[#D9AD60]">
                COMMUNITY ARENA
              </p>

              <h1 className="mt-2 text-3xl font-bold">Discover Debates</h1>

              <p className="mt-2 text-slate-500 dark:text-slate-300">
                Explore public rooms, review AI topic briefs, join as a debater
                or audience member, and inspect verified reports.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={refreshPublicDebates}
                disabled={loading}
                className="rounded-xl border border-[#D8DDE5] bg-white px-4 py-2.5 text-sm font-semibold transition hover:bg-[#FAFAF8] disabled:opacity-50 dark:border-[#52637C] dark:bg-[#20334E] dark:hover:bg-[#304765]"
              >
                {loading ? "Refreshing..." : "Refresh"}
              </button>

              <Link
                href="/debates/create"
                className="rounded-xl bg-[#192F50] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#304765] dark:bg-[#D9AD60] dark:text-[#101D30] dark:hover:bg-[#e5bc73]"
              >
                + Host a Debate
              </Link>
            </div>
          </header>

          {/* Search and Filters */}
          <section className="mb-8 rounded-2xl border border-[#E5DFD2] bg-white p-5 dark:border-[#3B4C63] dark:bg-[#20334E]">
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_220px_180px]">
              <div>
                <label
                  htmlFor="debate-search"
                  className="mb-2 block text-sm font-semibold"
                >
                  Search debates
                </label>

                <input
                  id="debate-search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search by topic, summary, or moderator..."
                  className="w-full rounded-xl border border-[#D8DDE5] bg-[#FAFAF8] p-3 outline-none focus:border-[#D9AD60] dark:border-[#52637C] dark:bg-[#172940]"
                />
              </div>

              <div>
                <label
                  htmlFor="category-filter"
                  className="mb-2 block text-sm font-semibold"
                >
                  Category
                </label>

                <select
                  id="category-filter"
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                  className="w-full rounded-xl border border-[#D8DDE5] bg-[#FAFAF8] p-3 outline-none focus:border-[#D9AD60] dark:border-[#52637C] dark:bg-[#172940]"
                >
                  {CATEGORIES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="status-filter"
                  className="mb-2 block text-sm font-semibold"
                >
                  Status
                </label>

                <select
                  id="status-filter"
                  value={status}
                  onChange={(event) =>
                    setStatus(event.target.value as (typeof STATUSES)[number])
                  }
                  className="w-full rounded-xl border border-[#D8DDE5] bg-[#FAFAF8] p-3 outline-none focus:border-[#D9AD60] dark:border-[#52637C] dark:bg-[#172940]"
                >
                  {STATUSES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E5DFD2] pt-4 dark:border-[#3B4C63]">
              <p className="text-sm text-slate-500 dark:text-slate-300">
                Showing{" "}
                <span className="font-semibold text-[#192F50] dark:text-[#F8F5EC]">
                  {loading ? "—" : filteredDebates.length}
                </span>{" "}
                public {filteredDebates.length === 1 ? "debate" : "debates"}
              </p>

              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setCategory("All Categories");
                  setStatus("All Statuses");
                }}
                className="text-sm font-semibold text-[#B58A42] hover:underline dark:text-[#D9AD60]"
              >
                Reset filters
              </button>
            </div>
          </section>

          {error && (
            <div
              role="alert"
              className="mb-6 rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
            >
              {error}
            </div>
          )}

          {/* Debate Cards */}
          {loading ? (
            <div className="grid gap-5 lg:grid-cols-2 2xl:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div
                  key={n}
                  className="animate-pulse rounded-2xl border border-[#E5DFD2] bg-white p-5 dark:border-[#3B4C63] dark:bg-[#20334E]"
                >
                  <div className="flex justify-between">
                    <div className="h-5 w-24 rounded-full bg-slate-200 dark:bg-[#304765]" />
                    <div className="h-5 w-16 rounded-full bg-slate-200 dark:bg-[#304765]" />
                  </div>
                  <div className="mt-4 h-6 w-4/5 rounded bg-slate-200 dark:bg-[#304765]" />
                  <div className="mt-3 h-16 w-full rounded bg-slate-100 dark:bg-[#172940]" />
                  <div className="mt-5 h-10 w-full rounded-xl bg-slate-200 dark:bg-[#304765]" />
                </div>
              ))}
            </div>
          ) : filteredDebates.length > 0 ? (
            <div className="grid gap-5 lg:grid-cols-2 2xl:grid-cols-3">
              {filteredDebates.map((debate) => {
                const displayStatus = mapStatusGroup(debate.status);
                const hostName =
                  debate.host.displayName ??
                  debate.host.username ??
                  "Moderator";
                const formatLabel =
                  debate.maxDebaters >= 4 ? "Team vs Team" : "1 vs 1";
                const summary =
                  debate.description ||
                  debate.topicBrief?.coreSummary ||
                  "Structured live debate with real-time AI claim detection and evidence verification.";

                return (
                  <article
                    key={debate.id}
                    className="flex flex-col rounded-2xl border border-[#E5DFD2] bg-white p-5 transition hover:-translate-y-0.5 hover:border-[#D9AD60] hover:shadow-sm dark:border-[#3B4C63] dark:bg-[#20334E]"
                  >
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-[#F3EBDD] px-3 py-1 text-xs font-medium text-[#9B7435] dark:bg-[#2B3543] dark:text-[#D9AD60]">
                          {debate.category ?? "General"}
                        </span>

                        {debate.myParticipation && (
                          <span className="rounded-full bg-[#192F50] px-2.5 py-0.5 text-[11px] font-semibold text-white dark:bg-[#304765]">
                            Joined ({debate.myParticipation.role})
                          </span>
                        )}
                      </div>

                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
                          displayStatus === "Live"
                            ? "bg-[#E8EFED] text-[#5F9186] dark:bg-[#243F40] dark:text-[#9DC7BC]"
                            : displayStatus === "Upcoming"
                            ? "bg-amber-50 text-amber-800 dark:bg-[#2B405C] dark:text-slate-200"
                            : "bg-[#EDE8F5] text-[#79649A] dark:bg-[#38324B] dark:text-[#C7B4E3]"
                        }`}
                      >
                        {displayStatus === "Live" && (
                          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                        )}
                        {displayStatus}
                      </span>
                    </div>

                    <h2 className="text-lg font-bold text-[#192F50] dark:text-[#F8F5EC]">
                      {debate.title}
                    </h2>

                    <p className="mt-2 line-clamp-3 flex-1 text-sm leading-6 text-slate-500 dark:text-slate-300">
                      {summary}
                    </p>

                    <div className="mt-5 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-[#E5DFD2] pt-4 text-xs text-slate-500 dark:border-[#3B4C63] dark:text-slate-300">
                      <span>Host: {hostName}</span>
                      <span>•</span>
                      <span>
                        {debate._count.participants}{" "}
                        {debate._count.participants === 1
                          ? "participant"
                          : "participants"}
                      </span>
                      <span>•</span>
                      <span>{formatLabel}</span>
                      <span>•</span>
                      <span>{debate.durationMinutes}m</span>
                    </div>

                    {/* Action Buttons */}
                    <div className="mt-4 flex items-center gap-2">
                      {displayStatus === "Live" ? (
                        <>
                          <Link
                            href={`/debates/${debate.id}/live`}
                            className="flex-1 rounded-xl bg-[#192F50] px-4 py-3 text-center text-sm font-semibold text-white transition hover:bg-[#304765] dark:bg-[#D9AD60] dark:text-[#101D30] dark:hover:bg-[#e5bc73]"
                          >
                            Join Live Room →
                          </Link>
                          <Link
                            href={`/debates/${debate.id}/precheck`}
                            className="rounded-xl border border-[#D8DDE5] px-3.5 py-3 text-xs font-semibold transition hover:bg-[#F8F5EC] dark:border-[#52637C] dark:hover:bg-[#304765]"
                          >
                            Precheck
                          </Link>
                        </>
                      ) : displayStatus === "Upcoming" ? (
                        <>
                          <Link
                            href={`/debates/${debate.id}/precheck`}
                            className="flex-1 rounded-xl bg-[#192F50] px-4 py-3 text-center text-sm font-semibold text-white transition hover:bg-[#304765] dark:bg-[#D9AD60] dark:text-[#101D30] dark:hover:bg-[#e5bc73]"
                          >
                            Topic Brief & Precheck →
                          </Link>
                          <Link
                            href={`/debates/${debate.id}/live`}
                            className="rounded-xl border border-[#D8DDE5] px-3.5 py-3 text-xs font-semibold transition hover:bg-[#F8F5EC] dark:border-[#52637C] dark:hover:bg-[#304765]"
                          >
                            Room
                          </Link>
                        </>
                      ) : (
                        <>
                          <Link
                            href={`/debates/${debate.id}/report`}
                            className="flex-1 rounded-xl bg-[#192F50] px-4 py-3 text-center text-sm font-semibold text-white transition hover:bg-[#304765] dark:bg-[#D9AD60] dark:text-[#101D30] dark:hover:bg-[#e5bc73]"
                          >
                            View Analytical Report →
                          </Link>
                          <Link
                            href={`/debates/${debate.id}/live`}
                            className="rounded-xl border border-[#D8DDE5] px-3.5 py-3 text-xs font-semibold transition hover:bg-[#F8F5EC] dark:border-[#52637C] dark:hover:bg-[#304765]"
                          >
                            Archive
                          </Link>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <section className="rounded-2xl border border-[#E5DFD2] bg-white px-6 py-16 text-center dark:border-[#3B4C63] dark:bg-[#20334E]">
              <h2 className="text-xl font-bold">No matching public debates</h2>

              <p className="mt-2 text-sm text-slate-500 dark:text-slate-300">
                Try clearing your filters or create a new debate room for the
                community.
              </p>

              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setCategory("All Categories");
                    setStatus("All Statuses");
                  }}
                  className="rounded-xl border border-[#D8DDE5] px-5 py-3 text-sm font-semibold dark:border-[#52637C]"
                >
                  Clear filters
                </button>

                <Link
                  href="/debates/create"
                  className="rounded-xl bg-[#192F50] px-5 py-3 text-sm font-semibold text-white dark:bg-[#D9AD60] dark:text-[#101D30]"
                >
                  Create a Debate →
                </Link>
              </div>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}