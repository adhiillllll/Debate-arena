import type { DebateStatus } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

export const EXPIRED_DEBATE_MESSAGE = "This scheduled debate's time window has elapsed.";
export const ENDED_DEBATE_MESSAGE = "This debate has ended.";

export function syncExpiredDebates(debateId?: string, db: Pick<Prisma.TransactionClient, "debate"> = prisma) {
  return db.debate.updateMany({
    where: {
      id: debateId,
      status: { in: ["DRAFT", "SCHEDULED"] },
      scheduledAt: { lt: new Date(Date.now() - 30 * 60_000) },
    },
    data: { status: "EXPIRED" },
  });
}

export function isOpenDebate(status: DebateStatus) {
  return status === "DRAFT" || status === "SCHEDULED" || status === "LIVE";
}

export function debateDestination(id: string, hasReport: boolean) {
  return `/debates/${id}/${hasReport ? "report" : "precheck"}`;
}

export async function closeActiveRounds(tx: Prisma.TransactionClient, debateId: string, now: Date) {
  await tx.debateRound.updateMany({
    where: { debateId, startedAt: { not: null }, endedAt: null },
    data: { endedAt: now, pausedRemainingSeconds: null, status: "COMPLETED" },
  });
}
