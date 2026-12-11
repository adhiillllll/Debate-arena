import { RoomServiceClient, ServerError } from "livekit-server-sdk";
import { arenaName } from "@/lib/arena-identity";
import { prisma } from "@/lib/prisma";
import { isOpenDebate } from "@/lib/debate-lifecycle";

function isSpectating(metadata: string) {
  try {
    return JSON.parse(metadata)?.joinAs === "AUDIENCE";
  } catch {
    return false;
  }
}

export async function syncLiveParticipant(debateId: string, participantId: string) {
  const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env;
  if (!url || !key || !secret) return;

  try {
    const service = new RoomServiceClient(url.replace(/^ws/, "http"), key, secret, {
      requestTimeout: 2,
      failover: false,
    });
    await prisma.$transaction(async tx => {
      // Apply the latest committed role and serialize permission updates for the room.
      await tx.$queryRaw`SELECT id FROM debates WHERE id = ${debateId}::uuid FOR UPDATE`;
      const participant = await tx.debateParticipant.findUnique({
        where: { id: participantId, debateId, status: "APPROVED" },
        include: {
          user: { select: { displayName: true, username: true } },
          debate: { select: { status: true } },
        },
      });
      if (!participant || !isOpenDebate(participant.debate.status)) return;

      const connected = await service.getParticipant(debateId, participantId);
      const spectating = isSpectating(connected.metadata);
      const role = spectating ? "AUDIENCE" : participant.role;
      await service.updateParticipant(debateId, participantId, {
        permission: { canPublish: role !== "AUDIENCE", canSubscribe: true, canPublishData: !spectating },
        metadata: JSON.stringify({
          debateId, participantId, userId: participant.userId, role, displayName: arenaName(participant.user, "Participant"),
          ...(spectating ? { joinAs: "AUDIENCE" } : {}),
        }),
      });
    });
  } catch (error) {
    if (!(error instanceof ServerError && error.status === 404)) {
      console.warn("LiveKit participant permission update failed:", error);
    }
  }
}
