import { NextRequest, NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { formatSafeMemberName, publicUsername } from "@/lib/arena-identity";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    const friendsOnly = request.nextUrl.searchParams.get("friendsOnly") === "true";
    const acceptedOnly = friendsOnly || request.nextUrl.searchParams.get("accepted") === "true";
    const debateId = request.nextUrl.searchParams.get("debateId")?.trim().toLowerCase();
    if (debateId !== undefined) {
      if (!UUID_REGEX.test(debateId)) {
        return NextResponse.json({ error: "Invalid debate ID." }, { status: 400 });
      }
      const debate = await prisma.debate.findUnique({
        where: { id: debateId },
        select: {
          hostId: true,
          participants: {
            where: { userId: user.id, role: "MODERATOR", status: "APPROVED" },
            select: { id: true },
          },
        },
      });
      if (!debate) {
        return NextResponse.json({ error: "Debate not found." }, { status: 404 });
      }
      if (debate.hostId !== user.id && debate.participants.length === 0) {
        return NextResponse.json({ error: "Only a moderator can view peer invite statuses." }, { status: 403 });
      }
    }

    // Arena Peers are users with an approved shared debate.
    const myParticipations = await prisma.debateParticipant.findMany({
      where: { userId: user.id, status: "APPROVED" },
      select: { debateId: true },
    });
    const myDebateIds = myParticipations.map((p) => p.debateId);
    const sharedParticipation = { status: "APPROVED" as const, debateId: { in: myDebateIds } };

    const [users, hostedDebates] = await Promise.all([
      prisma.user.findMany({
        where: {
          id: { not: user.id },
          ...(acceptedOnly
            ? { debateParticipations: { some: sharedParticipation } }
            : { OR: [{ username: { not: "" } }, { debateParticipations: { some: sharedParticipation } }] }),
        },
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        select: {
          id: true,
          username: true,
          displayName: true,
          updatedAt: true,
          _count: { select: { debateParticipations: { where: { status: "APPROVED" } } } },
          debateParticipations: {
            where: {
              OR: [
                sharedParticipation,
                { status: "APPROVED", debate: { status: "LIVE" } },
                ...(debateId ? [{ debateId }] : []),
              ],
            },
            select: {
              debateId: true,
              role: true,
              status: true,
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
    const showTestAccounts = /(?:^|[^a-z0-9])(?:demo|qa)(?=$|[^a-z0-9])|_(?:demo|qa)/i.test(query);

    const candidates = users.flatMap((u) => {
      const approvedParticipations = u.debateParticipations.filter(p => p.status === "APPROVED");
      const debateParticipant = u.debateParticipations.find(p => p.debateId === debateId);
      const sharedDebatesCount = approvedParticipations.filter((p) =>
        myDebateSet.has(p.debateId)
      ).length;

      const inLiveDebate = approvedParticipations.some(
        (p) => p.debate.status === "LIVE"
      );

      const recentlyActive =
        inLiveDebate || u.updatedAt.getTime() >= fifteenMinutesAgo;
      const handle = publicUsername(u.username?.trim());
      if ((!handle && sharedDebatesCount === 0) || (handle && !showTestAccounts && /_(?:demo|qa)/i.test(handle))) {
        return [];
      }

      return [{
        id: u.id,
        ...formatSafeMemberName(u.displayName, handle),
        username: handle ? `@${handle}` : "",
        rawUsername: handle,
        status: recentlyActive ? ("online" as const) : ("offline" as const),
        inLiveDebate,
        debates: u._count.debateParticipations,
        sharedDebates: sharedDebatesCount,
        accepted: sharedDebatesCount > 0,
        ...(debateId && {
          debateParticipantStatus: debateParticipant?.status ?? null,
          debateRole: debateParticipant?.role ?? null,
        }),
      }];
    });

    const byIdentity = new Map<string, (typeof candidates)[number]>();
    const userIds = new Set<string>();
    candidates.sort((a, b) => b.sharedDebates - a.sharedDebates || b.debates - a.debates);
    for (const peer of candidates) {
      const identity = peer.rawUsername ? `handle:${peer.rawUsername.toLowerCase()}` : `id:${peer.id}`;
      if (byIdentity.has(identity) || userIds.has(peer.id)) continue;
      byIdentity.set(identity, peer);
      userIds.add(peer.id);
    }

    const search = query.toLowerCase();
    const handleSearch = search.replace(/^@+/, "");
    const peers = [...byIdentity.values()].filter(peer =>
      !search || peer.name.toLowerCase().includes(search) ||
      peer.rawUsername?.toLowerCase().includes(handleSearch)
    );

    // Sort co-debaters first, then active users, then total debates
    peers.sort((a, b) => {
      if (friendsOnly && a.status !== b.status) {
        return a.status === "online" ? -1 : 1;
      }
      if (b.sharedDebates !== a.sharedDebates) {
        return b.sharedDebates - a.sharedDebates;
      }
      if (a.status !== b.status) {
        return a.status === "online" ? -1 : 1;
      }
      return b.debates - a.debates;
    });

    return NextResponse.json({
      peers: debateId || query || acceptedOnly ? peers : peers.slice(0, 40),
      hostedDebates,
    });
  } catch (error) {
    console.error("GET /api/friends error:", error);
    return NextResponse.json(
      { error: "Failed to load arena peers." },
      { status: 500 }
    );
  }
}
