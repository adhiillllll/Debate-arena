import {
  AccessToken,
  AgentDispatchClient,
  RoomServiceClient,
} from "livekit-server-sdk";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { rateLimitRequest } from "@/lib/rate-limit";
import { arenaName, safeFullName } from "@/lib/arena-identity";
import { debateDestination, ENDED_DEBATE_MESSAGE, EXPIRED_DEBATE_MESSAGE, syncExpiredDebates } from "@/lib/debate-lifecycle";

const AGENT_NAME = "gemini-transcriber";
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Prevents parallel requests (e.g. React Strict Mode double-mount) from dispatching two agents
const inFlightDispatches = new Map<string, Promise<void>>();

async function dispatchAgentOnce(
  serverUrl: string,
  apiKey: string,
  apiSecret: string,
  roomName: string,
  metadata?: string
) {
  const httpUrl = serverUrl
    .replace(/^wss:\/\//, "https://")
    .replace(/^ws:\/\//, "http://");
  const roomService = new RoomServiceClient(httpUrl, apiKey, apiSecret);
  const dispatchClient = new AgentDispatchClient(httpUrl, apiKey, apiSecret);

  try {
    let agentAlreadyInRoom = false;

    try {
      const participants = await roomService.listParticipants(roomName);
      agentAlreadyInRoom = participants.some((p) =>
        p.identity.startsWith("agent-")
      );
    } catch {
      // Room does not exist yet
    }

    let alreadyDispatched = agentAlreadyInRoom;
    if (!alreadyDispatched) {
      try {
        const existingDispatches = await dispatchClient.listDispatch(roomName);
        alreadyDispatched = existingDispatches.some(
          (d) => d.agentName === AGENT_NAME
        );
      } catch {
        // Room does not exist yet
      }
    }

    if (!alreadyDispatched) {
      await dispatchClient.createDispatch(
        roomName,
        AGENT_NAME,
        metadata ? { metadata } : undefined
      );
    }
  } catch (dispatchError) {
    console.error("Failed to dispatch LiveKit agent:", dispatchError);
  }
}

async function ensureAgentDispatched(
  serverUrl: string,
  apiKey: string,
  apiSecret: string,
  roomName: string,
  metadata?: string
) {
  const existing = inFlightDispatches.get(roomName);
  if (existing) {
    await existing;
    return;
  }

  const task = dispatchAgentOnce(
    serverUrl,
    apiKey,
    apiSecret,
    roomName,
    metadata
  ).finally(() => {
    inFlightDispatches.delete(roomName);
  });

  inFlightDispatches.set(roomName, task);
  await task;
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    const limited = rateLimitRequest(request, "livekit-token", 20, user?.id);
    if (limited) return limited;


    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required to join a live room." },
        { status: 401 }
      );
    }

    const serverUrl = process.env.LIVEKIT_URL;
    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;

    if (!serverUrl || !apiKey || !apiSecret) {
      return NextResponse.json(
        { error: "LiveKit server configuration is missing." },
        { status: 500 }
      );
    }

    const body = await request.json().catch(() => null);
    const joinAs = body?.joinAs;
    if (joinAs !== undefined && joinAs !== "AUDIENCE" && joinAs !== "DEBATER") {
      return NextResponse.json({ error: "joinAs must be AUDIENCE or DEBATER." }, { status: 400 });
    }
    const spectating = joinAs === "AUDIENCE";
    const debateId =
      typeof body?.debateId === "string" ? body.debateId.trim() : "";

    // Primary Step 10 Flow: Authenticated Debate Room bound to real Debate UUID
    if (debateId) {
      if (!UUID_REGEX.test(debateId)) {
        return NextResponse.json(
          { error: "Invalid debateId UUID." },
          { status: 400 }
        );
      }

      const fallbackDisplayName =
        safeFullName(user.user_metadata?.display_name) ??
        safeFullName(user.user_metadata?.full_name) ??
        "Participant";

      const seat = await prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM debates WHERE id = ${debateId}::uuid FOR UPDATE`;
        await syncExpiredDebates(debateId, tx);
        const debate = await tx.debate.findUnique({
          where: { id: debateId },
          include: { participants: { where: { userId: user.id }, take: 1 }, report: { select: { id: true } } },
        });
        if (!debate) {
          return { response: NextResponse.json({ error: "Debate not found." }, { status: 404 }) };
        }
        if (debate.status === "CANCELLED") {
          return { response: NextResponse.json({ error: "This debate has been cancelled." }, { status: 403 }) };
        }

        const isHost = debate.hostId === user.id;
        let participant = debate.participants[0];
        if (debate.visibility === "PRIVATE" && !isHost && participant?.status !== "APPROVED") {
          const status = participant?.status;
          const error = status === "REJECTED" ? "Your participation in this debate was declined."
            : status === "PENDING" ? "Your debater seat is awaiting moderator approval."
            : "Accept an invitation to join this private debate.";
          return { response: NextResponse.json({
            error,
            participant: participant ? {
              id: participant.id,
              role: participant.role,
              status: status === "REJECTED" ? "DECLINED" : status,
              canPublish: false,
            } : null,
          }, { status: 403 }) };
        }
        if (debate.status === "EXPIRED" || debate.status === "ENDED") {
          const expired = debate.status === "EXPIRED";
          return { response: NextResponse.json({
            error: expired ? EXPIRED_DEBATE_MESSAGE : ENDED_DEBATE_MESSAGE,
            redirectTo: debateDestination(debate.id, !expired && Boolean(debate.report)),
          }, { status: 410 }) };
        }

        const profile = await tx.user.upsert({
          where: { id: user.id },
          update: {},
          create: { id: user.id, displayName: fallbackDisplayName },
        });

        const approvedDebaters = await tx.debateParticipant.findMany({
          where: { debateId, role: "DEBATER", status: "APPROVED" },
          orderBy: [{ joinedAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
          select: { id: true },
        });
        const approvedDebaterIndex = approvedDebaters.findIndex(seat => seat.id === participant?.id);
        const hasDebaterSeat = approvedDebaterIndex >= 0 && approvedDebaterIndex < debate.maxDebaters;

        if (!participant) {
          participant = await tx.debateParticipant.create({
            data: {
              debateId, userId: user.id, role: isHost ? "MODERATOR" : "AUDIENCE",
              status: "APPROVED", joinedAt: new Date(),
            },
          });
        } else if (participant.status !== "APPROVED" &&
          (spectating || approvedDebaters.length >= debate.maxDebaters)) {
          participant = await tx.debateParticipant.update({
            where: { id: participant.id },
            data: { role: "AUDIENCE", status: "APPROVED", joinedAt: new Date() },
          });
        } else if (participant.role === "DEBATER" && participant.status === "APPROVED" && !hasDebaterSeat) {
          participant = await tx.debateParticipant.update({
            where: { id: participant.id },
            data: { role: "AUDIENCE" },
          });
        }
        if (participant.status === "APPROVED" && !participant.joinedAt) {
          participant = await tx.debateParticipant.update({
            where: { id: participant.id },
            data: { joinedAt: new Date() },
          });
        }

        const canPublish = !spectating && participant.status === "APPROVED" && (
          participant.role === "MODERATOR" || (participant.role === "DEBATER" && hasDebaterSeat)
        );
        return { participant, canPublish, roomName: debate.id, displayName: arenaName(profile, fallbackDisplayName) };
      });
      if (seat.response) return seat.response;

      const { participant, canPublish, displayName, roomName } = seat;
      const role = canPublish ? participant.role : "AUDIENCE";
      if (canPublish) {
        await ensureAgentDispatched(serverUrl, apiKey, apiSecret, roomName, JSON.stringify({ debateId: roomName }));
      }

      const participantMetadata = JSON.stringify({
        debateId: roomName,
        participantId: participant.id,
        userId: user.id,
        role,
        displayName,
        ...(spectating ? { joinAs: "AUDIENCE" } : {}),
      });

      const token = new AccessToken(apiKey, apiSecret, {
        identity: participant.id,
        name: displayName,
        metadata: participantMetadata,
        ttl: "2h",
      });

      token.addGrant({
        roomJoin: true,
        room: roomName,
        canPublish,
        canSubscribe: true,
        canPublishData: canPublish,
      });

      const jwt = await token.toJwt();

      return NextResponse.json({
        serverUrl,
        token: jwt,
        roomName,
        participant: {
          id: participant.id,
          role,
          status: participant.status === "REJECTED" ? "DECLINED" : participant.status,
          displayName,
          canPublish,
        },
      });
    }

    // Legacy Sandbox Audio Test Fallback (home-client.tsx)
    const roomName =
      typeof body?.roomName === "string" ? body.roomName.trim() : "";
    const participantName =
      typeof body?.participantName === "string"
        ? body.participantName.trim()
        : "";

    if (
      !/^[a-zA-Z0-9_-]{1,64}$/.test(roomName) ||
      UUID_REGEX.test(roomName) ||
      !/^[a-zA-Z0-9_-]{1,64}$/.test(participantName)
    ) {
      return NextResponse.json(
        { error: "Provide a valid debateId or room/participant name." },
        { status: 400 }
      );
    }

    await ensureAgentDispatched(serverUrl, apiKey, apiSecret, roomName);

    const token = new AccessToken(apiKey, apiSecret, {
      identity: participantName,
      name: participantName,
      ttl: "1h",
    });

    token.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });

    const jwt = await token.toJwt();

    return NextResponse.json({
      serverUrl,
      token: jwt,
    });
  } catch (error) {
    console.error("POST /api/livekit-token error:", error);
    return NextResponse.json(
      { error: "Could not create a LiveKit access token." },
      { status: 500 }
    );
  }
}
