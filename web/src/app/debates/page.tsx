"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import DashboardSidebar from "@/components/dashboard-sidebar";

type DbDebateStatus = "DRAFT" | "SCHEDULED" | "LIVE" | "ENDED" | "EXPIRED" | "CANCELLED";

type UserDebateItem = {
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
  scheduledAt: string | null;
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
  _count: {
    participants: number;
    votes: number;
    factualClaims: number;
  };
  myRole?: "MODERATOR" | "DEBATER" | "AUDIENCE";
  myStatus?: string;
  votedForName?: string;
  votedAt?: string;
};

type TabKey = "Created" | "Participated" | "Voted";

const TABS: TabKey[] = ["Created", "Participated", "Voted"];

function getDisplayStatus(status: DbDebateStatus): {
  label: string;
  badgeClass: string;
  isLive?: boolean;
} {
  switch (status) {
    case "LIVE":
      return {
        label: "Live",
        badgeClass:
          "bg-[#E8EFED] text-[#5F9186] dark:bg-[#243F40] dark:text-[#9DC7BC]",
        isLive: true,
      };
    case "ENDED":
      return {
        label: "Completed",
        badgeClass:
          "bg-[#EDE8F5] text-[#79649A] dark:bg-[#38324B] dark:text-[#C7B4E3]",
      };
    case "EXPIRED":
      return { label: "Expired", badgeClass: "bg-current/10" };
    case "CANCELLED":
      return {
        label: "Cancelled",
        badgeClass:
          "bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300",
      };
    default:
      return {
        label: status === "SCHEDULED" ? "Scheduled" : "Upcoming",
        badgeClass:
          "bg-amber-50 text-amber-800 dark:bg-[#2B405C] dark:text-slate-200",
      };
  }
}

function formatDate(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString("en-IN", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatRoleLabel(role?: string): string {
  if (!role) return "Participant";
  return role.charAt(0) + role.slice(1).toLowerCase();
}

export default function MyDebatesPage() {
  const [activeTab, setActiveTab] = useState<TabKey>("Created");
  const [groups, setGroups] = useState<Record<TabKey, UserDebateItem[]>>({
    Created: [],
    Participated: [],
    Voted: [],
  });
  const [loading, setLoading] = useState(true);
  const [authRequired, setAuthRequired] = useState(false);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadMyDebates() {
      try {
        const response = await fetch("/api/debates?scope=mine", {
          cache: "no-store",
        });
        const data = await response.json();

        if (!active) return;

        if (response.status === 401) {
          setAuthRequired(true);
          setGroups({ Created: [], Participated: [], Voted: [] });
          setError("");
          return;
        }

        if (!response.ok) {
          throw new Error(data.error ?? "Failed to load your debates.");
        }

        setAuthRequired(false);
        setError("");
        setGroups({
          Created: Array.isArray(data.created) ? data.created : [],
          Participated: Array.isArray(data.participated)
            ? data.participated
            : [],
          Voted: Array.isArray(data.voted) ? data.voted : [],
        });
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Could not load your debates."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadMyDebates();

    return () => {
      active = false;
    };
  }, [refreshKey]);

  const refreshMyDebates = () => {
    setLoading(true);
    setError("");
    setAuthRequired(false);
    setRefreshKey((prev) => prev + 1);
  };

  const currentDebates = groups[activeTab];

  return (
    <main className="dashboard-shell flex min-h-screen flex-col md:flex-row dark:[color-scheme:dark]">
      <DashboardSidebar />

      <div className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-7xl">
          {/* Header */}
          <header className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-sm font-medium text-[#B58A42] dark:text-[#D9AD60]">
                YOUR ACTIVITY
              </p>

              <h1 className="mt-2 text-3xl font-bold">My Debates</h1>

              <p className="mt-2 text-slate-500 dark:text-slate-300">
                Manage debates you moderate, track sessions you joined, and
                revisit post-debate evidence reports.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={refreshMyDebates}
                disabled={loading}
                className="rounded-xl border border-[#D8DDE5] bg-white px-4 py-2.5 text-sm font-semibold transition hover:bg-[#FAFAF8] disabled:opacity-50 dark:border-[#52637C] dark:bg-[#20334E] dark:hover:bg-[#304765]"
              >
                {loading ? "Refreshing..." : "Refresh"}
              </button>

              <Link
                href="/debates/create"
                className="rounded-xl bg-[#192F50] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#304765] dark:bg-[#D9AD60] dark:text-[#101D30] dark:hover:bg-[#e5bc73]"
              >
                + New Debate
              </Link>
            </div>
          </header>

          {/* Summary cards */}
          <section className="mb-8 grid gap-4 sm:grid-cols-3">
            {(
              [
                {
                  key: "Created" as TabKey,
                  label: "Created & Moderated",
                  icon: "+",
                },
                {
                  key: "Participated" as TabKey,
                  label: "Participated",
                  icon: "◉",
                },
                {
                  key: "Voted" as TabKey,
                  label: "Audience Votes Cast",
                  icon: "✓",
                },
              ] as const
            ).map((item) => {
              const isSelected = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`shell-glass p-5 text-left transition ${
                    isSelected
                      ? "shell-selected"
                      : "hover:border-[#D9AD60]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-slate-500 dark:text-slate-300">
                      {item.label}
                    </p>

                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F3EBDD] font-bold text-[#B58A42] dark:bg-[#2B3543] dark:text-[#D9AD60]">
                      {item.icon}
                    </span>
                  </div>

                  <p className="mt-3 text-3xl font-bold">
                    {loading ? "—" : groups[item.key].length}
                  </p>
                </button>
              );
            })}
          </section>

          {error && (
            <div
              role="alert"
              className="mb-6 rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
            >
              {error}
            </div>
          )}

          {/* Tabs & List */}
          <section className="shell-glass p-5">
            <div className="mb-6 flex flex-wrap gap-2 border-b border-[#E5DFD2] pb-4 dark:border-[#3B4C63]">
              {TABS.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  aria-pressed={activeTab === tab}
                  className={`rounded-xl px-5 py-3 text-sm font-semibold transition ${
                    activeTab === tab
                      ? "bg-[#192F50] text-white dark:bg-[#D9AD60] dark:text-[#101D30]"
                      : "bg-[#F8F5EC] text-slate-500 hover:bg-[#EDE7DA] dark:bg-[#101D30] dark:text-slate-300 dark:hover:bg-[#304765]"
                  }`}
                >
                  {tab}
                  <span className="ml-2 opacity-75">
                    {loading ? "·" : groups[tab].length}
                  </span>
                </button>
              ))}
            </div>

            {authRequired ? (
              <div className="py-16 text-center">
                <h2 className="text-lg font-bold">Sign in to view your debates</h2>
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-300">
                  Your moderated rooms, debater sessions, and audience votes are
                  linked to your account.
                </p>
                <Link
                  href="/"
                  className="mt-5 inline-block rounded-xl bg-[#192F50] px-5 py-3 text-sm font-semibold text-white dark:bg-[#D9AD60] dark:text-[#101D30]"
                >
                  Go to Sign In →
                </Link>
              </div>
            ) : loading ? (
              <div className="space-y-4">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="animate-pulse rounded-xl border border-[#E5DFD2] p-5 dark:border-[#3B4C63]"
                  >
                    <div className="h-4 w-32 rounded bg-slate-200 dark:bg-[#304765]" />
                    <div className="mt-3 h-6 w-2/3 rounded bg-slate-200 dark:bg-[#304765]" />
                    <div className="mt-3 h-4 w-1/2 rounded bg-slate-100 dark:bg-[#172940]" />
                  </div>
                ))}
              </div>
            ) : currentDebates.length > 0 ? (
              <div className="space-y-4">
                {currentDebates.map((debate) => {
                  const statusMeta = getDisplayStatus(debate.status);
                  const hostName =
                    debate.host.displayName ??
                    debate.host.username ??
                    "Moderator";
                  const summaryText =
                    debate.topicBrief?.coreSummary ?? debate.description;

                  return (
                    <article
                      key={`${activeTab}-${debate.id}`}
                      className="rounded-xl border border-[#E5DFD2] p-5 transition hover:border-[#D9AD60] hover:shadow-xs dark:border-[#3B4C63]"
                    >
                      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                        <div className="min-w-0 flex-1">
                          <div className="mb-3 flex flex-wrap items-center gap-2">
                            <span className="rounded-full bg-[#F3EBDD] px-3 py-1 text-xs font-medium text-[#9B7435] dark:bg-[#2B3543] dark:text-[#D9AD60]">
                              {debate.category ?? "General"}
                            </span>

                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${statusMeta.badgeClass}`}
                            >
                              {statusMeta.isLive && (
                                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                              )}
                              {statusMeta.label}
                            </span>

                            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 dark:bg-[#172940] dark:text-slate-300">
                              {debate.visibility === "PRIVATE"
                                ? "Private"
                                : "Public"}
                            </span>

                            {debate.topicBrief && (
                              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                                AI Brief Ready
                              </span>
                            )}
                          </div>

                          <h2 className="text-lg font-bold">{debate.title}</h2>

                          {summaryText && (
                            <p className="mt-1.5 line-clamp-2 text-sm text-slate-600 dark:text-slate-300">
                              {summaryText}
                            </p>
                          )}

                          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-slate-300">
                            {activeTab === "Voted" ? (
                              <span className="font-semibold text-[#9B7435] dark:text-[#D9AD60]">
                                Voted for: {debate.votedForName}
                              </span>
                            ) : (
                              <span>
                                Role:{" "}
                                <strong className="font-semibold">
                                  {formatRoleLabel(debate.myRole)}
                                </strong>
                              </span>
                            )}

                            {activeTab !== "Created" && (
                              <span>Host: {hostName}</span>
                            )}

                            <span>
                              {formatDate(
                                debate.votedAt ??
                                  debate.scheduledAt ??
                                  debate.startsAt ??
                                  debate.createdAt
                              )}
                            </span>

                            <span>{debate.durationMinutes} min</span>

                            <span>
                              {debate._count.participants}{" "}
                              {debate._count.participants === 1
                                ? "participant"
                                : "participants"}
                            </span>

                            {debate._count.factualClaims > 0 && (
                              <span>
                                {debate._count.factualClaims} claims checked
                              </span>
                            )}

                            {debate._count.votes > 0 && (
                              <span>{debate._count.votes} votes</span>
                            )}
                          </div>
                        </div>

                        {/* Direct Stage Actions */}
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          {!(debate.status === "ENDED" && debate.report) && <Link
                            href={`/debates/${debate.id}/precheck`}
                            className="rounded-xl border border-[#D8DDE5] px-4 py-2.5 text-xs font-semibold transition hover:bg-[#F8F5EC] dark:border-[#52637C] dark:hover:bg-[#304765]"
                          >
                            {debate.status === "EXPIRED" || debate.status === "ENDED" ? "View Topic Brief" : "Brief & Precheck"}
                          </Link>}

                          {debate.status !== "ENDED" &&
                            debate.status !== "EXPIRED" &&
                            debate.status !== "CANCELLED" && (
                              <Link
                                href={`/debates/${debate.id}/live`}
                                className="rounded-xl bg-[#192F50] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#304765] dark:bg-[#D9AD60] dark:text-[#101D30] dark:hover:bg-[#e5bc73]"
                              >
                                {debate.status === "LIVE"
                                  ? "Enter Live Room →"
                                  : "Open Room →"}
                              </Link>
                            )}

                          {debate.status !== "EXPIRED" &&
                            (debate.report || (debate.status === "ENDED" && debate.myRole === "MODERATOR")) && (
                            <Link
                              href={`/debates/${debate.id}/report`}
                              className="rounded-xl bg-[#192F50] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#304765] dark:bg-[#D9AD60] dark:text-[#101D30] dark:hover:bg-[#e5bc73]"
                            >
                              View Report →
                            </Link>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="py-16 text-center">
                <h2 className="text-lg font-bold">
                  {activeTab === "Created"
                    ? "No debates created yet"
                    : activeTab === "Participated"
                    ? "No debate participations yet"
                    : "No votes cast yet"}
                </h2>

                <p className="mt-2 text-sm text-slate-500 dark:text-slate-300">
                  {activeTab === "Created"
                    ? "Create a debate room with an AI Topic Brief and invite two debaters."
                    : "Explore public rooms to join as a debater or cast an audience vote."}
                </p>

                <Link
                  href={
                    activeTab === "Created"
                      ? "/debates/create"
                      : "/debates/discover"
                  }
                  className="mt-5 inline-block rounded-xl bg-[#192F50] px-5 py-3 text-sm font-semibold text-white dark:bg-[#D9AD60] dark:text-[#101D30]"
                >
                  {activeTab === "Created"
                    ? "Create Your First Debate →"
                    : "Discover Debates →"}
                </Link>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
