import { rateLimitRequest } from "@/lib/rate-limit";
import { NextRequest, NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { arenaName, publicUsername } from "@/lib/arena-identity";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function invitationConflict(status: string) {
  const error = status === "APPROVED"
    ? "User is already an active participant in this debate."
    : "An invitation is already pending for this user.";
  return NextResponse.json({ error }, { status: 409 });
}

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
          OR: [
            { status: { in: ["APPROVED", "REJECTED"] } },
            { debate: { status: { in: ["DRAFT", "SCHEDULED", "LIVE"] } } },
          ],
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
          status: { in: ["DRAFT", "SCHEDULED", "LIVE"] },
          OR: [
            { hostId: user.id },
            { participants: { some: { userId: user.id, role: "MODERATOR", status: "APPROVED" } } },
          ],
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
        from: arenaName(item.debate.host, "Moderator"),
        fromUsername: publicUsername(item.debate.host.username),
        category: item.debate.category ?? "General",
        format: item.debate.maxDebaters === 2
          ? "1 vs 1"
          : `${item.debate.maxDebaters / 2} vs ${item.debate.maxDebaters / 2}`,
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
    const limited = rateLimitRequest(request, "invitations", 30, user?.id);
    if (limited) return limited;


    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    const debateId = typeof body?.debateId === "string" ? body.debateId.trim() : "";
    const targetUserId = typeof body?.targetUserId === "string" ? body.targetUserId.trim() : "";
    const targetUsername = typeof body?.targetUsername === "string"
      ? body.targetUsername.trim().replace(/^@+/, "")
      : "";
    const role = typeof body?.role === "string" ? body.role.trim().toUpperCase() : "";

    if (!UUID_REGEX.test(debateId) ||
        (body?.targetUserId !== undefined && !UUID_REGEX.test(targetUserId)) ||
        (!targetUserId && !targetUsername) ||
        (role !== "DEBATER" && role !== "AUDIENCE")) {
      return NextResponse.json({ error: "Provide a valid debate ID, invitee, and DEBATER or AUDIENCE role." }, { status: 400 });
    }

    return await prisma.$transaction(async tx => {
      // The debate row also serializes seat assignments in the live room.
      await tx.$queryRaw`SELECT id FROM debates WHERE id = ${debateId}::uuid FOR UPDATE`;
      const debate = await tx.debate.findUnique({
        where: { id: debateId },
        select: {
          hostId: true,
          status: true,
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
        return NextResponse.json({ error: "Only the debate moderator can send invitations." }, { status: 403 });
      }
      if (debate.status === "ENDED" || debate.status === "CANCELLED") {
        return NextResponse.json({ error: "This debate is closed to invitations." }, { status: 400 });
      }

      const inviteeFields = { id: true, displayName: true, username: true } as const;
      const invitee = await tx.user.findFirst({
        where: targetUserId ? { id: targetUserId } : { username: { equals: targetUsername, mode: "insensitive" } },
        select: inviteeFields,
      });
      if (!invitee) {
        return NextResponse.json({ error: "Invitee not found. Check the selected peer or @username." }, { status: 404 });
      }
      if (invitee.id === user.id) {
        return NextResponse.json({ error: "You cannot invite yourself." }, { status: 400 });
      }

      const seat = { debateId, userId: invitee.id };
      const where = { debateId_userId: seat };
      const existing = await tx.debateParticipant.findUnique({ where });
      if (existing && existing.status !== "REJECTED") {
        return invitationConflict(existing.status);
      }

      const data = { role, status: "INVITED" as const, joinedAt: null };
      const write = existing
        ? await tx.debateParticipant.updateMany({ where: { id: existing.id, status: "REJECTED" }, data })
        : await tx.debateParticipant.createMany({ data: { ...seat, ...data }, skipDuplicates: true });
      const invitation = await tx.debateParticipant.findUniqueOrThrow({ where });
      if (write.count === 0) {
        return invitationConflict(invitation.status);
      }
      return NextResponse.json(
        { invitation, inviteeName: arenaName(invitee, "Participant") },
        { status: 201 },
      );
    });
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
    const limited = rateLimitRequest(request, "invitations", 30, user?.id);
    if (limited) return limited;


    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    const invitationId = typeof body?.invitationId === "string" ? body.invitationId.trim() : "";
    const action = body?.action ?? (body?.status === "accepted" ? "ACCEPT" : body?.status === "declined" ? "DECLINE" : null);
    if (!UUID_REGEX.test(invitationId) || (action !== "ACCEPT" && action !== "DECLINE")) {
      return NextResponse.json({ error: "Provide a valid invitation ID and ACCEPT or DECLINE action." }, { status: 400 });
    }

    return await prisma.$transaction(async tx => {
      const ownership = await tx.debateParticipant.findFirst({
        where: { id: invitationId, userId: user.id },
        select: { debateId: true },
      });
      if (!ownership) {
        return NextResponse.json({ error: "Invitation not found." }, { status: 404 });
      }

      const { debateId } = ownership;
      await tx.$queryRaw`SELECT id FROM debates WHERE id = ${debateId}::uuid FOR UPDATE`;
      const invitation = await tx.debateParticipant.findFirst({
        where: { id: invitationId, userId: user.id },
        select: {
          role: true,
          status: true,
          debate: { select: { status: true, maxDebaters: true } },
        },
      });
      if (!invitation) {
        return NextResponse.json({ error: "Invitation not found." }, { status: 404 });
      }
      if (invitation.status !== "INVITED" && invitation.status !== "PENDING") {
        return NextResponse.json({ error: "This invitation is no longer pending." }, { status: 409 });
      }
      if (invitation.debate.status !== "DRAFT" && invitation.debate.status !== "LIVE") {
        return NextResponse.json({ error: "You can only respond to invitations for draft or live debates." }, { status: 400 });
      }

      const accepted = action === "ACCEPT";
      let assignedRole = invitation.role;
      if (accepted && assignedRole === "DEBATER") {
        const approvedDebaters = await tx.debateParticipant.count({
          where: { debateId, role: "DEBATER", status: "APPROVED" },
        });
        if (approvedDebaters >= invitation.debate.maxDebaters) {
          assignedRole = "AUDIENCE";
        }
      }

      const status = accepted ? "APPROVED" : "REJECTED";
      const updated = await tx.debateParticipant.updateMany({
        where: { id: invitationId, userId: user.id, status: invitation.status, role: invitation.role },
        data: { status, role: assignedRole, joinedAt: accepted ? new Date() : null },
      });
      if (!updated.count) {
        return NextResponse.json({ error: "This invitation changed. Refresh and try again." }, { status: 409 });
      }
      return NextResponse.json({
        id: invitationId,
        status,
        assignedRole,
        roleDowngraded: assignedRole !== invitation.role,
      });
    });
  } catch (error) {
    console.error("PATCH /api/invitations error:", error);
    return NextResponse.json(
      { error: "Failed to update invitation." },
      { status: 500 }
    );
  }
}
