import { rateLimitRequest } from "@/lib/rate-limit";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createClient } from "@/lib/supabase/server";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: debateId } = await params;
  if (!UUID_REGEX.test(debateId)) {
    return NextResponse.json({ error: "Invalid debate ID." }, { status: 400 });
  }
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    const limited = rateLimitRequest(request, "comments", 30, user?.id);
    if (limited) return limited;

    if (error || !user) {
      return NextResponse.json({ error: "Sign in to comment." }, { status: 401 });
    }
    const body = await request.json().catch(() => null);
    const content = typeof body?.content === "string" ? body.content.trim() : "";
    const stance = typeof body?.stance === "string" ? body.stance.trim() : null;
    if (!content || content.length > 1000 ||
        (body?.stance != null && typeof body.stance !== "string") ||
        (stance && stance.length > 40)) {
      return NextResponse.json({ error: "Use 1–1000 characters for content and up to 40 for stance." }, { status: 400 });
    }

    return await prisma.$transaction(async tx => {
      // Serialize posting with the moderator's update to the same debate row.
      const [debate] = await tx.$queryRaw<{ hostId: string; audienceCommentsEnabled: boolean }[]>`
        SELECT "hostId", "audienceCommentsEnabled" FROM debates WHERE id = ${debateId}::uuid FOR UPDATE
      `;
      if (!debate) {
        return NextResponse.json({ error: "Debate not found." }, { status: 404 });
      }
      const membership = await tx.debateParticipant.findUnique({
        where: { debateId_userId: { debateId, userId: user.id } },
        select: { status: true, joinedAt: true },
      });
      const canComment =
        membership && membership.status !== "REJECTED" &&
        (membership.status === "APPROVED" || membership.joinedAt);
      if (debate.hostId !== user.id && !canComment) {
        return NextResponse.json({ error: "Join the debate before commenting." }, { status: 403 });
      }
      if (!debate.audienceCommentsEnabled) {
        return NextResponse.json({ error: "The moderator paused audience comments." }, { status: 403 });
      }
      const comment = await tx.debateComment.create({
        data: { debateId, userId: user.id, content, stance: stance || null },
        select: { id: true, content: true, stance: true, createdAt: true },
      });
      return NextResponse.json({ comment }, { status: 201 });
    });
  } catch (error) {
    console.error("Failed to post debate comment.", error);
    return NextResponse.json({ error: "Could not post your comment." }, { status: 500 });
  }
}
