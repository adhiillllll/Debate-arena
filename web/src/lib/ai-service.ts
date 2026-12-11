export type PrecheckQuestion = {
  question_id: string;
  question: string;
  core_concept: string;
  expected_criteria: string[];
  common_fallacies: string[];
};

export type TopicBriefPayload = {
  id: string;
  debate_id: string;
  core_summary: string;
  core_concepts: string[];
  key_premises: string[];
  questions: PrecheckQuestion[];
  model_name: string;
};

export type PrecheckValidationPayload = {
  id: string;
  debate_id: string;
  participant_id: string;
  question_id: string;
  question_text: string;
  debater_response: string;
  is_valid: boolean;
  score: number;
  feedback: string;
  suggestion: string | null;
};

export type DebateReportRequestPayload = {
  debate_id: string;
  title: string;
  topic: string;
  description?: string | null;
  category?: string | null;
  core_summary?: string | null;
  participants: Array<{
    participant_id: string;
    display_name: string;
    role: string;
    vote_count: number;
  }>;
  transcripts: Array<{
    speaker_name: string;
    role: string;
    text: string;
    timestamp: string;
  }>;
  claims: Array<{
    speaker_name: string;
    normalized_claim: string;
    verdict: string;
    confidence?: number | null;
    explanation: string;
    sources: string[];
  }>;
  total_votes: number;
};

export type DebateReportResponsePayload = {
  debate_id: string;
  summary: string;
  report_data: {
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
  model_name: string;
};


function getAiServiceUrl(): string {
  const configured = process.env.AI_SERVICE_URL?.trim().replace(/\/$/, "");
  if (configured) {
    return configured;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("AI service is not configured for this environment.");
  }
  return "http://127.0.0.1:8000";
}

function buildHeaders(): HeadersInit {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (process.env.INTERNAL_API_SECRET) {
    headers["X-Internal-Secret"] = process.env.INTERNAL_API_SECRET;
  }
  return headers;
}

async function postToAiService<T>(
  path: string,
  body: unknown,
  timeoutMs: number,
  fallbackError: string
): Promise<T> {
  const baseUrl = getAiServiceUrl();
  const signal = AbortSignal.timeout(timeoutMs);

  let response: Response;
  let payload: string;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers: buildHeaders(),
      body: JSON.stringify(body),
      signal,
      cache: "no-store",
    });
    payload = await response.text();
  } catch (err) {
    if (signal.aborted || (err instanceof Error && err.name === "TimeoutError")) {
      throw new Error("AI service request timed out. Please try again.");
    }
    throw new Error(
      "AI service is currently unavailable. Please try again shortly."
    );
  }

  if (!response.ok) {
    let detail: unknown;
    try {
      detail = JSON.parse(payload)?.detail;
    } catch {
      // The upstream may return a non-JSON error response.
    }
    if (typeof detail === "string") throw new Error(detail);
    if (detail != null) throw new Error(JSON.stringify(detail));
    throw new Error(`${fallbackError} (${response.status})`);
  }

  return JSON.parse(payload) as T;
}

export async function requestTopicBrief(input: {
  debate_id: string;
  title: string;
  topic: string;
  description?: string | null;
  category?: string | null;
}): Promise<TopicBriefPayload> {
  return postToAiService<TopicBriefPayload>(
    "/ai/topic-brief",
    input,
    30_000,
    "AI topic brief service returned an error"
  );
}

export async function requestPrecheckValidation(input: {
  debate_id: string;
  participant_id: string;
  question_id: string;
  debater_response: string;
}): Promise<PrecheckValidationPayload> {
  return postToAiService<PrecheckValidationPayload>(
    "/ai/validate-precheck",
    input,
    30_000,
    "AI precheck validator returned an error"
  );
}

export async function requestDebateReport(
  input: DebateReportRequestPayload
): Promise<DebateReportResponsePayload> {
  return postToAiService<DebateReportResponsePayload>(
    "/ai/generate-report",
    input,
    45_000,
    "AI report generator returned an error"
  );
}

export type EvidenceIngestPayload = {
  source_id: string;
  chunks_inserted: number;
};

export async function requestEvidenceIngest(input: {
  title: string;
  url: string;
  content: string;
}): Promise<EvidenceIngestPayload> {
  return postToAiService<EvidenceIngestPayload>(
    "/ai/ingest",
    input,
    45_000,
    "AI evidence ingestion service returned an error"
  );
}
