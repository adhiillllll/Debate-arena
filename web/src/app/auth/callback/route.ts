import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { needsUsernameSetup } from "@/lib/username-profile";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const failureUrl = new URL("/login?error=oauth_failed", origin);
  if (!code) return NextResponse.redirect(failureUrl);

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.user) return NextResponse.redirect(failureUrl);

    const needsSetup = await needsUsernameSetup(data.user, "google");
    return NextResponse.redirect(new URL(needsSetup ? "/onboarding/username" : "/", origin));
  } catch {
    console.error("Could not complete the Google OAuth callback.");
    return NextResponse.redirect(failureUrl);
  }
}
