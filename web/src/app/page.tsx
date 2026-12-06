
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { needsUsernameSetup } from "@/lib/username-profile";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import HomeClient from "@/components/home-client";
import PublicLanding from "@/components/public-landing";

export default function Home() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-dvh items-center justify-center bg-[#F7F7F5] text-[#141413] [color-scheme:light]">
          Loading Debate Arena...
        </main>
      }
    >
      <AuthenticatedHome />
    </Suspense>
  );
}

async function AuthenticatedHome() {
  await connection();

  const supabase = await createClient();

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return <PublicLanding />;
  }

  if (await needsUsernameSetup(user)) redirect("/onboarding/username");

  return <HomeClient />;
}
