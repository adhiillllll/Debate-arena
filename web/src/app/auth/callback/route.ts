import { randomBytes } from "node:crypto";
import type { User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createClient } from "@/lib/supabase/server";

async function syncProfile(user: User) {
  const metadata = user.user_metadata;
  const emailPrefix = user.email?.split("@")[0] || "Debater";
  const fullName = typeof metadata.full_name === "string" ? metadata.full_name.trim() : "";
  const displayName = (fullName || emailPrefix).slice(0, 60);
  const profile = await prisma.user.upsert({
    where: { id: user.id },
    create: { id: user.id, displayName },
    update: {},
    select: { displayName: true, username: true },
  });

  if (profile.displayName === null) {
    await prisma.user.updateMany({
      where: { id: user.id, displayName: null },
      data: { displayName },
    });
  }
  if (profile.username) return;

  const preferredUsername = typeof metadata.user_name === "string"
    ? metadata.user_name.trim().replace(/^@+/, "").toLowerCase()
    : "";
  const prefix = emailPrefix.toLowerCase().replace(/[^a-z0-9_]+/g, "_").slice(0, 21);

  for (let attempt = 0; attempt < 6; attempt++) {
    const username = attempt === 0 && /^[a-z0-9_]{3,30}$/.test(preferredUsername)
      ? preferredUsername
      : `${prefix}_${randomBytes(4).toString("hex")}`;
    const taken = await prisma.user.findFirst({
      where: { username: { equals: username, mode: "insensitive" } },
      select: { id: true },
    });
    if (taken) continue;

    try {
      await prisma.user.updateMany({
        where: { id: user.id, username: null },
        data: { username },
      });
      return;
    } catch (error) {
      if (typeof error !== "object" || error === null || !("code" in error) || error.code !== "P2002") {
        throw error;
      }
    }
  }
  throw new Error("Could not assign a unique username.");
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const failureUrl = new URL("/login?error=oauth_failed", origin);
  if (!code) return NextResponse.redirect(failureUrl);

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.user) return NextResponse.redirect(failureUrl);

    await syncProfile(data.user);
    return NextResponse.redirect(new URL("/", origin));
  } catch {
    console.error("Could not complete the Google OAuth callback.");
    return NextResponse.redirect(failureUrl);
  }
}
