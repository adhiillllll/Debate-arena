import { rateLimitRequest } from "@/lib/rate-limit";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { isValidUsername, normalizeUsername, safeFullName, usernameHint } from "@/lib/arena-identity";
import { isUniqueConflict, usernameAvailable } from "@/lib/username-profile";

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const limited = rateLimitRequest(request, "username", 30, user?.id);
  if (limited) return limited;
  const username = normalizeUsername(new URL(request.url).searchParams.get("username"));
  if (!isValidUsername(username)) {
    return NextResponse.json({ available: false, error: usernameHint }, { status: 400 });
  }
  const available = await usernameAvailable(username);
  return NextResponse.json({ available }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const limited = rateLimitRequest(request, "username", 30, user?.id);
  if (limited) return limited;
  if (!user) return NextResponse.json({ error: "Sign in to claim a username." }, { status: 401 });

  const body = await request.json().catch(() => null);
  const username = normalizeUsername(body?.username);
  if (!isValidUsername(username)) return NextResponse.json({ error: usernameHint }, { status: 400 });
  const displayName = safeFullName(body.fullName);
  if (body.fullName !== undefined && (typeof body.fullName !== "string" ||
      (body.fullName.trim() && !displayName) || (displayName?.length ?? 0) > 60)) {
    return NextResponse.json({ error: "Enter a display name of up to 60 characters without an email address." }, { status: 400 });
  }

  const conflict = () => NextResponse.json({ error: "That username is already taken." }, { status: 409 });
  if (!await usernameAvailable(username, user.id)) return conflict();
  try {
    await prisma.user.upsert({
      where: { id: user.id },
      create: { id: user.id, username, displayName },
      update: { username, ...(displayName && { displayName }) },
    });
    return NextResponse.json({ username });
  } catch (error) {
    if (isUniqueConflict(error)) return conflict();
    throw error;
  }
}
