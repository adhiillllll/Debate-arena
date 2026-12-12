import { rateLimitRequest } from "@/lib/rate-limit";
import { NextRequest, NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { arenaName, formatSafeMemberName, publicUsername, safeFullName } from "@/lib/arena-identity";
import { syncLiveParticipant } from "@/lib/live-participant";
import { EXPIRED_DEBATE_MESSAGE, isOpenDebate, syncExpiredDebates } from "@/lib/debate-lifecycle";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OPEN_STATUSES = ["DRAFT", "SCHEDULED", "LIVE"] as const;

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

    await syncExpiredDebates();
    const [records, hostedDebates, pendingRequests] = await Promise.all([
      prisma.debateParticipant.findMany({
        where: {
          userId: user.id,
          status: { in: ["INVITED", "APPROVED", "REJECTED"] },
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
      prisma.debateParticipant.findMany({
        where: {
          userId: { not: user.id },
          role: "DEBATER",
          status: "PENDING",
          debate: { hostId: user.id, visibility: "PUBLIC", status: { in: [...OPEN_STATUSES] } },
        },
        orderBy: { createdAt: "asc" },
        include: {
          user: { select: { displayName: true, username: true } },
          debate: { select: { title: true } },
        },
      }),
    ]);

    const incomingInvites = records.map((item) => {
      const host = item.debate.host;
      const hostHandle = publicUsername(host.username?.trim());
      const hostName = formatSafeMemberName(host.displayName).name;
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
        invitedBy: hostHandle ? `@${hostHandle}` : hostName,
        from: hostHandle ?? hostName,
        fromUsername: hostHandle,
        category: item.debate.category ?? "General",
        format: item.debate.maxDebaters === 2
          ? "1 vs 1"
          : `${item.debate.maxDebaters / 2} vs ${item.debate.maxDebaters / 2}`,
        role: item.role,
        date: (item.debate.scheduledAt ?? item.debate.startsAt ?? item.createdAt).toISOString(),
        status: uiStatus as "pending" | "accepted" | "declined",
      };
    });

    const joinRequests = pendingRequests.map((item) => ({
      id: item.id,
      debateId: item.debateId,
      debateTitle: item.debate.title,
      displayName: arenaName(item.user, "Participant"),
    }));

    return NextResponse.json({ incomingInvites, joinRequests, hostedDebates });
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
    if (body?.action === "request_join" || body?.action === "join_audience") {
      if (!UUID_REGEX.test(debateId)) {
        return NextResponse.json({ error: "Provide a valid debate ID." }, { status: 400 });
      }
      const requesting = body.action === "request_join";
      return await prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM debates WHERE id = ${debateId}::uuid FOR UPDATE`;
        await syncExpiredDebates(debateId, tx);
        const debate = await tx.debate.findUnique({
          where: { id: debateId },
          select: { hostId: true, visibility: true, status: true },
        });
        if (!debate || debate.visibility !== "PUBLIC") {
          return NextResponse.json({ error: "Public debate not found." }, { status: 404 });
        }
        if (debate.status === "EXPIRED") {
          return NextResponse.json({ error: EXPIRED_DEBATE_MESSAGE }, { status: 410 });
        }
        if (!isOpenDebate(debate.status)) {
          return NextResponse.json({ error: "This debate is closed." }, { status: 409 });
        }
        if (debate.hostId === user.id) {
          return NextResponse.json({ error: "You already moderate this debate." }, { status: 409 });
        }

        const seat = { debateId, userId: user.id };
        const where = { debateId_userId: seat };
        const existing = await tx.debateParticipant.findUnique({ where });
        if (
          existing?.status === "APPROVED" ||
          (requesting && (existing?.status === "INVITED" || existing?.status === "PENDING"))
        ) {
          return NextResponse.json({ participant: existing });
        }

        if (!existing) {
          const displayName =
            safeFullName(user.user_metadata?.display_name) ??
            safeFullName(user.user_metadata?.full_name) ??
            "Participant";
          await tx.user.upsert({
            where: { id: user.id },
            create: { id: user.id, displayName },
            update: {},
          });
        }

        const data = requesting
          ? { role: "DEBATER", status: "PENDING", joinedAt: null } as const
          : { role: "AUDIENCE", status: "APPROVED", joinedAt: new Date() } as const;
        const participant = await tx.debateParticipant.upsert({
          where,
          create: { ...seat, ...data },
          update: data,
        });
        return NextResponse.json({ participant }, { status: existing ? 200 : 201 });
      });
    }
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
      await syncExpiredDebates(debateId, tx);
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
      if (debate.status === "EXPIRED") {
        return NextResponse.json({ error: EXPIRED_DEBATE_MESSAGE }, { status: 410 });
      }
      if (!isOpenDebate(debate.status)) {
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
    const id = body?.invitationId ?? body?.participantId;
    const invitationId = typeof id === "string" ? id.trim() : "";
    if (body?.decision !== undefined) {
      const decision = body.decision;
      if (!UUID_REGEX.test(invitationId) || !["ACCEPT_DEBATER", "MOVE_TO_AUDIENCE", "DECLINE"].includes(decision)) {
        return NextResponse.json({ error: "Provide a valid join request ID and decision." }, { status: 400 });
      }

      const result = await prisma.$transaction(async tx => {
        const hostRequest = {
          id: invitationId,
          userId: { not: user.id },
          role: "DEBATER" as const,
          debate: { hostId: user.id, visibility: "PUBLIC" as const, status: { in: [...OPEN_STATUSES] } },
        };
        const seat = await tx.debateParticipant.findFirst({
          where: hostRequest,
          select: { debateId: true },
        });
        if (!seat) {
          return { response: NextResponse.json({ error: "Public debate join request not found." }, { status: 404 }) };
        }

        const { debateId } = seat;
        const [debate] = await tx.$queryRaw<{ id: string; maxDebaters: number }[]>`
          SELECT id, "maxDebaters" FROM debates WHERE id = ${debateId}::uuid FOR UPDATE
        `;
        await syncExpiredDebates(debateId, tx);
        const pending = debate && await tx.debateParticipant.findFirst({
          where: { ...hostRequest, status: "PENDING" },
          select: { id: true },
        });
        if (!pending) {
          return { response: NextResponse.json({ error: "This join request is no longer pending." }, { status: 409 }) };
        }
        if (decision === "ACCEPT_DEBATER") {
          const count = await tx.debateParticipant.count({
            where: { debateId, role: "DEBATER", status: "APPROVED" },
          });
          if (count >= debate.maxDebaters) {
            return { response: NextResponse.json({
              error: `Debater seats are full (${count}/${debate.maxDebaters}). Move this user to Audience instead.`,
            }, { status: 409 }) };
          }
        }

        const role = decision === "MOVE_TO_AUDIENCE" ? "AUDIENCE" : "DEBATER";
        const participant = await tx.debateParticipant.update({
          where: { id: pending.id },
          data: decision === "DECLINE"
            ? { status: "REJECTED" }
            : { role, status: "APPROVED", joinedAt: new Date() },
        });
        return { participant };
      });
      if (result.response) return result.response;
      if (result.participant.status === "APPROVED") {
        await syncLiveParticipant(result.participant.debateId, result.participant.id);
      }
      return NextResponse.json({ participant: result.participant });
    }

    const action = body?.action ?? (body?.status === "accepted" ? "ACCEPT" : body?.status === "declined" ? "DECLINE" : null);
    if (!UUID_REGEX.test(invitationId) || (action !== "ACCEPT" && action !== "DECLINE")) {
      return NextResponse.json({ error: "Provide a valid invitation ID and ACCEPT or DECLINE action." }, { status: 400 });
    }

    const result = await prisma.$transaction(async tx => {
      const ownership = await tx.debateParticipant.findFirst({
        where: { id: invitationId, userId: user.id },
        select: { debateId: true },
      });
      if (!ownership) {
        return { response: NextResponse.json({ error: "Invitation not found." }, { status: 404 }) };
      }

      const { debateId } = ownership;
      await tx.$queryRaw`SELECT id FROM debates WHERE id = ${debateId}::uuid FOR UPDATE`;
      await syncExpiredDebates(debateId, tx);
      const invitation = await tx.debateParticipant.findFirst({
        where: { id: invitationId, userId: user.id },
        select: {
          role: true,
          status: true,
          debate: { select: { status: true, maxDebaters: true } },
        },
      });
      if (!invitation) {
        return { response: NextResponse.json({ error: "Invitation not found." }, { status: 404 }) };
      }
      if (invitation.status !== "INVITED") {
        return { response: NextResponse.json({ error: "This invitation is no longer pending." }, { status: 409 }) };
      }
      if (invitation.debate.status === "EXPIRED") {
        return { response: NextResponse.json({ error: EXPIRED_DEBATE_MESSAGE }, { status: 410 }) };
      }
      if (!isOpenDebate(invitation.debate.status)) {
        return { response: NextResponse.json({ error: "This debate is closed to invitations." }, { status: 400 }) };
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
        return { response: NextResponse.json({ error: "This invitation changed. Refresh and try again." }, { status: 409 }) };
      }
      return { invitation: {
        id: invitationId,
        debateId,
        status,
        assignedRole,
        roleDowngraded: assignedRole !== invitation.role,
      } };
    });
    if (result.response) return result.response;
    if (result.invitation.status === "APPROVED") {
      await syncLiveParticipant(result.invitation.debateId, result.invitation.id);
    }
    return NextResponse.json(result.invitation);
  } catch (error) {
    console.error("PATCH /api/invitations error:", error);
    return NextResponse.json(
      { error: "Failed to update invitation." },
      { status: 500 }
    );
  }
}
