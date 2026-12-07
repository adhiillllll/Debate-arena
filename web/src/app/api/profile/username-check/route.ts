import { rateLimitRequest } from "@/lib/rate-limit";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createClient } from "@/lib/supabase/server";
import { isValidUsername, normalizeUsername, usernameHint } from "@/lib/arena-identity";
import { usernameAvailable } from "@/lib/username-profile";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const headers = { "Cache-Control": "private, no-store" };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const limited = rateLimitRequest(request, "username", 30, user?.id);
  if (limited) return limited;
  let ownerId: string | undefined;
  if (params.get("scope") === "self") {
    if (!user) return NextResponse.json({ error: "Sign in to continue." }, { status: 401, headers });
    ownerId = user.id;
    if (!params.has("username")) {
      const profile = await prisma.user.findUnique({ where: { id: user.id }, select: { username: true } });
      const handle = normalizeUsername(profile?.username);
      return NextResponse.json({ username: isValidUsername(handle) ? handle : "" }, { headers });
    }
  }
  const username = normalizeUsername(params.get("username"));
  if (!isValidUsername(username)) {
    return NextResponse.json({ available: false, error: usernameHint }, { status: 400, headers });
  }
  return NextResponse.json({ available: await usernameAvailable(username, ownerId) }, { headers });
}
