import { NextRequest, NextResponse, connection } from "next/server";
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

    const [records, hostedDebates] = await Promise.all([
      prisma.debateParticipant.findMany({
        where: {
          userId: user.id,
          debate: {
            hostId: { not: user.id },
            status: { not: "CANCELLED" },
          },
        },
        orderBy: { createdAt: "desc" },
        include: {
          debate: {
            include: {
              host: {
                select: { id: true, displayName: true, username: true },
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
          category: true,
          status: true,
        },
      }),
    ]);

    const invitations = records.map((item) => {
      const uiStatus =
        item.status === "APPROVED"
          ? "accepted"
          : item.status === "REJECTED"
          ? "declined"
          : "pending";

      return {
        id: item.id,
        debateId: item.debate.id,
        debateTitle: item.debate.title,
        debateStatus: item.debate.status,
        from:
          item.debate.host.displayName ??
          item.debate.host.username ??
          "Moderator",
        fromUsername: item.debate.host.username ?? null,
        category: item.debate.category ?? "General",
        format: item.debate.maxDebaters >= 4 ? "Team vs Team" : "1 vs 1",
        role: item.role,
        date: (item.debate.startsAt ?? item.createdAt).toISOString(),
        status: uiStatus as "pending" | "accepted" | "declined",
      };
    });

    return NextResponse.json({ invitations, hostedDebates });
  } catch (error) {
    console.error("GET /api/invitations error:", error);
    return NextResponse.json(
      { error: "Failed to load invitations." },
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

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const debateId = typeof body.debateId === "string" ? body.debateId.trim() : "";
    const targetUserId =
      typeof body.targetUserId === "string" ? body.targetUserId.trim() : "";
    const targetUsername =
      typeof body.targetUsername === "string"
        ? body.targetUsername.trim().replace(/^@+/, "")
        : "";
    const role = body.role === "AUDIENCE" ? "AUDIENCE" : "DEBATER";

    if (!debateId || (!targetUserId && !targetUsername)) {
      return NextResponse.json(
        { error: "Select a debate and enter a @username to invite." },
        { status: 400 }
      );
    }

    const debate = await prisma.debate.findUnique({
      where: { id: debateId },
      select: { id: true, hostId: true, title: true },
    });

    if (!debate) {
      return NextResponse.json({ error: "Debate not found." }, { status: 404 });
    }

    if (debate.hostId !== user.id) {
      return NextResponse.json(
        { error: "Only the debate moderator can send invitations." },
        { status: 403 }
      );
    }

    const invitee = targetUserId
      ? await prisma.user.findUnique({
          where: { id: targetUserId },
          select: { id: true, displayName: true, username: true },
        })
      : await prisma.user.findFirst({
          where: {
            username: { equals: targetUsername, mode: "insensitive" },
          },
          select: { id: true, displayName: true, username: true },
        });

    if (!invitee) {
      return NextResponse.json(
        {
          error:
            "No user found with that username. Ask them to set a @username on their Profile page first.",
        },
        { status: 404 }
      );
    }

    if (invitee.id === user.id) {
      return NextResponse.json(
        { error: "You are already the moderator of this debate." },
        { status: 400 }
      );
    }

    const existing = await prisma.debateParticipant.findUnique({
      where: {
        debateId_userId: {
          debateId: debate.id,
          userId: invitee.id,
        },
      },
    });

    if (existing && existing.status === "APPROVED") {
      return NextResponse.json(
        { error: "This user has already joined the debate." },
        { status: 409 }
      );
    }

    const invitation = await prisma.debateParticipant.upsert({
      where: {
        debateId_userId: {
          debateId: debate.id,
          userId: invitee.id,
        },
      },
      update: {
        role,
        status: "INVITED",
      },
      create: {
        debateId: debate.id,
        userId: invitee.id,
        role,
        status: "INVITED",
      },
    });

    return NextResponse.json(
      {
        invitation,
        inviteeName: invitee.displayName ?? invitee.username ?? "Debater",
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/invitations error:", error);
    return NextResponse.json(
      { error: "Failed to send invitation." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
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

    const body = await request.json();
    const invitationId =
      typeof body.invitationId === "string" ? body.invitationId : "";
    const status =
      body.status === "accepted"
        ? "APPROVED"
        : body.status === "declined"
        ? "REJECTED"
        : null;

    if (!invitationId || !status) {
      return NextResponse.json(
        { error: "Invalid invitation update request." },
        { status: 400 }
      );
    }

    const existing = await prisma.debateParticipant.findUnique({
      where: { id: invitationId },
      select: { id: true, userId: true },
    });

    if (!existing || existing.userId !== user.id) {
      return NextResponse.json(
        { error: "Invitation not found." },
        { status: 404 }
      );
    }

    const updated = await prisma.debateParticipant.update({
      where: { id: invitationId },
      data: {
        status,
        joinedAt: status === "APPROVED" ? new Date() : null,
      },
    });

    return NextResponse.json({
      id: updated.id,
      status: status === "APPROVED" ? "accepted" : "declined",
    });
  } catch (error) {
    console.error("PATCH /api/invitations error:", error);
    return NextResponse.json(
      { error: "Failed to update invitation." },
      { status: 500 }
    );
  }
}