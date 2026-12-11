import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import {
  requestEvidenceIngest,
  requestPrecheckValidation,
  requestTopicBrief,
} from "@/lib/ai-service";
import { rateLimitRequest } from "@/lib/rate-limit";
import { debateDestination, ENDED_DEBATE_MESSAGE, EXPIRED_DEBATE_MESSAGE, isOpenDebate, syncExpiredDebates } from "@/lib/debate-lifecycle";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_SOURCE_TYPES = new Set([
  "GOVERNMENT",
  "RESEARCH_PAPER",
  "NEWS",
  "ORGANIZATION",
  "OTHER",
]);

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: debateId } = await params;

    if (!UUID_REGEX.test(debateId)) {
      return NextResponse.json({ error: "Invalid debate ID." }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    await syncExpiredDebates(debateId);
    const debate = await prisma.debate.findUnique({
      where: { id: debateId },
      include: {
        topicBrief: true,
        report: { select: { id: true } },
        participants: {
          where: { userId: user.id },
          take: 1,
        },
        debateEvidence: {
          orderBy: { addedAt: "desc" },
          include: {
            source: {
              select: {
                id: true,
                title: true,
                publisher: true,
                url: true,
                sourceType: true,
                retrievedAt: true,
                _count: { select: { chunks: true } },
              },
            },
          },
        },
      },
    });

    if (!debate) {
      return NextResponse.json({ error: "Debate not found." }, { status: 404 });
    }

    const participant = debate.participants[0] ?? null;
    if (
      debate.visibility === "PRIVATE" &&
      debate.hostId !== user.id &&
      (!participant || participant.status === "REJECTED")
    ) {
      return NextResponse.json(
        { error: "You are not invited to this private debate." },
        { status: 403 }
      );
    }

    if (debate.status === "ENDED" && debate.report) {
      return NextResponse.json({ error: ENDED_DEBATE_MESSAGE, redirectTo: debateDestination(debate.id, true) }, { status: 410 });
    }

    const open = isOpenDebate(debate.status);
    const submissions = open && participant?.status === "APPROVED" ? await prisma.debatePrecheckSubmission.findMany({
      where: {
        debateId: debate.id,
        participantId: participant.id,
      },
      orderBy: { questionId: "asc" },
    }) : [];

    return NextResponse.json({
      debate: {
        id: debate.id,
        title: debate.title,
        topic: debate.topic,
        description: debate.description,
        category: debate.category,
        durationMinutes: debate.durationMinutes,
        status: debate.status,
        visibility: debate.visibility,
        scheduledAt: debate.scheduledAt,
      },
      participant: participant ? {
        id: participant.id,
        role: participant.role,
        status: participant.status,
      } : null,
      topicBrief: debate.topicBrief,
      submissions,
      evidenceSources: (open ? debate.debateEvidence : []).map((item) => ({
        linkId: item.id,
        addedAt: item.addedAt,
        sourceId: item.source.id,
        title: item.source.title,
        publisher: item.source.publisher,
        url: item.source.url,
        sourceType: item.source.sourceType,
        retrievedAt: item.source.retrievedAt,
        chunkCount: item.source._count.chunks,
      })),
    });
  } catch (error) {
    console.error("GET /api/debates/[id]/precheck error:", error);
    return NextResponse.json(
      { error: "Failed to load precheck workspace." },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: debateId } = await params;

    if (!UUID_REGEX.test(debateId)) {
      return NextResponse.json({ error: "Invalid debate ID." }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    await syncExpiredDebates(debateId);
    const debate = await prisma.debate.findUnique({
      where: { id: debateId },
      include: {
        participants: {
          where: { userId: user.id },
          take: 1,
        },
      },
    });

    if (!debate) {
      return NextResponse.json({ error: "Debate not found." }, { status: 404 });
    }

    const participant = debate.participants[0];
    if (!participant || participant.status !== "APPROVED") {
      return NextResponse.json(
        { error: "Join this debate before submitting precheck answers." },
        { status: 403 }
      );
    }
    if (!isOpenDebate(debate.status)) {
      return NextResponse.json({
        error: debate.status === "EXPIRED" ? EXPIRED_DEBATE_MESSAGE : "The debate is closed.",
      }, { status: 410 });
    }

    const isModerator =
      debate.hostId === user.id || participant.role === "MODERATOR";

    const body = await request.json();
    const action = body?.action;
    const limited = action === "generate_brief"
      ? rateLimitRequest(request, "brief", 10, user.id)
      : action === "ingest_evidence"
        ? rateLimitRequest(request, "evidence", 15, user.id)
        : rateLimitRequest(request, "precheck", 15, user.id, 5 * 60_000);
    if (limited) return limited;

    // Action 1: Generate or regenerate the Topic Brief
    if (body.action === "generate_brief") {
      if (!isModerator) {
        return NextResponse.json(
          { error: "Only the moderator can regenerate the topic brief." },
          { status: 403 }
        );
      }

      const brief = await requestTopicBrief({
        debate_id: debate.id,
        title: debate.title,
        topic: debate.topic,
        description: debate.description,
        category: debate.category,
      });

      return NextResponse.json({ topicBrief: brief });
    }

    // Action 2: Ingest curated evidence document & link to debate_evidence
    if (body.action === "ingest_evidence") {
      if (!isModerator) {
        return NextResponse.json(
          { error: "Only the moderator can upload curated reference evidence." },
          { status: 403 }
        );
      }

      const title = typeof body.title === "string" ? body.title.trim() : "";
      const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
      const content =
        typeof body.content === "string" ? body.content.trim() : "";
      const publisher =
        typeof body.publisher === "string" && body.publisher.trim()
          ? body.publisher.trim()
          : null;
      const sourceType =
        typeof body.sourceType === "string" &&
        ALLOWED_SOURCE_TYPES.has(body.sourceType.toUpperCase())
          ? (body.sourceType.toUpperCase() as
              | "GOVERNMENT"
              | "RESEARCH_PAPER"
              | "NEWS"
              | "ORGANIZATION"
              | "OTHER")
          : "OTHER";

      if (!title || !rawUrl || !content) {
        return NextResponse.json(
          { error: "Title, source URL, and document text are required." },
          { status: 400 }
        );
      }

      if (content.length < 40) {
        return NextResponse.json(
          { error: "Document content must be at least 40 characters." },
          { status: 400 }
        );
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(rawUrl);
        if (!["http:", "https:"].includes(parsedUrl.protocol)) {
          throw new Error("Invalid protocol");
        }
      } catch {
        return NextResponse.json(
          { error: "Please enter a valid http:// or https:// source URL." },
          { status: 400 }
        );
      }

      const ingested = await requestEvidenceIngest({
        title,
        url: parsedUrl.toString(),
        content,
      });

      await prisma.evidenceSource.update({
        where: { id: ingested.source_id },
        data: {
          title,
          publisher,
          sourceType,
        },
      });

      await prisma.debateEvidence.upsert({
        where: {
          debateId_sourceId: {
            debateId: debate.id,
            sourceId: ingested.source_id,
          },
        },
        update: {
          addedAt: new Date(),
        },
        create: {
          debateId: debate.id,
          sourceId: ingested.source_id,
        },
      });

      return NextResponse.json(
        {
          sourceId: ingested.source_id,
          chunksInserted: ingested.chunks_inserted,
        },
        { status: 201 }
      );
    }

    // Action 3: Validate a debater's precheck response
    if (participant.role === "AUDIENCE") {
      return NextResponse.json({ error: "Only debaters and moderators can submit precheck answers." }, { status: 403 });
    }
    const questionId =
      typeof body.questionId === "string" ? body.questionId.trim() : "";
    const debaterResponse =
      typeof body.debaterResponse === "string"
        ? body.debaterResponse.trim()
        : "";

    if (!questionId || !debaterResponse) {
      return NextResponse.json(
        { error: "questionId and debaterResponse are required." },
        { status: 400 }
      );
    }

    const validation = await requestPrecheckValidation({
      debate_id: debate.id,
      participant_id: participant.id,
      question_id: questionId,
      debater_response: debaterResponse,
    });

    return NextResponse.json({ submission: validation });
  } catch (error) {
    console.error("POST /api/debates/[id]/precheck error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Precheck operation failed.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: debateId } = await params;

    if (!UUID_REGEX.test(debateId)) {
      return NextResponse.json({ error: "Invalid debate ID." }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    await syncExpiredDebates(debateId);
    const debate = await prisma.debate.findUnique({
      where: { id: debateId },
      include: {
        participants: {
          where: { userId: user.id },
          take: 1,
        },
      },
    });

    if (!debate) {
      return NextResponse.json({ error: "Debate not found." }, { status: 404 });
    }

    const participant = debate.participants[0];
    const isModerator = debate.hostId === user.id ||
      (participant?.role === "MODERATOR" && participant.status === "APPROVED");

    if (!isModerator) {
      return NextResponse.json(
        { error: "Only the moderator can remove linked evidence." },
        { status: 403 }
      );
    }
    if (!isOpenDebate(debate.status)) {
      return NextResponse.json({
        error: debate.status === "EXPIRED" ? EXPIRED_DEBATE_MESSAGE : "The debate is closed.",
      }, { status: 410 });
    }

    const { searchParams } = new URL(request.url);
    const sourceId = searchParams.get("sourceId") ?? "";

    if (!UUID_REGEX.test(sourceId)) {
      return NextResponse.json({ error: "Invalid sourceId." }, { status: 400 });
    }

    await prisma.debateEvidence.deleteMany({
      where: {
        debateId: debate.id,
        sourceId,
      },
    });

    return NextResponse.json({ removed: true });
  } catch (error) {
    console.error("DELETE /api/debates/[id]/precheck error:", error);
    return NextResponse.json(
      { error: "Failed to unlink reference evidence." },
      { status: 500 }
    );
  }
}
