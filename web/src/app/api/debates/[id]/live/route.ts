import { RoomServiceClient } from "livekit-server-sdk";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STANDARD_ROUND_TEMPLATE: Array<{
  roundNumber: number;
  title: string;
  weight: number;
}> = [
  { roundNumber: 1, title: "Opening Statements", weight: 0.25 },
  { roundNumber: 2, title: "Main Arguments", weight: 0.35 },
  { roundNumber: 3, title: "Rebuttal & Cross-Exam", weight: 0.25 },
  { roundNumber: 4, title: "Closing Statements", weight: 0.15 },
];

function buildDefaultRounds(debateId: string, durationMinutes: number) {
  const totalSeconds = Math.max(240, (durationMinutes || 30) * 60);
  let allocated = 0;

  return STANDARD_ROUND_TEMPLATE.map((item, idx) => {
    const isLast = idx === STANDARD_ROUND_TEMPLATE.length - 1;
    const durationSeconds = isLast
      ? Math.max(60, totalSeconds - allocated)
      : Math.max(60, Math.round((totalSeconds * item.weight) / 30) * 30);
    allocated += durationSeconds;

    return {
      debateId,
      roundNumber: item.roundNumber,
      title: item.title,
      durationSeconds,
    };
  });
}

export async function GET(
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

    const sync = request.nextUrl.searchParams.has("sync");
    const debate = await prisma.debate.findUnique({
      where: { id: debateId },
      include: {
        debateEvidence: { take: sync ? 0 : undefined, select: { source: { select: { title: true, url: true } } } },
        topicBrief: {
          select: { id: true, coreSummary: true },
        },
        rounds: {
          orderBy: { roundNumber: "asc" },
        },
        participants: {
          include: {
            user: {
              select: { id: true, displayName: true, username: true },
            },
          },
          orderBy: { createdAt: "asc" },
        },
        transcripts: {
          where: { isFinal: true },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 200,
        },
        factualClaims: {
          orderBy: { detectedAt: "desc" },
          take: sync ? 0 : 100,
          include: {
            results: {
              orderBy: { checkedAt: "desc" },
              take: 1,
              include: {
                evidence: {
                  include: {
                    evidenceChunk: {
                      include: {
                        source: {
                          select: { id: true, title: true, url: true },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!debate) {
      return NextResponse.json({ error: "Debate not found." }, { status: 404 });
    }

    const myParticipant =
      debate.participants.find((p) => p.userId === user.id) ?? null;

    if (
      (!myParticipant || myParticipant.status === "REJECTED") &&
      debate.visibility === "PRIVATE" &&
      debate.hostId !== user.id
    ) {
      return NextResponse.json(
        { error: "You are not invited to this private debate." },
        { status: 403 }
      );
    }

    const participantSummaries = debate.participants.map((p) => ({
      id: p.id,
      userId: p.userId,
      role: p.role,
      status: p.status,
      displayName:
        p.user.displayName ?? p.user.username ?? `Participant (${p.role})`,
    }));

    const recentComments = await prisma.debateComment.findMany({
      where: { debateId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 100,
      select: {
        id: true,
        content: true,
        stance: true,
        createdAt: true,
        user: { select: { displayName: true, username: true } },
      },
    });

    const participantLookup = new Map(
      participantSummaries.map((p) => [p.id, p])
    );

    const hydratedTranscripts = debate.transcripts.reverse().map((t) => {
      const speaker = t.participantId
        ? participantLookup.get(t.participantId)
        : undefined;
      return {
        id: t.id,
        transcriptId: t.id,
        participantIdentity: t.participantId ?? "unknown",
        participantId: t.participantId,
        displayName: speaker?.displayName ?? "Speaker",
        role: speaker?.role ?? "DEBATER",
        text: t.text,
        timestamp: (t.startedAt ?? t.createdAt).toISOString(),
        language: t.language ?? undefined,
      };
    });

    const hydratedFactChecks = debate.factualClaims.flatMap((claim) => {
      const latestResult = claim.results[0];
      if (!latestResult) return [];

      const speaker = claim.participantId
        ? participantLookup.get(claim.participantId)
        : undefined;

      const safeReviewStatus = (
        ["PENDING", "REVIEWED", "DISMISSED"].includes(latestResult.reviewStatus)
          ? latestResult.reviewStatus
          : "PENDING"
      ) as "PENDING" | "REVIEWED" | "DISMISSED";

      return [
        {
          localId: latestResult.id,
          claimId: claim.id,
          factCheckResultId: latestResult.id,
          participantIdentity: claim.participantId ?? "unknown",
          participantId: claim.participantId,
          displayName: speaker?.displayName ?? "Speaker",
          role: speaker?.role ?? "DEBATER",
          originalText: claim.originalText,
          normalizedClaim: claim.normalizedClaim,
          verdict: latestResult.verdict,
          confidence: latestResult.confidence ?? 0,
          explanation: latestResult.explanation,
          uncertaintyNote: latestResult.uncertaintyNote,
          timestamp: claim.detectedAt.toISOString(),
          reviewStatus: safeReviewStatus,
          sources: latestResult.evidence.map((ev) => ({
            chunkId: ev.evidenceChunk.id,
            sourceId: ev.evidenceChunk.source.id,
            chunkIndex: ev.evidenceChunk.chunkIndex,
            similarity: ev.relevanceScore ?? 0,
            title: ev.evidenceChunk.source.title,
            url: ev.evidenceChunk.source.url,
            content: ev.evidenceChunk.content,
          })),
        },
      ];
    });

    return NextResponse.json({
      debate: {
        id: debate.id,
        title: debate.title,
        topic: debate.topic,
        description: debate.description,
        category: debate.category,
        durationMinutes: debate.durationMinutes,
        maxDebaters: debate.maxDebaters,
        status: debate.status,
        visibility: debate.visibility,
        coreSummary: debate.topicBrief?.coreSummary ?? null,
        audienceCommentsEnabled: debate.audienceCommentsEnabled,
      },
      rounds: debate.rounds.map((r) => ({
        id: r.id,
        roundNumber: r.roundNumber,
        title: r.title,
        durationSeconds: r.durationSeconds,
        pausedRemainingSeconds: r.pausedRemainingSeconds,
        startedAt: r.startedAt ? r.startedAt.toISOString() : null,
        endedAt: r.endedAt ? r.endedAt.toISOString() : null,
      })),
      sources: debate.debateEvidence.map(e => e.source),
      participants: participantSummaries.filter((p) => p.status === "APPROVED"),
      comments: recentComments.reverse().map(({ user: author, ...comment }) => ({
        ...comment,
        displayName: author.displayName ?? author.username ?? "Participant",
      })),
      transcripts: hydratedTranscripts,
      factChecks: hydratedFactChecks,
    });
  } catch (error) {
    console.error("GET /api/debates/[id]/live error:", error);
    return NextResponse.json(
      { error: "Failed to load live debate room." },
      { status: 500 }
    );
  }
}

export async function PATCH(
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

    const debate = await prisma.debate.findUnique({
      where: { id: debateId },
      include: {
        participants: true,
        rounds: { orderBy: { roundNumber: "asc" } },
      },
    });

    if (!debate) {
      return NextResponse.json({ error: "Debate not found." }, { status: 404 });
    }

    const callerParticipant = debate.participants.find(
      (p) => p.userId === user.id
    );
    const isModerator =
      debate.hostId === user.id || callerParticipant?.role === "MODERATOR";

    if (!isModerator) {
      return NextResponse.json(
        { error: "Only the moderator can update debate settings." },
        { status: 403 }
      );
    }

    const body = await request.json();

    if (body?.action === "set_audience_comments") {
      if (typeof body.enabled !== "boolean") {
        return NextResponse.json({ error: "A boolean enabled value is required." }, { status: 400 });
      }
      const settings = await prisma.debate.update({
        where: { id: debateId },
        data: { audienceCommentsEnabled: body.enabled },
        select: { audienceCommentsEnabled: true },
      });
      return NextResponse.json(settings);
    }

    // Action 0: Persist moderator review status on a live fact-check card
    if (body.action === "review_fact_check") {
      const resultId =
        typeof body.factCheckResultId === "string"
          ? body.factCheckResultId.trim()
          : "";
      const nextReviewStatus =
        typeof body.reviewStatus === "string"
          ? body.reviewStatus.toUpperCase()
          : "";

      if (
        !UUID_REGEX.test(resultId) ||
        !["PENDING", "REVIEWED", "DISMISSED"].includes(nextReviewStatus)
      ) {
        return NextResponse.json(
          { error: "Valid factCheckResultId and reviewStatus are required." },
          { status: 400 }
        );
      }

      const existingResult = await prisma.factCheckResult.findFirst({
        where: {
          id: resultId,
          claim: { debateId: debate.id },
        },
        select: { id: true },
      });

      if (!existingResult) {
        return NextResponse.json(
          { error: "Fact-check result not found in this debate." },
          { status: 404 }
        );
      }

      const updatedResult = await prisma.factCheckResult.update({
        where: { id: resultId },
        data: { reviewStatus: nextReviewStatus },
        select: { id: true, reviewStatus: true },
      });

      return NextResponse.json({ factCheckResult: updatedResult });
    }

    // Action 1: Initialize standard 4-round structure
    if (body.action === "init_rounds") {
      if (debate.rounds.length === 0) {
        await prisma.debateRound.createMany({
          data: buildDefaultRounds(debate.id, debate.durationMinutes),
          skipDuplicates: true,
        });
      }

      const rounds = await prisma.debateRound.findMany({
        where: { debateId: debate.id },
        orderBy: { roundNumber: "asc" },
      });

      return NextResponse.json({ rounds });
    }

    const action = typeof body.action === "string" ? body.action.toLowerCase() : "";
    if (["pause", "resume", "restart", "reset_round_timer", "next_round", "start_round"].includes(action)) {
      return await prisma.$transaction(async tx => {
        // Serialize round transitions with other moderator updates.
        await tx.$queryRaw`SELECT id FROM debates WHERE id = ${debateId}::uuid FOR UPDATE`;
        const latest = await tx.debate.findUniqueOrThrow({
          where: { id: debateId },
          select: { status: true, durationMinutes: true },
        });
        if (latest.status === "ENDED" || latest.status === "CANCELLED") {
          return NextResponse.json({ error: "The debate is closed." }, { status: 409 });
        }
        const getRounds = () => tx.debateRound.findMany({
          where: { debateId },
          orderBy: { roundNumber: "asc" },
        });
        let rounds = await getRounds();
        if (rounds.length === 0 && action === "next_round") {
          await tx.debateRound.createMany({
            data: buildDefaultRounds(debateId, latest.durationMinutes),
            skipDuplicates: true,
          });
          rounds = await getRounds();
        }

        const active = rounds.find(r => r.startedAt !== null && r.endedAt === null);
        const now = new Date();
        if (action === "next_round" && body.roundId && body.roundId !== active?.id) {
          return NextResponse.json({ error: "The selected round is no longer active." }, { status: 409 });
        }
        if (action === "start_round" || action === "next_round") {
          const target = action === "start_round"
            ? rounds.find(r => r.id === body.roundId)
            : rounds.find(r => active
              ? r.roundNumber > active.roundNumber && r.endedAt === null
              : r.startedAt === null);
          if (!target) {
            return NextResponse.json({ error: "No round is available to start." }, { status: 400 });
          }
          if (active && active.id !== target.id) {
            await tx.debateRound.update({
              where: { id: active.id },
              data: { endedAt: now, pausedRemainingSeconds: null },
            });
          }
          await tx.debateRound.update({
            where: { id: target.id },
            data: { startedAt: now, endedAt: null, pausedRemainingSeconds: null },
          });
        } else {
          if (!active?.startedAt || (body.roundId && body.roundId !== active.id)) {
            return NextResponse.json({ error: "The selected round is no longer active." }, { status: 409 });
          }
          if (action === "pause" && active.pausedRemainingSeconds === null) {
            const remaining = active.durationSeconds - (now.getTime() - active.startedAt.getTime()) / 1000;
            await tx.debateRound.update({
              where: { id: active.id },
              data: { pausedRemainingSeconds: Math.max(0, Math.min(active.durationSeconds, Math.ceil(remaining))) },
            });
          } else if (action === "resume" && active.pausedRemainingSeconds !== null) {
            const elapsed = active.durationSeconds - active.pausedRemainingSeconds;
            await tx.debateRound.update({
              where: { id: active.id },
              data: { startedAt: new Date(now.getTime() - elapsed * 1000), pausedRemainingSeconds: null },
            });
          } else if (action === "restart" || action === "reset_round_timer") {
            await tx.debateRound.update({
              where: { id: active.id },
              data: { startedAt: now, pausedRemainingSeconds: null },
            });
          }
        }

        return NextResponse.json({ rounds: await getRounds() });
      });
    }

    // Action 3: Promote or demote a participant's role (DEBATER <-> AUDIENCE)
    if (typeof body.participantId === "string" && typeof body.role === "string") {
      const targetId = body.participantId.trim();
      const nextRole = body.role.toUpperCase();

      if (nextRole !== "DEBATER" && nextRole !== "AUDIENCE") {
        return NextResponse.json(
          { error: "Role must be DEBATER or AUDIENCE." },
          { status: 400 }
        );
      }

      const target = debate.participants.find((p) => p.id === targetId);
      if (!target || target.status !== "APPROVED") {
        return NextResponse.json(
          { error: "Approved participant not found in this debate." },
          { status: 404 }
        );
      }

      if (target.role === "MODERATOR") {
        return NextResponse.json(
          { error: "Moderator role cannot be reassigned here." },
          { status: 400 }
        );
      }

      const updatedParticipant = await prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM debates WHERE id = ${debateId}::uuid FOR UPDATE`;
        if (nextRole === "DEBATER") {
          const occupied = await tx.debateParticipant.count({
            where: { debateId, id: { not: targetId }, role: "DEBATER", status: "APPROVED" },
          });
          if (occupied >= debate.maxDebaters) return null;
        }
        return tx.debateParticipant.updateMany({
          where: { id: targetId, debateId, status: "APPROVED", role: { not: "MODERATOR" } },
          data: { role: nextRole },
        });
      });
      if (!updatedParticipant) return NextResponse.json({ error: "All debater slots are filled." }, { status: 409 });
      if (!updatedParticipant.count) {
        return NextResponse.json({ error: "Approved participant not found in this debate." }, { status: 404 });
      }

      const url = process.env.LIVEKIT_URL;
      if (url) {
        const service = new RoomServiceClient(url.replace(/^ws/, "http"), process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET);
        try {
          const present = await service.listParticipants(debateId);
          const peer = present.find(p => p.identity === targetId);
          if (peer) {
            const canPublish = nextRole === "DEBATER";
            await service.updateParticipant(debateId, targetId, {
              permission: { canSubscribe: true, canPublish, canPublishData: canPublish },
              metadata: JSON.stringify({ debateId, participantId: targetId, userId: target.userId, displayName: peer.name, role: nextRole }),
            });
          }
        } catch {
          return NextResponse.json({ error: "Role saved. LiveKit permission update failed. Retry the role update." }, { status: 502 });
        }
      }
      return NextResponse.json({ participant: { id: targetId, role: nextRole } });
    }

    // Action 4: Update debate lifecycle status (and auto-start Round 1 on LIVE)
    const allowedStatuses = new Set(["DRAFT", "SCHEDULED", "LIVE", "ENDED"]);
    const nextStatus =
      typeof body.status === "string" ? body.status.toUpperCase() : "";

    if (!allowedStatuses.has(nextStatus)) {
      return NextResponse.json(
        { error: "Invalid debate status." },
        { status: 400 }
      );
    }

    return await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM debates WHERE id = ${debateId}::uuid FOR UPDATE`;
      const currentRounds = await tx.debateRound.findMany({
        where: { debateId },
        orderBy: { roundNumber: "asc" },
      });
      const now = new Date();

      if (nextStatus === "LIVE") {
        if (currentRounds.length === 0) {
          const seeded = buildDefaultRounds(debate.id, debate.durationMinutes).map(
            (r, idx) => (idx === 0 ? { ...r, startedAt: now } : r)
          );
          await tx.debateRound.createMany({
            data: seeded,
            skipDuplicates: true,
          });
        } else {
          const hasActive = currentRounds.some(
            (r) => r.startedAt !== null && r.endedAt === null
          );
          if (!hasActive) {
            const firstUnstarted = currentRounds.find(
              (r) => r.startedAt === null
            );
            if (firstUnstarted) {
              await tx.debateRound.update({
                where: { id: firstUnstarted.id },
                data: { startedAt: now },
              });
            }
          }
        }
      } else if (nextStatus === "ENDED") {
        await tx.debateRound.updateMany({
          where: {
            debateId: debate.id,
            startedAt: { not: null },
            endedAt: null,
          },
          data: { endedAt: now, pausedRemainingSeconds: null },
        });
      }

      const updated = await tx.debate.update({
        where: { id: debateId },
        data: {
          status: nextStatus as "DRAFT" | "SCHEDULED" | "LIVE" | "ENDED",
        },
        select: { id: true, status: true },
      });

      const rounds = await tx.debateRound.findMany({
        where: { debateId: debate.id },
        orderBy: { roundNumber: "asc" },
      });

      return NextResponse.json({ debate: updated, rounds });
    });
  } catch (error) {
    console.error("PATCH /api/debates/[id]/live error:", error);
    return NextResponse.json(
      { error: "Failed to update debate." },
      { status: 500 }
    );
  }
}
