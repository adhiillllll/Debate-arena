"use client";

import { Suspense, useEffect, useState, use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import DashboardSidebar from "@/components/dashboard-sidebar";
import PublicDebateActions, { type DebateParticipation } from "@/components/public-debate-actions";

type PrecheckQuestion = {
  question_id: string;
  question: string;
  core_concept: string;
  expected_criteria: string[];
  common_fallacies: string[];
};

type StoredBrief = {
  id: string;
  debateId: string;
  coreSummary: string;
  modelName: string;
  briefData: {
    core_concepts: string[];
    key_premises: string[];
    questions: PrecheckQuestion[];
  };
};

type SubmissionRecord = {
  id: string;
  questionId: string;
  debaterResponse: string;
  isValid: boolean;
  score: number | null;
  feedback: string;
  suggestion: string | null;
};

type DebateSummary = {
  id: string;
  title: string;
  topic: string;
  description: string | null;
  category: string | null;
  durationMinutes: number;
  status: string;
  visibility: "PUBLIC" | "PRIVATE";
  scheduledAt: string | null;
};

type LinkedEvidenceSource = {
  linkId: string;
  addedAt: string;
  sourceId: string;
  title: string;
  publisher: string | null;
  url: string;
  sourceType: string;
  retrievedAt: string;
  chunkCount: number;
};

const SOURCE_TYPE_OPTIONS = [
  { value: "GOVERNMENT", label: "Government / Official" },
  { value: "RESEARCH_PAPER", label: "Research Paper" },
  { value: "NEWS", label: "News Report" },
  { value: "ORGANIZATION", label: "Organization / NGO" },
  { value: "OTHER", label: "Other Reference" },
];

function DebatePrecheckContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: debateId } = use(params);
  const router = useRouter();

  const [debate, setDebate] = useState<DebateSummary | null>(null);
  const [participant, setParticipant] = useState<DebateParticipation | null>(null);
  const [brief, setBrief] = useState<StoredBrief | null>(null);
  const [submissions, setSubmissions] = useState<
    Record<string, SubmissionRecord>
  >({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [evidenceSources, setEvidenceSources] = useState<
    LinkedEvidenceSource[]
  >([]);

  // Evidence uploader state (Moderator-only)
  const [evTitle, setEvTitle] = useState("");
  const [evUrl, setEvUrl] = useState("");
  const [evPublisher, setEvPublisher] = useState("");
  const [evSourceType, setEvSourceType] = useState("RESEARCH_PAPER");
  const [evContent, setEvContent] = useState("");
  const [ingesting, setIngesting] = useState(false);
  const [ingestNotice, setIngestNotice] = useState("");
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [generating, setGenerating] = useState(false);
  const [validatingId, setValidatingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function fetchPrecheck() {
      try {
        const response = await fetch(`/api/debates/${debateId}/precheck`, {
          cache: "no-store",
        });
        const data = await response.json();

        if (cancelled) return;
        if (response.status === 410 && data.redirectTo) {
          router.replace(data.redirectTo);
          return;
        }
        if (!response.ok) {
          throw new Error(data.error ?? "Failed to load precheck data.");
        }

        setDebate(data.debate);
        setParticipant(data.participant ?? null);
        setBrief(data.topicBrief ?? null);
        setEvidenceSources(data.evidenceSources ?? []);

        const subMap: Record<string, SubmissionRecord> = {};
        const draftMap: Record<string, string> = {};
        for (const item of data.submissions ?? []) {
          subMap[item.questionId] = item;
          draftMap[item.questionId] = item.debaterResponse;
        }
        setSubmissions(subMap);
        setDrafts((prev) => ({ ...draftMap, ...prev }));
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Something went wrong.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void fetchPrecheck();

    return () => {
      cancelled = true;
    };
  }, [debateId, refreshKey, router]);

  const open = debate && ["DRAFT", "SCHEDULED", "LIVE"].includes(debate.status);
  const poll = open && (participant?.status === "PENDING" || debate.status === "LIVE" || Boolean(debate.scheduledAt));
  useEffect(() => {
    if (!open) return;
    const refresh = () => setRefreshKey(current => current + 1);
    const timer = poll ? setInterval(refresh, 10_000) : undefined;
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [open, poll]);

  async function handleGenerateBrief() {
    setGenerating(true);
    setError("");
    try {
      const response = await fetch(`/api/debates/${debateId}/precheck`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate_brief" }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to generate topic brief.");
      }
      setLoading(true);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Topic brief generation failed."
      );
    } finally {
      setGenerating(false);
    }
  }

  async function handleIngestEvidence(e: React.FormEvent) {
    e.preventDefault();
    if (!evTitle.trim() || !evUrl.trim() || !evContent.trim()) return;

    setIngesting(true);
    setError("");
    setIngestNotice("");
    try {
      const response = await fetch(`/api/debates/${debateId}/precheck`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ingest_evidence",
          title: evTitle.trim(),
          url: evUrl.trim(),
          publisher: evPublisher.trim() || null,
          sourceType: evSourceType,
          content: evContent.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to ingest evidence source.");
      }

      setIngestNotice(
        `Indexed "${evTitle.trim()}" into pgvector (${data.chunksInserted} chunk${
          data.chunksInserted === 1 ? "" : "s"
        }) and linked to this debate.`
      );
      setEvTitle("");
      setEvUrl("");
      setEvPublisher("");
      setEvContent("");
      setLoading(true);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Evidence ingestion failed."
      );
    } finally {
      setIngesting(false);
    }
  }

  async function handleUnlinkEvidence(sourceId: string) {
    setUnlinkingId(sourceId);
    setError("");
    try {
      const response = await fetch(
        `/api/debates/${debateId}/precheck?sourceId=${encodeURIComponent(sourceId)}`,
        { method: "DELETE" }
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to unlink evidence.");
      }
      setEvidenceSources((prev) =>
        prev.filter((item) => item.sourceId !== sourceId)
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not unlink evidence."
      );
    } finally {
      setUnlinkingId(null);
    }
  }

  async function handleTextFileLoad(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setEvContent(text);
    if (!evTitle.trim()) {
      setEvTitle(file.name.replace(/\.[^/.]+$/, ""));
    }
    e.target.value = "";
  }

  async function handleValidateQuestion(questionId: string) {
    const answer = (drafts[questionId] ?? "").trim();
    if (!answer) return;

    setValidatingId(questionId);
    setError("");
    try {
      const response = await fetch(`/api/debates/${debateId}/precheck`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId,
          debaterResponse: answer,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Validation failed.");
      }

      const sub = data.submission;
      setSubmissions((prev) => ({
        ...prev,
        [questionId]: {
          id: sub.id,
          questionId: sub.question_id,
          debaterResponse: sub.debater_response,
          isValid: sub.is_valid,
          score: sub.score,
          feedback: sub.feedback,
          suggestion: sub.suggestion,
        },
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Validation failed.");
    } finally {
      setValidatingId(null);
    }
  }

  const questions = brief?.briefData?.questions ?? [];
  const passedCount = questions.filter(
    (q) => submissions[q.question_id]?.isValid
  ).length;
  const allPassed = questions.length > 0 && passedCount === questions.length;
  const role = participant?.status === "APPROVED" ? participant.role : null;
  const isModerator = open && role === "MODERATOR";
  const canPrepare = open && (isModerator || role === "DEBATER");

  return (
    <main className="dashboard-shell flex min-h-screen flex-col md:flex-row">
      <DashboardSidebar />

      <div className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-4xl">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <Link
              href="/"
              className="text-sm font-semibold text-[#B58A42] hover:underline dark:text-[#D9AD60]"
            >
              ← Back to Dashboard
            </Link>

            {open && role && <Link
              href={`/debates/${debateId}/live`}
              className="rounded-xl bg-[#192F50] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#304765] dark:bg-[#D9AD60] dark:text-[#101D30] dark:hover:bg-[#e5bc73]"
            >
              Enter Live Debate Room →
            </Link>}
          </div>

          {loading ? (
            <div className="shell-glass p-8 text-sm text-slate-500">
              Loading debate precheck workspace...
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

              {debate?.status === "EXPIRED" && <p className="mb-5 text-sm font-semibold">This scheduled debate’s time window has elapsed.</p>}
              {debate?.status === "ENDED" && <p className="mb-5 text-sm font-semibold">This debate has ended. The topic brief is available below.</p>}

              {debate && (
                <header className="shell-glass mb-6 p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-[#F3EBDD] px-3 py-1 text-xs font-semibold text-[#B58A42] dark:bg-[#2B3543] dark:text-[#D9AD60]">
                      {debate.category ?? "General"} · {debate.durationMinutes}{" "}
                      min{role && ` · Role: ${role}`}
                    </span>

                    {canPrepare && <span className="text-xs font-medium text-slate-500">
                      Readiness: {passedCount}/{questions.length} Passed ·{" "}
                      {evidenceSources.length} Reference Source
                      {evidenceSources.length === 1 ? "" : "s"}
                    </span>}
                  </div>

                  <h1 className="mt-3 text-2xl font-bold">{debate.title}</h1>

                  {debate.description && (
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                      {debate.description}
                    </p>
                  )}
                </header>
              )}

              {debate && open && !role && debate.visibility === "PUBLIC" && (
                <section className="shell-glass mb-6 p-5">
                  <p className="mb-3 text-sm">
                    {participant?.status === "PENDING" ? "Your request is awaiting moderator approval."
                      : participant?.status === "INVITED" ? "You have an invitation to this debate."
                      : "The moderator approves public debater seats."}
                  </p>
                  <PublicDebateActions id={debateId} status={debate.status} participant={participant}
                    onChange={setParticipant} variant="precheck" />
                </section>
              )}
              {open && debate?.visibility === "PRIVATE" && participant?.status === "INVITED" &&
                <Link href="/invitations" className="mb-6 inline-block text-sm font-semibold underline">Accept Invite →</Link>}

              {/* Curated Reference Evidence Library */}
              {open && <section className="shell-glass mb-8 p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold">
                      Curated Reference Evidence Library
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-300">
                      Add sources to ground live fact-checks. You can start the debate immediately without uploading documents.
                    </p>
                  </div>
                  <span className="rounded-full bg-[#F3EBDD] px-3 py-1 text-xs font-semibold text-[#B58A42] dark:bg-[#2B3543] dark:text-[#D9AD60]">
                    Optional · Curated Grounding
                  </span>
                </div>

                {ingestNotice && (
                  <div className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
                    {ingestNotice}
                  </div>
                )}

                {isModerator && (
                  <form
                    onSubmit={(e) => void handleIngestEvidence(e)}
                    className="mt-5 space-y-4 rounded-xl border border-[#E5DFD2] bg-[#FAFAF8] p-4 dark:border-[#3B4C63] dark:bg-[#172940]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-[#B58A42] dark:text-[#D9AD60]">
                        Add Reference Document (Moderator Only)
                      </h3>
                      <label className="cursor-pointer rounded-lg border border-[#D8DDE5] bg-white px-2.5 py-1 text-xs font-semibold text-[#192F50] hover:bg-slate-50 dark:border-[#52637C] dark:bg-[#20334E] dark:text-[#F8F5EC]">
                        Load .txt / .md File
                        <input
                          type="file"
                          accept=".txt,.md,text/plain,text/markdown"
                          onChange={(e) => void handleTextFileLoad(e)}
                          className="hidden"
                        />
                      </label>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold">
                          Document Title *
                        </label>
                        <input
                          type="text"
                          required
                          value={evTitle}
                          onChange={(e) => setEvTitle(e.target.value)}
                          placeholder="e.g., WHO 2025 Global Air Quality Report"
                          className="w-full rounded-xl border border-[#D8DDE5] bg-white px-3 py-2 text-sm outline-none focus:border-[#D9AD60] dark:border-[#52637C] dark:bg-[#20334E]"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold">
                          Canonical Source URL *
                        </label>
                        <input
                          type="url"
                          required
                          value={evUrl}
                          onChange={(e) => setEvUrl(e.target.value)}
                          placeholder="https://..."
                          className="w-full rounded-xl border border-[#D8DDE5] bg-white px-3 py-2 text-sm outline-none focus:border-[#D9AD60] dark:border-[#52637C] dark:bg-[#20334E]"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold">
                          Source Classification
                        </label>
                        <select
                          value={evSourceType}
                          onChange={(e) => setEvSourceType(e.target.value)}
                          className="w-full rounded-xl border border-[#D8DDE5] bg-white px-3 py-2 text-sm outline-none focus:border-[#D9AD60] dark:border-[#52637C] dark:bg-[#20334E]"
                        >
                          {SOURCE_TYPE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold">
                          Publisher / Institution (Optional)
                        </label>
                        <input
                          type="text"
                          value={evPublisher}
                          onChange={(e) => setEvPublisher(e.target.value)}
                          placeholder="e.g., World Health Organization"
                          className="w-full rounded-xl border border-[#D8DDE5] bg-white px-3 py-2 text-sm outline-none focus:border-[#D9AD60] dark:border-[#52637C] dark:bg-[#20334E]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold">
                        Reference Passage / Full Text *
                      </label>
                      <textarea
                        rows={4}
                        required
                        value={evContent}
                        onChange={(e) => setEvContent(e.target.value)}
                        placeholder="Paste factual excerpts, policy text, or research findings to chunk and embed (min 40 characters)..."
                        className="w-full rounded-xl border border-[#D8DDE5] bg-white p-3 text-sm outline-none focus:border-[#D9AD60] dark:border-[#52637C] dark:bg-[#20334E]"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-500">
                        {evContent.trim().length} chars
                      </span>
                      <button
                        type="submit"
                        disabled={
                          ingesting ||
                          !evTitle.trim() ||
                          !evUrl.trim() ||
                          evContent.trim().length < 40
                        }
                        className="rounded-xl bg-[#192F50] px-4 py-2 text-xs font-semibold text-white hover:bg-[#304765] disabled:opacity-50 dark:bg-[#D9AD60] dark:text-[#101D30]"
                      >
                        {ingesting
                          ? "Chunking & Embedding..."
                          : "Ingest & Link Evidence"}
                      </button>
                    </div>
                  </form>
                )}

                {evidenceSources.length === 0 ? (
                  <p className="mt-4 text-xs text-slate-500 dark:text-slate-300">
                    No debate-specific reference sources linked yet.
                    {isModerator
                      ? " Add trusted documents above so live claims can be verified against curated sources."
                      : " The moderator has not attached debate-specific reference documents yet."}
                  </p>
                ) : (
                  <ul className="mt-4 divide-y divide-[#E5DFD2] dark:divide-[#3B4C63]">
                    {evidenceSources.map((src) => (
                      <li
                        key={src.linkId}
                        className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded bg-[#F3EBDD] px-2 py-0.5 text-[11px] font-bold text-[#B58A42] dark:bg-[#2B3543] dark:text-[#D9AD60]">
                              {src.sourceType.replace("_", " ")}
                            </span>
                            <span className="text-sm font-semibold">
                              {src.title}
                            </span>
                            <span className="text-xs text-slate-500">
                              ({src.chunkCount} chunk
                              {src.chunkCount === 1 ? "" : "s"})
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            {src.publisher && <span>{src.publisher} ·</span>}
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noreferrer"
                              className="truncate text-[#B58A42] hover:underline dark:text-[#D9AD60]"
                            >
                              {src.url}
                            </a>
                          </div>
                        </div>

                        {isModerator && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleUnlinkEvidence(src.sourceId)
                            }
                            disabled={unlinkingId === src.sourceId}
                            className="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                          >
                            {unlinkingId === src.sourceId
                              ? "Removing..."
                              : "Unlink"}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>}

              {/* Topic Brief Overview */}
              {!brief ? (
                <section className="shell-glass border-dashed border-[#D9AD60] p-6 text-center">
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    The AI Topic Brief has not been generated for this debate
                    yet.
                  </p>
                  {isModerator && <button
                    type="button"
                    onClick={() => void handleGenerateBrief()}
                    disabled={generating}
                    className="mt-4 rounded-xl bg-[#192F50] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#304765] disabled:opacity-50"
                  >
                    {generating
                      ? "Generating Topic Brief..."
                      : "Generate AI Topic Brief"}
                  </button>}
                </section>
              ) : (
                <>
                  <section className="shell-glass mb-8 p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-lg font-bold">
                        AI Topic Brief & Core Framing
                      </h2>
                      {isModerator && (
                        <button
                          type="button"
                          onClick={() => void handleGenerateBrief()}
                          disabled={generating}
                          className="rounded-lg border border-[#D8DDE5] px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50 dark:border-[#52637C]"
                        >
                          {generating ? "Regenerating..." : "Regenerate Brief"}
                        </button>
                      )}
                    </div>

                    <p className="mt-3 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                      {brief.coreSummary}
                    </p>

                    <div className="mt-5 grid gap-4 md:grid-cols-2">
                      <div className="rounded-xl bg-[#FAFAF8] p-4 dark:bg-[#172940]">
                        <h3 className="text-xs font-bold uppercase tracking-wide text-[#B58A42] dark:text-[#D9AD60]">
                          Core Concepts
                        </h3>
                        <ul className="mt-2 list-disc space-y-1 pl-4 text-sm">
                          {brief.briefData.core_concepts.map((concept, i) => (
                            <li key={i}>{concept}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="rounded-xl bg-[#FAFAF8] p-4 dark:bg-[#172940]">
                        <h3 className="text-xs font-bold uppercase tracking-wide text-[#B58A42] dark:text-[#D9AD60]">
                          Key Premises
                        </h3>
                        <ul className="mt-2 list-disc space-y-1 pl-4 text-sm">
                          {brief.briefData.key_premises.map((premise, i) => (
                            <li key={i}>{premise}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </section>

                  {/* Precheck Questions */}
                  {canPrepare && <section className="space-y-5">
                    <h2 className="text-lg font-bold">
                      Debater Precheck Validation
                    </h2>

                    {questions.map((q) => {
                      const result = submissions[q.question_id];
                      const isValidating = validatingId === q.question_id;

                      return (
                        <article
                          key={q.question_id}
                          className="shell-glass p-6"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold uppercase tracking-wide text-[#B58A42] dark:text-[#D9AD60]">
                              {q.question_id.toUpperCase()} · {q.core_concept}
                            </span>

                            {result && (
                              <span
                                className={`rounded-full px-3 py-0.5 text-xs font-semibold ${
                                  result.isValid
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-amber-100 text-amber-800"
                                }`}
                              >
                                {result.isValid ? "Valid" : "Needs Refinement"} (
                                {Math.round((result.score ?? 0) * 100)}%)
                              </span>
                            )}
                          </div>

                          <p className="mt-2 font-semibold">{q.question}</p>

                          <textarea
                            rows={3}
                            value={drafts[q.question_id] ?? ""}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [q.question_id]: e.target.value,
                              }))
                            }
                            placeholder="Write your argument or position for this precheck question (English or Malayalam)..."
                            className="mt-3 w-full rounded-xl border border-[#D8DDE5] bg-[#FAFAF8] p-3 text-sm outline-none focus:border-[#D9AD60] dark:border-[#52637C] dark:bg-[#172940]"
                          />

                          <div className="mt-3 flex justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                void handleValidateQuestion(q.question_id)
                              }
                              disabled={
                                isValidating ||
                                !(drafts[q.question_id] ?? "").trim()
                              }
                              className="rounded-xl bg-[#192F50] px-4 py-2 text-xs font-semibold text-white hover:bg-[#304765] disabled:opacity-50"
                            >
                              {isValidating
                                ? "Validating with AI..."
                                : "Validate Response"}
                            </button>
                          </div>

                          {result && (
                            <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">
                              <p>
                                <strong>AI Feedback:</strong> {result.feedback}
                              </p>
                              {result.suggestion && (
                                <p className="text-amber-900">
                                  <strong>Suggestion:</strong>{" "}
                                  {result.suggestion}
                                </p>
                              )}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </section>}

                  {/* Launch Live Arena Footer */}
                  {canPrepare && <section className="shell-glass mt-8 flex flex-wrap items-center justify-between gap-4 p-6">
                    <div>
                      <h3 className="text-base font-bold">
                        {allPassed
                          ? "Precheck Complete — Ready for the Live Debate"
                          : "Live Debate Room"}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-300">
                        {allPassed
                          ? "All precheck readiness questions passed. Enter the live audio room to begin."
                          : `Completed ${passedCount} of ${questions.length} precheck validations. You can enter the live room anytime as ${role || "a participant"}.`}
                      </p>
                    </div>

                    <Link
                      href={`/debates/${debateId}/live`}
                      className={`rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition ${
                        allPassed
                          ? "bg-emerald-700 hover:bg-emerald-800"
                          : "bg-[#192F50] hover:bg-[#304765]"
                      }`}
                    >
                      Enter Live Debate Room →
                    </Link>
                  </section>}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}

export default function DebatePrecheckPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="dashboard-shell flex min-h-screen items-center justify-center">
          Loading debate precheck workspace...
        </main>
      }
    >
      <DebatePrecheckContent params={params} />
    </Suspense>
  );
}
