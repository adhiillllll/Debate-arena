"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type DbDebateStatus = "DRAFT" | "SCHEDULED" | "LIVE" | "ENDED" | "CANCELLED";

type ActiveUserDebate = {
  id: string;
  title: string;
  category: string | null;
  status: DbDebateStatus;
  visibility: "PUBLIC" | "PRIVATE";
  durationMinutes: number;
  coreSummary: string | null;
  myRole: "MODERATOR" | "DEBATER" | "AUDIENCE";
  participantCount: number;
  claimsCount: number;
};

type PublicPreviewDebate = {
  id: string;
  title: string;
  category: string | null;
  status: DbDebateStatus;
  durationMinutes: number;
  hostName: string;
  coreSummary: string | null;
  myRole: "MODERATOR" | "DEBATER" | "AUDIENCE" | null;
  participantCount: number;
  claimsCount: number;
};

type RecentReportItem = {
  id: string;
  debateId: string;
  title: string;
  category: string | null;
  summary: string;
  generatedAt: string;
  claimsCount: number;
  votesCount: number;
};

type DashboardData = {
  user: {
    id: string;
    displayName: string;
    username: string | null;
  };
  metrics: {
    hostedCount: number;
    participatedCount: number;
    claimsCheckedCount: number;
    reportsCount: number;
    pendingInvitesCount: number;
  };
  activeUserDebates: ActiveUserDebate[];
  publicDebates: PublicPreviewDebate[];
  recentReports: RecentReportItem[];
};

function getStatusBadge(status: DbDebateStatus) {
  if (status === "LIVE") {
    return {
      label: "Live",
      className:
        "bg-[#E8EFED] text-[#5F9186] dark:bg-[#243F40] dark:text-[#9DC7BC]",
      isLive: true,
    };
  }
  if (status === "ENDED") {
    return {
      label: "Completed",
      className:
        "bg-[#EDE8F5] text-[#79649A] dark:bg-[#38324B] dark:text-[#C7B4E3]",
      isLive: false,
    };
  }
  return {
    label: status === "SCHEDULED" ? "Scheduled" : "Upcoming",
    className:
      "bg-amber-50 text-amber-800 dark:bg-[#2B405C] dark:text-slate-200",
    isLive: false,
  };
}

export default function DashboardOverview() {
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function fetchDashboard() {
      try {
        const response = await fetch("/api/dashboard", { cache: "no-store" });
        if (response.status === 401) {
          router.replace("/login");
          return;
        }
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload.error ?? "Failed to load dashboard.");
        }
        if (active) {
          setData(payload as DashboardData);
          setLoading(false);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load dashboard data."
          );
          setLoading(false);
        }
      }
    }

    void fetchDashboard();

    return () => {
      active = false;
    };
  }, [router]);

  const metrics = data?.metrics;

  return (
    <div className="space-y-8">
      {/* Welcome Header */}
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-[#B58A42] dark:text-[#D9AD60]">
            YOUR DEBATE SPACE
          </p>

          <h1 className="mt-2 text-3xl font-bold text-[#192F50] dark:text-[#F8F5EC]">
            {loading
              ? "Welcome back"
              : `Welcome back, ${data?.user.displayName ?? "Debater"}`}
          </h1>

          <p className="mt-2 text-slate-500 dark:text-slate-300">
            Moderate structured debates, inspect evidence-grounded claims, and
            track community discussions.
          </p>
        </div>

        {metrics && metrics.pendingInvitesCount > 0 && (
          <Link
            href="/invitations"
            className="inline-flex items-center gap-2 rounded-xl border border-[#D9AD60] bg-[#F3EBDD] px-4 py-2.5 text-sm font-semibold text-[#192F50] transition hover:bg-[#eadcc3] dark:bg-[#2B3543] dark:text-[#F8F5EC]"
          >
            <span className="h-2 w-2 rounded-full bg-[#B58A42]" />
            {metrics.pendingInvitesCount} pending{" "}
            {metrics.pendingInvitesCount === 1 ? "invitation" : "invitations"} →
          </Link>
        )}
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* Real Activity Metrics */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Debates Hosted",
            value: metrics?.hostedCount ?? 0,
            href: "/debates",
            hint: "Moderated rooms",
          },
          {
            label: "Sessions Joined",
            value: metrics?.participatedCount ?? 0,
            href: "/debates",
            hint: "Debater & audience",
          },
          {
            label: "Claims Checked",
            value: metrics?.claimsCheckedCount ?? 0,
            href: "/debates",
            hint: "AI evidence audits",
          },
          {
            label: "Analytical Reports",
            value: metrics?.reportsCount ?? 0,
            href: "/debates",
            hint: "Post-debate summaries",
          },
        ].map((stat) => (
          <Link
            key={stat.label}
            href={stat.href}
            className="rounded-2xl border border-[#E5DFD2] bg-white p-5 transition hover:border-[#D9AD60] dark:border-[#3B4C63] dark:bg-[#20334E]"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-300">
              {stat.label}
            </p>
            <p className="mt-2 text-3xl font-bold text-[#192F50] dark:text-[#F8F5EC]">
              {loading ? "—" : stat.value}
            </p>
            <p className="mt-1 text-xs text-[#B58A42] dark:text-[#D9AD60]">
              {stat.hint}
            </p>
          </Link>
        ))}
      </section>

      {/* Quick Actions */}
      <section className="grid gap-4 md:grid-cols-2">
        <Link
          href="/debates/create"
          className="rounded-2xl bg-[#192F50] p-6 text-white transition hover:bg-[#304765]"
        >
          <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-[#D9AD60] text-xl font-bold text-[#192F50]">
            +
          </div>

          <h2 className="text-xl font-bold">Create a Debate</h2>

          <p className="mt-2 text-sm text-slate-300">
            Generate an AI Topic Brief, run debater prechecks, and moderate a
            live room.
          </p>

          <p className="mt-4 text-sm font-semibold text-[#D9AD60]">
            Create debate →
          </p>
        </Link>

        <Link
          href="/debates/discover"
          className="rounded-2xl border border-[#E5DFD2] bg-white p-6 transition hover:border-[#D9AD60] dark:border-[#3B4C63] dark:bg-[#20334E]"
        >
          <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-[#E8EFED] text-xl text-[#5F9186] dark:bg-[#243F40] dark:text-[#9DC7BC]">
            ◉
          </div>

          <h2 className="text-xl font-bold text-[#192F50] dark:text-[#F8F5EC]">
            Discover Debates
          </h2>

          <p className="mt-2 text-sm text-slate-500 dark:text-slate-300">
            Explore public debates, follow live fact-checks, and cast your
            audience vote.
          </p>

          <p className="mt-4 text-sm font-semibold text-[#B58A42] dark:text-[#D9AD60]">
            Explore debates →
          </p>
        </Link>
      </section>

      {/* Your Active & Upcoming Rooms */}
      {!loading && data && data.activeUserDebates.length > 0 && (
        <section>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-[#192F50] dark:text-[#F8F5EC]">
                Your Active & Upcoming Rooms
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-300">
                Jump directly back into precheck preparation or your live room.
              </p>
            </div>

            <Link
              href="/debates"
              className="text-sm font-semibold text-[#B58A42] hover:underline dark:text-[#D9AD60]"
            >
              All my debates →
            </Link>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {data.activeUserDebates.map((room) => {
              const badge = getStatusBadge(room.status);
              return (
                <article
                  key={room.id}
                  className="flex flex-col justify-between rounded-2xl border border-[#E5DFD2] bg-white p-5 dark:border-[#3B4C63] dark:bg-[#20334E]"
                >
                  <div>
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-[#F3EBDD] px-3 py-1 text-xs font-medium text-[#9B7435] dark:bg-[#2B3543] dark:text-[#D9AD60]">
                          {room.category ?? "General"}
                        </span>
                        <span className="rounded-full bg-[#192F50] px-2.5 py-0.5 text-[11px] font-semibold text-white dark:bg-[#304765]">
                          {room.myRole}
                        </span>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${badge.className}`}
                      >
                        {badge.isLive && (
                          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                        )}
                        {badge.label}
                      </span>
                    </div>

                    <h3 className="text-lg font-bold text-[#192F50] dark:text-[#F8F5EC]">
                      {room.title}
                    </h3>

                    {room.coreSummary && (
                      <p className="mt-1.5 line-clamp-2 text-sm text-slate-500 dark:text-slate-300">
                        {room.coreSummary}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E5DFD2] pt-4 dark:border-[#3B4C63]">
                    <span className="text-xs text-slate-500 dark:text-slate-300">
                      {room.participantCount} participants ·{" "}
                      {room.durationMinutes}m
                    </span>

                    <div className="flex items-center gap-2">
                      <Link
                        href={`/debates/${room.id}/precheck`}
                        className="rounded-lg border border-[#D8DDE5] px-3 py-1.5 text-xs font-semibold transition hover:bg-[#F8F5EC] dark:border-[#52637C] dark:hover:bg-[#304765]"
                      >
                        Precheck
                      </Link>
                      <Link
                        href={`/debates/${room.id}/live`}
                        className="rounded-lg bg-[#192F50] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#304765] dark:bg-[#D9AD60] dark:text-[#101D30]"
                      >
                        {room.status === "LIVE" ? "Enter Live →" : "Open Room →"}
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Public Debates Preview */}
      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#192F50] dark:text-[#F8F5EC]">
              Public Debates
            </h2>

            <p className="mt-1 text-sm text-slate-500 dark:text-slate-300">
              Explore live and upcoming community rooms.
            </p>
          </div>

          <Link
            href="/debates/discover"
            className="text-sm font-semibold text-[#B58A42] hover:underline dark:text-[#D9AD60]"
          >
            View all →
          </Link>
        </div>

        {loading ? (
          <div className="grid gap-4 xl:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="animate-pulse rounded-2xl border border-[#E5DFD2] bg-white p-5 dark:border-[#3B4C63] dark:bg-[#20334E]"
              >
                <div className="h-5 w-24 rounded-full bg-slate-200 dark:bg-[#304765]" />
                <div className="mt-4 h-6 w-4/5 rounded bg-slate-200 dark:bg-[#304765]" />
                <div className="mt-3 h-12 w-full rounded bg-slate-100 dark:bg-[#172940]" />
              </div>
            ))}
          </div>
        ) : data && data.publicDebates.length > 0 ? (
          <div className="grid gap-4 xl:grid-cols-3">
            {data.publicDebates.map((debate) => {
              const badge = getStatusBadge(debate.status);
              const destinationHref =
                debate.status === "LIVE"
                  ? `/debates/${debate.id}/live`
                  : debate.status === "ENDED"
                  ? `/debates/${debate.id}/report`
                  : `/debates/${debate.id}/precheck`;
              const actionLabel =
                debate.status === "LIVE"
                  ? "Join live room →"
                  : debate.status === "ENDED"
                  ? "View report →"
                  : "View brief & precheck →";

              return (
                <article
                  key={debate.id}
                  className="flex flex-col justify-between rounded-2xl border border-[#E5DFD2] bg-white p-5 transition hover:border-[#D9AD60] dark:border-[#3B4C63] dark:bg-[#20334E]"
                >
                  <div>
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <span className="rounded-full bg-[#F3EBDD] px-3 py-1 text-xs font-medium text-[#9B7435] dark:bg-[#2B3543] dark:text-[#D9AD60]">
                        {debate.category ?? "General"}
                      </span>

                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${badge.className}`}
                      >
                        {badge.isLive && (
                          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                        )}
                        {badge.label}
                      </span>
                    </div>

                    <h3 className="text-lg font-bold text-[#192F50] dark:text-[#F8F5EC]">
                      {debate.title}
                    </h3>

                    {debate.coreSummary && (
                      <p className="mt-2 line-clamp-2 text-sm text-slate-500 dark:text-slate-300">
                        {debate.coreSummary}
                      </p>
                    )}
                  </div>

                  <div className="mt-4">
                    <p className="text-xs text-slate-500 dark:text-slate-300">
                      Host: {debate.hostName} · {debate.participantCount}{" "}
                      {debate.participantCount === 1
                        ? "participant"
                        : "participants"}
                    </p>

                    <Link
                      href={destinationHref}
                      className="mt-4 inline-block text-sm font-semibold text-[#B58A42] hover:underline dark:text-[#D9AD60]"
                    >
                      {actionLabel}
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-[#E5DFD2] bg-white p-6 text-sm text-slate-500 dark:border-[#3B4C63] dark:bg-[#20334E] dark:text-slate-300">
            No public debates are open right now.{" "}
            <Link
              href="/debates/create"
              className="font-semibold text-[#B58A42] hover:underline dark:text-[#D9AD60]"
            >
              Create the first debate →
            </Link>
          </div>
        )}
      </section>

      {/* Recent Analytical Reports */}
      {!loading && data && data.recentReports.length > 0 && (
        <section>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-[#192F50] dark:text-[#F8F5EC]">
                Recent Analytical Reports
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-300">
                Neutral post-debate syntheses, evidence audits, and audience poll
                summaries.
              </p>
            </div>
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            {data.recentReports.map((report) => (
              <article
                key={report.id}
                className="flex flex-col justify-between rounded-2xl border border-[#E5DFD2] bg-white p-5 transition hover:border-[#D9AD60] dark:border-[#3B4C63] dark:bg-[#20334E]"
              >
                <div>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span className="rounded-full bg-[#F3EBDD] px-3 py-1 text-xs font-medium text-[#9B7435] dark:bg-[#2B3543] dark:text-[#D9AD60]">
                      {report.category ?? "General"}
                    </span>
                    <span className="text-xs text-slate-400">
                      {new Date(report.generatedAt).toLocaleDateString("en-IN", {
                        month: "short",
                        day: "numeric",
                      })}
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-[#192F50] dark:text-[#F8F5EC]">
                    {report.title}
                  </h3>

                  <p className="mt-2 line-clamp-3 text-xs leading-5 text-slate-600 dark:text-slate-300">
                    {report.summary}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[#E5DFD2] pt-3 dark:border-[#3B4C63]">
                  <span className="text-xs text-slate-500 dark:text-slate-300">
                    {report.claimsCount} claims · {report.votesCount} votes
                  </span>

                  <Link
                    href={`/debates/${report.debateId}/report`}
                    className="text-xs font-semibold text-[#B58A42] hover:underline dark:text-[#D9AD60]"
                  >
                    Read report →
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}