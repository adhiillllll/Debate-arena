import { NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  await connection();
  try {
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

    const userDebateFilter = {
      OR: [
        { hostId: user.id },
        { participants: { some: { userId: user.id } } },
      ],
    };

    const [
      profile,
      hostedCount,
      participatedCount,
      claimsCheckedCount,
      reportsCount,
      pendingInvitesCount,
      rawActiveDebates,
      rawRecentReports,
      rawPublicDebates,
    ] = await Promise.all([
      prisma.user.findUnique({
        where: { id: user.id },
        select: {
          id: true,
          displayName: true,
          username: true,
          avatarUrl: true,
        },
      }),
      prisma.debate.count({
        where: { hostId: user.id },
      }),
      prisma.debateParticipant.count({
        where: {
          userId: user.id,
          status: "APPROVED",
          debate: { hostId: { not: user.id } },
        },
      }),
      prisma.factualClaim.count({
        where: { debate: userDebateFilter },
      }),
      prisma.debateReport.count({
        where: { debate: userDebateFilter },
      }),
      prisma.debateParticipant.count({
        where: {
          userId: user.id,
          status: "INVITED",
        },
      }),
      prisma.debate.findMany({
        where: {
          ...userDebateFilter,
          status: { in: ["LIVE", "SCHEDULED", "DRAFT"] },
        },
        orderBy: [{ updatedAt: "desc" }],
        take: 6,
        include: {
          host: {
            select: { id: true, displayName: true, username: true },
          },
          topicBrief: {
            select: { id: true, coreSummary: true },
          },
          participants: {
            where: { userId: user.id },
            select: { role: true, status: true },
            take: 1,
          },
          _count: {
            select: {
              participants: true,
              factualClaims: true,
            },
          },
        },
      }),
      prisma.debateReport.findMany({
        where: {
          OR: [
            { debate: userDebateFilter },
            { debate: { visibility: "PUBLIC" } },
          ],
        },
        orderBy: { generatedAt: "desc" },
        take: 3,
        include: {
          debate: {
            select: {
              id: true,
              title: true,
              category: true,
              status: true,
              hostId: true,
              _count: {
                select: {
                  factualClaims: true,
                  votes: true,
                },
              },
            },
          },
        },
      }),
      prisma.debate.findMany({
        where: {
          visibility: "PUBLIC",
          status: { not: "CANCELLED" },
        },
        orderBy: [{ createdAt: "desc" }],
        take: 12,
        include: {
          host: {
            select: { id: true, displayName: true, username: true },
          },
          topicBrief: {
            select: { id: true, coreSummary: true },
          },
          participants: {
            where: { userId: user.id },
            select: { role: true, status: true },
            take: 1,
          },
          _count: {
            select: {
              participants: true,
              factualClaims: true,
            },
          },
        },
      }),
    ]);

    // Prioritize LIVE rooms at the top of active rooms and public feed
    const statusWeight: Record<string, number> = {
      LIVE: 0,
      SCHEDULED: 1,
      DRAFT: 2,
      ENDED: 3,
      CANCELLED: 4,
    };

    const activeUserDebates = [...rawActiveDebates]
      .sort(
        (a, b) => (statusWeight[a.status] ?? 9) - (statusWeight[b.status] ?? 9)
      )
      .slice(0, 4)
      .map((d) => ({
        id: d.id,
        title: d.title,
        category: d.category,
        status: d.status,
        visibility: d.visibility,
        durationMinutes: d.durationMinutes,
        coreSummary: d.topicBrief?.coreSummary ?? d.description ?? null,
        myRole:
          d.hostId === user.id
            ? "MODERATOR"
            : d.participants[0]?.role ?? "AUDIENCE",
        participantCount: d._count.participants,
        claimsCount: d._count.factualClaims,
      }));

    const publicDebates = [...rawPublicDebates]
      .sort(
        (a, b) => (statusWeight[a.status] ?? 9) - (statusWeight[b.status] ?? 9)
      )
      .slice(0, 3)
      .map((d) => ({
        id: d.id,
        title: d.title,
        category: d.category,
        status: d.status,
        durationMinutes: d.durationMinutes,
        hostName: d.host.displayName ?? d.host.username ?? "Moderator",
        coreSummary: d.topicBrief?.coreSummary ?? d.description ?? null,
        myRole: d.participants[0]?.role ?? null,
        participantCount: d._count.participants,
        claimsCount: d._count.factualClaims,
      }));

    const recentReports = rawRecentReports.map((r) => ({
      id: r.id,
      debateId: r.debate.id,
      title: r.debate.title,
      category: r.debate.category,
      summary: r.summary,
      generatedAt: r.generatedAt,
      claimsCount: r.debate._count.factualClaims,
      votesCount: r.debate._count.votes,
    }));

    const displayName =
      profile?.displayName ??
      profile?.username ??
      (user.user_metadata?.display_name as string | undefined) ??
      user.email?.split("@")[0] ??
      "Debater";

    return NextResponse.json({
      user: {
        id: user.id,
        displayName,
        username: profile?.username ?? null,
      },
      metrics: {
        hostedCount,
        participatedCount,
        claimsCheckedCount,
        reportsCount,
        pendingInvitesCount,
      },
      activeUserDebates,
      publicDebates,
      recentReports,
    });
  } catch (error) {
    console.error("GET /api/dashboard error:", error);
    return NextResponse.json(
      { error: "Failed to load dashboard overview." },
      { status: 500 }
    );
  }
}