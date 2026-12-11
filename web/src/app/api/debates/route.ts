import { rateLimitRequest } from "@/lib/rate-limit";
import { NextRequest, NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { requestTopicBrief } from "@/lib/ai-service";
import { arenaName, publicUsername, safeFullName } from "@/lib/arena-identity";
import { syncExpiredDebates } from "@/lib/debate-lifecycle";

function publicHost(host: { id: string; username: string | null; displayName: string | null }) {
  return { id: host.id, username: publicUsername(host.username), displayName: arenaName(host, "Moderator") };
}

export async function GET(request: NextRequest) {
  await connection();
  try {
    const scope = request.nextUrl.searchParams.get("scope");
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    await syncExpiredDebates();

    // Authenticated user's personal activity: Created, Participated, and Voted
    if (scope === "mine") {
      if (!user) {
        return NextResponse.json(
          { error: "Please sign in to view your debates." },
          { status: 401 }
        );
      }

      const [createdDebates, participations, votes] = await Promise.all([
        prisma.debate.findMany({
          where: { hostId: user.id },
          orderBy: { createdAt: "desc" },
          include: {
            host: {
              select: { id: true, displayName: true, username: true },
            },
            topicBrief: {
              select: { id: true, coreSummary: true },
            },
            report: {
              select: { id: true, generatedAt: true },
            },
            _count: {
              select: {
                participants: true,
                votes: true,
                factualClaims: true,
              },
            },
          },
        }),
        prisma.debateParticipant.findMany({
          where: {
            userId: user.id,
            debate: { hostId: { not: user.id } },
          },
          orderBy: { createdAt: "desc" },
          include: {
            debate: {
              include: {
                host: {
                  select: { id: true, displayName: true, username: true },
                },
                topicBrief: {
                  select: { id: true, coreSummary: true },
                },
                report: {
                  select: { id: true, generatedAt: true },
                },
                _count: {
                  select: {
                    participants: true,
                    votes: true,
                    factualClaims: true,
                  },
                },
              },
            },
          },
        }),
        prisma.vote.findMany({
          where: { voterUserId: user.id },
          orderBy: { createdAt: "desc" },
          include: {
            votedFor: {
              include: {
                user: {
                  select: { displayName: true, username: true },
                },
              },
            },
            debate: {
              include: {
                host: {
                  select: { id: true, displayName: true, username: true },
                },
                topicBrief: {
                  select: { id: true, coreSummary: true },
                },
                report: {
                  select: { id: true, generatedAt: true },
                },
                _count: {
                  select: {
                    participants: true,
                    votes: true,
                    factualClaims: true,
                  },
                },
              },
            },
          },
        }),
      ]);

      return NextResponse.json({
        created: createdDebates.map((d) => ({
          ...d,
          host: publicHost(d.host),
          myRole: "MODERATOR" as const,
          myStatus: "APPROVED" as const,
        })),
        participated: participations.map((p) => ({
          ...p.debate,
          host: publicHost(p.debate.host),
          myRole: p.role,
          myStatus: p.status,
          joinedAt: p.joinedAt,
        })),
        voted: votes.map((v) => ({
          ...v.debate,
          host: publicHost(v.debate.host),
          votedAt: v.createdAt,
          votedForName: arenaName(v.votedFor.user, "Debater"),
        })),
      });
    }

    // Default: Public Discovery Feed
    const open = scope === "open";
    const rawDebates = await prisma.debate.findMany({
      where: {
        visibility: "PUBLIC",
        status: open ? { in: ["DRAFT", "SCHEDULED", "LIVE"] } : { not: "CANCELLED" },
      },
      orderBy: open ? [{ updatedAt: "desc" }] : [{ status: "asc" }, { createdAt: "desc" }],
      take: open ? 4 : 50,
      include: {
        host: {
          select: { id: true, displayName: true, username: true },
        },
        topicBrief: {
          select: { id: true, coreSummary: true },
        },
        report: {
          select: { id: true, generatedAt: true },
        },
        participants: user
          ? {
              where: { userId: user.id },
              select: { id: true, role: true, status: true },
              take: 1,
            }
          : false,
        _count: {
          select: {
            participants: { where: { status: "APPROVED", ...(open ? { role: "DEBATER" } : {}) } },
            votes: true,
            factualClaims: true,
          },
        },
      },
    });

    const debates = rawDebates.map((debate) => {
      const membership = Array.isArray(debate.participants)
        ? debate.participants[0] ?? null
        : null;

      return {
        id: debate.id,
        title: debate.title,
        topic: debate.topic,
        description: debate.description,
        category: debate.category,
        durationMinutes: debate.durationMinutes,
        visibility: debate.visibility,
        status: debate.status,
        maxDebaters: debate.maxDebaters,
        startsAt: debate.startsAt,
        scheduledAt: debate.scheduledAt,
        createdAt: debate.createdAt,
        host: publicHost(debate.host),
        topicBrief: debate.topicBrief,
        report: debate.report,
        _count: debate._count,
        myParticipation: user && debate.hostId === user.id
          ? { id: membership?.id ?? null, role: "MODERATOR", status: "APPROVED" }
          : membership,
      };
    });

    return NextResponse.json({ debates });
  } catch (error) {
    console.error("GET /api/debates error:", error);
    return NextResponse.json(
      { error: "Failed to load debates." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    const limited = rateLimitRequest(request, "brief", 10, user?.id);
    if (limited) return limited;


    if (authError || !user) {
      return NextResponse.json(
        { error: "You must be signed in to create a debate." },
        { status: 401 }
      );
    }

    const body = await request.json();

    const title = typeof body.title === "string" ? body.title.trim() : "";
    const description =
      typeof body.description === "string" ? body.description.trim() : "";
    const category =
      typeof body.category === "string" ? body.category.trim() : "General";
    const format = typeof body.format === "string" ? body.format : "1 vs 1";
    const visibility =
      body.visibility === "Private" || body.visibility === "PRIVATE"
        ? "PRIVATE"
        : "PUBLIC";
    const durationMinutes =
      typeof body.durationMinutes === "number" &&
      body.durationMinutes >= 5 &&
      body.durationMinutes <= 180
        ? Math.round(body.durationMinutes)
        : 30;
    const scheduledAt = typeof body.scheduledAt === "string" && body.scheduledAt
      ? new Date(body.scheduledAt)
      : null;
    if ((scheduledAt && Number.isNaN(scheduledAt.getTime())) ||
        (body.scheduledAt != null && typeof body.scheduledAt !== "string")) {
      return NextResponse.json({ error: "Provide a valid scheduled start time." }, { status: 400 });
    }

    if (!title || title.length > 150) {
      return NextResponse.json(
        { error: "Please provide a debate topic (1-150 characters)." },
        { status: 400 }
      );
    }

    if (description.length > 1000) {
      return NextResponse.json(
        { error: "Description cannot exceed 1000 characters." },
        { status: 400 }
      );
    }

    // Ensure a matching row exists in `profiles` for foreign-key safety
    const fallbackDisplayName =
      safeFullName(user.user_metadata?.display_name) ??
      safeFullName(user.user_metadata?.full_name) ??
      "Debater";

    await prisma.user.upsert({
      where: { id: user.id },
      update: {},
      create: {
        id: user.id,
        displayName: fallbackDisplayName,
      },
    });

    const maxDebaters = format === "Team vs Team" ? 4 : 2;

    const debate = await prisma.debate.create({
      data: {
        title,
        topic: title,
        description: description || null,
        category: category || null,
        durationMinutes,
        visibility,
        status: scheduledAt ? "SCHEDULED" : "DRAFT",
        scheduledAt,
        hostId: user.id,
        maxDebaters,
        participants: {
          create: {
            userId: user.id,
            role: "MODERATOR",
            status: "APPROVED",
            joinedAt: new Date(),
          },
        },
      },
    });

    // Generate & store the AI Topic Brief via FastAPI
    let topicBrief = null;
    let briefWarning: string | null = null;

    try {
      topicBrief = await requestTopicBrief({
        debate_id: debate.id,
        title: debate.title,
        topic: debate.topic,
        description: debate.description,
        category: debate.category,
      });
    } catch (aiErr) {
      console.error("Topic brief generation failed:", aiErr);
      briefWarning =
        aiErr instanceof Error
          ? aiErr.message
          : "AI topic brief could not be generated right now.";
    }

    return NextResponse.json(
      {
        debate,
        topicBrief,
        briefWarning,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/debates error:", error);
    return NextResponse.json(
      { error: "Could not create the debate." },
      { status: 500 }
    );
  }
}
