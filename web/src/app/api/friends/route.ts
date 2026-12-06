import { NextRequest, NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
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

    const query = request.nextUrl.searchParams.get("q")?.trim() ?? "";
    const acceptedOnly = request.nextUrl.searchParams.get("accepted") === "true";

    // Arena Peers are users with an approved shared debate.
    const myParticipations = await prisma.debateParticipant.findMany({
      where: { userId: user.id, status: "APPROVED" },
      select: { debateId: true },
    });
    const myDebateIds = myParticipations.map((p) => p.debateId);

    const [users, hostedDebates] = await Promise.all([
      prisma.user.findMany({
        where: {
          id: { not: user.id },
          ...(acceptedOnly && {
            debateParticipations: {
              some: { status: "APPROVED", debateId: { in: myDebateIds } },
            },
          }),
          ...(query
            ? {
                OR: [
                  { displayName: { contains: query, mode: "insensitive" } },
                  {
                    username: {
                      contains: query.replace(/^@+/, ""),
                      mode: "insensitive",
                    },
                  },
                ],
              }
            : {}),
        },
        orderBy: { updatedAt: "desc" },
        take: 40,
        include: {
          debateParticipations: {
            where: { status: "APPROVED" },
            select: {
              debateId: true,
              debate: {
                select: { status: true },
              },
            },
          },
        },
      }),
      prisma.debate.findMany({
        where: {
          hostId: user.id,
          status: { in: ["DRAFT", "SCHEDULED", "LIVE"] },
        },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          title: true,
          status: true,
        },
      }),
    ]);

    const myDebateSet = new Set(myDebateIds);
    const fifteenMinutesAgo = Date.now() - 15 * 60 * 1000;

    const peers = users.map((u) => {
      const sharedDebatesCount = u.debateParticipations.filter((p) =>
        myDebateSet.has(p.debateId)
      ).length;

      const inLiveDebate = u.debateParticipations.some(
        (p) => p.debate.status === "LIVE"
      );

      const recentlyActive =
        inLiveDebate || u.updatedAt.getTime() >= fifteenMinutesAgo;

      return {
        id: u.id,
        name: u.displayName ?? u.username ?? "Debate User",
        username: u.username ? `@${u.username}` : "No @username",
        rawUsername: u.username ?? null,
        status: recentlyActive ? ("online" as const) : ("offline" as const),
        inLiveDebate,
        debates: u.debateParticipations.length,
        sharedDebates: sharedDebatesCount,
        accepted: sharedDebatesCount > 0,
      };
    });

    // Sort co-debaters first, then active users, then total debates
    peers.sort((a, b) => {
      if (b.sharedDebates !== a.sharedDebates) {
        return b.sharedDebates - a.sharedDebates;
      }
      if (a.status !== b.status) {
        return a.status === "online" ? -1 : 1;
      }
      return b.debates - a.debates;
    });

    return NextResponse.json({ peers, hostedDebates });
  } catch (error) {
    console.error("GET /api/friends error:", error);
    return NextResponse.json(
      { error: "Failed to load arena peers." },
      { status: 500 }
    );
  }
}
