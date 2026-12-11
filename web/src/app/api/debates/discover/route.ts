import { NextResponse, connection } from "next/server";
import { arenaName, publicUsername } from "@/lib/arena-identity";
import { syncExpiredDebates } from "@/lib/debate-lifecycle";
import { prisma } from "@/lib/prisma";
import { createClient } from "@/lib/supabase/server";

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && !!item.trim()) : [];
}

export async function GET() {
  await connection();
  try {
    await syncExpiredDebates();
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const rows = await prisma.debate.findMany({
      where: { visibility: "PUBLIC", status: { not: "CANCELLED" } },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: 50,
      select: {
        id: true,
        title: true,
        description: true,
        category: true,
        status: true,
        scheduledAt: true,
        maxDebaters: true,
        host: { select: { id: true, displayName: true, username: true } },
        topicBrief: { select: { coreSummary: true, briefData: true } },
        report: { select: { id: true } },
        participants: user
          ? { where: { userId: user.id }, select: { role: true, status: true }, take: 1 }
          : false,
      },
    });
    const counts = rows.length > 0 ? await prisma.debateParticipant.groupBy({
      by: ["debateId", "role"],
      where: {
        debateId: { in: rows.map(row => row.id) },
        status: "APPROVED",
        role: { in: ["DEBATER", "AUDIENCE"] },
      },
      _count: { _all: true },
    }) : [];
    const countsByRole = new Map(counts.map(group => [`${group.debateId}:${group.role}`, group._count._all]));

    const debates = rows.map(({ host, topicBrief, report, participants, ...debate }) => {
      const membership = participants?.[0];
      const isHost = user?.id === host.id;
      const briefData = topicBrief?.briefData;
      const brief = briefData && typeof briefData === "object" && !Array.isArray(briefData) ? briefData : null;

      return {
        ...debate,
        host: { displayName: arenaName(host, "Moderator"), username: publicUsername(host.username) },
        topicBrief: topicBrief ? {
          coreSummary: topicBrief.coreSummary,
          coreConcepts: strings(brief?.core_concepts),
          keyPremises: strings(brief?.key_premises),
        } : null,
        approvedDebaterCount: countsByRole.get(`${debate.id}:DEBATER`) ?? 0,
        audienceCount: countsByRole.get(`${debate.id}:AUDIENCE`) ?? 0,
        hasReport: Boolean(report),
        myRole: isHost ? "MODERATOR" : membership?.role ?? null,
        myStatus: isHost ? "APPROVED" : membership?.status ?? null,
      };
    });

    return NextResponse.json({ debates });
  } catch (error) {
    console.error("GET /api/debates/discover error:", error);
    return NextResponse.json({ error: "Failed to load public debates." }, { status: 500 });
  }
}
