"use client";

import { Suspense, useCallback, useEffect, useRef, useState, use } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import DashboardSidebar from "@/components/dashboard-sidebar";

type ReportData = {
  executive_summary: string;
  participant_analyses: Array<{
    participant_id: string;
    display_name: string;
    role: string;
    core_stance: string;
    key_arguments: string[];
    evidence_usage_notes: string;
    logical_consistency_notes: string;
  }>;
  claim_highlights: Array<{
    speaker_name: string;
    normalized_claim: string;
    verdict: string;
    explanation: string;
    sources: string[];
  }>;
  unanswered_questions: string[];
  moderator_takeaways: string[];
  vote_summary?: {
    total_votes: number;
    breakdown: Array<{
      participant_id: string;
      display_name: string;
      role: string;
      votes: number;
    }>;
  };
  model_name?: string;
};

type StoredReport = {
  id: string;
  debateId: string;
  summary: string;
  reportData: ReportData;
  isPublished: boolean;
  generatedAt: string;
};

function DebateReportContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: debateId } = use(params);
  const router = useRouter();
  const autoGenerate = useSearchParams().get("generate") === "1";
  const autoStarted = useRef<string | null>(null);

  const [debateTitle, setDebateTitle] = useState("");
  const [debateStatus, setDebateStatus] = useState("");
  const [canGenerate, setCanGenerate] = useState(false);
  const [isPendingApproval, setIsPendingApproval] = useState(false);
  const [stats, setStats] = useState<{
    transcripts: number;
    factualClaims: number;
    votes: number;
  } | null>(null);
  const [report, setReport] = useState<StoredReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [togglingPublish, setTogglingPublish] = useState(false);
  const [error, setError] = useState("");

  const handleGenerateReport = useCallback(async () => {
    setGenerating(true);
    setError("");
    try {
      const response = await fetch(`/api/debates/${debateId}/report`, {
        method: "POST",
      });
      const data = await response.json();
      if (response.status === 410 && data.redirectTo) {
        router.replace(data.redirectTo);
        return;
      }
      if (data.debateStatus) setDebateStatus(data.debateStatus);
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to generate report.");
      }
      setReport(data.report);
      setIsPendingApproval(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Report generation failed.");
    } finally {
      setGenerating(false);
    }
  }, [debateId, router]);

  useEffect(() => {
    let cancelled = false;

    async function fetchReport() {
      try {
        const response = await fetch(`/api/debates/${debateId}/report`, {
          cache: "no-store",
        });
        const data = await response.json();
        if (cancelled) return;
        if (response.status === 410 && data.redirectTo) {
          router.replace(data.redirectTo);
          return;
        }
        if (!response.ok) {
          throw new Error(data.error ?? "Failed to load report.");
        }
        setDebateTitle(data.debate.title);
        setDebateStatus(data.debate.status);
        setCanGenerate(Boolean(data.canGenerate));
        setIsPendingApproval(Boolean(data.isPendingApproval));
        setStats(data.stats);
        setReport(data.report ?? null);
        if (autoGenerate && data.canGenerate && autoStarted.current !== debateId &&
          (data.debate.status === "LIVE" || (data.debate.status === "ENDED" && !data.report))) {
          autoStarted.current = debateId;
          void handleGenerateReport();
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Could not load report."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void fetchReport();

    return () => {
      cancelled = true;
    };
  }, [autoGenerate, debateId, handleGenerateReport, router]);

  async function handleTogglePublish() {
    if (!report) return;
    setTogglingPublish(true);
    setError("");
    try {
      const response = await fetch(`/api/debates/${debateId}/report`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublished: !report.isPublished }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to update publish status.");
      }
      setReport(data.report);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Publish status update failed."
      );
    } finally {
      setTogglingPublish(false);
    }
  }

  const data = report?.reportData;

  return (
    <main className="dashboard-shell flex min-h-screen flex-col md:flex-row">
      <DashboardSidebar />

      <div className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-5xl">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <Link
              href={debateStatus === "ENDED" ? "/debates" : `/debates/${debateId}/live`}
              className="text-sm font-semibold text-[#B58A42] hover:underline dark:text-[#D9AD60]"
            >
              {debateStatus === "ENDED" ? "← Back to My Debates" : "← Back to Live Debate Room"}
            </Link>

            {canGenerate && (
              <div className="flex flex-wrap items-center gap-2">
                {report && (
                  <button
                    type="button"
                    onClick={() => void handleTogglePublish()}
                    disabled={togglingPublish}
                    className={`rounded-xl px-4 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                      report.isPublished
                        ? "border border-emerald-600 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                        : "bg-emerald-700 text-white hover:bg-emerald-800"
                    }`}
                  >
                    {togglingPublish
                      ? "Updating..."
                      : report.isPublished
                      ? "Published ✓ (Click to Unpublish)"
                      : "Approve & Publish Report"}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleGenerateReport()}
                  disabled={generating}
                  className="rounded-xl bg-[#192F50] px-4 py-2 text-xs font-semibold text-white hover:bg-[#304765] disabled:opacity-50 dark:bg-[#D9AD60] dark:text-[#101D30]"
                >
                  {generating
                    ? "Synthesizing Analytical Report..."
                    : report
                    ? "Regenerate Report"
                    : "Generate Post-Debate Report"}
                </button>
              </div>
            )}
          </div>

          {loading ? (
            <div className="shell-glass p-8 text-sm text-slate-500">
              Loading post-debate analytical report...
            </div>
          ) : (
            <>
              {error && (
                <div
                  role="alert"
                  className="mb-6 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-700"
                >
                  {error}
                </div>
              )}

              <header className="shell-glass mb-6 p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#F3EBDD] px-3 py-1 text-xs font-semibold text-[#B58A42] dark:bg-[#2B3543] dark:text-[#D9AD60]">
                      Post-Debate Analytical Report · Status: {debateStatus}
                    </span>
                    {report && (
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          report.isPublished
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {report.isPublished
                          ? "Published to Participants"
                          : "Draft (Moderator Preview Only)"}
                      </span>
                    )}
                  </div>

                  {stats && (
                    <span className="text-xs text-slate-500">
                      {stats.transcripts} utterances · {stats.factualClaims}{" "}
                      claims · {stats.votes} votes
                    </span>
                  )}
                </div>

                <h1 className="mt-3 text-2xl font-bold">{debateTitle}</h1>
              </header>

              {!data ? (
                <section className="shell-glass border-dashed border-[#D9AD60] p-8 text-center">
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    {isPendingApproval
                      ? "The post-debate analytical report has been drafted and is awaiting moderator approval before publication."
                      : canGenerate
                      ? "No analytical report has been generated yet. Click Generate Post-Debate Report to synthesize the transcript and fact-check audit."
                      : "No analytical report has been published yet for this debate."}
                  </p>
                </section>
              ) : (
                <div className="space-y-6">
                  {/* Executive Summary */}
                  <section className="shell-glass p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-lg font-bold">Executive Synthesis</h2>
                      {report?.generatedAt && (
                        <span className="text-xs text-slate-400">
                          Generated{" "}
                          {new Date(report.generatedAt).toLocaleString()}
                        </span>
                      )}
                    </div>
                    <p className="mt-3 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                      {data.executive_summary}
                    </p>
                  </section>

                  {/* Audience Vote Summary */}
                  {data.vote_summary &&
                    data.vote_summary.breakdown.length > 0 && (
                      <section className="shell-glass p-6">
                        <div className="flex items-center justify-between">
                          <h2 className="text-lg font-bold">
                            Audience Poll Results
                          </h2>
                          <span className="text-xs font-semibold text-slate-500">
                            Total Votes: {data.vote_summary.total_votes}
                          </span>
                        </div>

                        <div className="mt-4 grid gap-3 sm:grid-cols-2">
                          {data.vote_summary.breakdown.map((v) => {
                            const pct =
                              data.vote_summary!.total_votes > 0
                                ? Math.round(
                                    (v.votes /
                                      data.vote_summary!.total_votes) *
                                      100
                                  )
                                : 0;
                            return (
                              <div
                                key={v.participant_id}
                                className="rounded-xl border border-slate-200 bg-[#FAFAF8] p-4 dark:border-[#3B4C63] dark:bg-[#172940]"
                              >
                                <div className="flex items-center justify-between text-sm font-semibold">
                                  <span>{v.display_name}</span>
                                  <span>
                                    {v.votes} ({pct}%)
                                  </span>
                                </div>
                                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                                  <div
                                    className="h-full bg-[#B58A42]"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    )}

                  {/* Participant Argument & Evidence Analysis */}
                  {data.participant_analyses.length > 0 && (
                    <section className="grid gap-4 md:grid-cols-2">
                      {data.participant_analyses.map((p) => (
                        <article
                          key={p.participant_id}
                          className="shell-glass p-6"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-base font-bold">
                              {p.display_name}
                            </h3>
                            <span className="rounded-full bg-[#F3EBDD] px-2.5 py-0.5 text-xs font-semibold text-[#B58A42]">
                              {p.role}
                            </span>
                          </div>

                          <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">
                            {p.core_stance}
                          </p>

                          <h4 className="mt-4 text-xs font-bold uppercase tracking-wide text-[#B58A42]">
                            Key Arguments
                          </h4>
                          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm">
                            {p.key_arguments.map((arg, idx) => (
                              <li key={idx}>{arg}</li>
                            ))}
                          </ul>

                          <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">
                            <strong>Evidence Usage:</strong>{" "}
                            {p.evidence_usage_notes}
                          </p>
                          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
                            <strong>Logical Consistency:</strong>{" "}
                            {p.logical_consistency_notes}
                          </p>
                        </article>
                      ))}
                    </section>
                  )}

                  {/* Fact-Checked Claims Summary */}
                  {data.claim_highlights.length > 0 && (
                    <section className="shell-glass p-6">
                      <h2 className="text-lg font-bold">
                        Factual Claims & Evidence Audit
                      </h2>
                      <div className="mt-4 space-y-3">
                        {data.claim_highlights.map((c, idx) => (
                          <div
                            key={idx}
                            className="rounded-xl border border-slate-200 bg-[#FAFAF8] p-4 text-sm dark:border-[#3B4C63] dark:bg-[#172940]"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold">
                                {c.speaker_name}
                              </span>
                              <span className="rounded-md bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-800">
                                {c.verdict}
                              </span>
                            </div>
                            <p className="mt-1.5 font-medium">
                              {c.normalized_claim}
                            </p>
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                              {c.explanation}
                            </p>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Unanswered Questions & Moderator Takeaways */}
                  <section className="grid gap-4 md:grid-cols-2">
                    <div className="shell-glass p-6">
                      <h3 className="text-base font-bold">
                        Important Unanswered Questions
                      </h3>
                      <ul className="mt-3 list-disc space-y-1.5 pl-4 text-sm">
                        {data.unanswered_questions.map((q, idx) => (
                          <li key={idx}>{q}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="shell-glass p-6">
                      <h3 className="text-base font-bold">
                        Moderator Takeaways
                      </h3>
                      <ul className="mt-3 list-disc space-y-1.5 pl-4 text-sm">
                        {data.moderator_takeaways.map((t, idx) => (
                          <li key={idx}>{t}</li>
                        ))}
                      </ul>
                    </div>
                  </section>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}

export default function DebateReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="dashboard-shell flex min-h-screen items-center justify-center">
          Loading post-debate analytical report...
        </main>
      }
    >
      <DebateReportContent params={params} />
    </Suspense>
  );
}
