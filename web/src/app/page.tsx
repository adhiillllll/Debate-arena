
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { needsUsernameSetup } from "@/lib/username-profile";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import HomeClient from "@/components/home-client";
import PublicLanding from "@/components/public-landing";
import { DashboardProvider } from "@/components/dashboard-overview";
import { prisma } from "@/lib/prisma";
import { publicUsername, safeFullName } from "@/lib/arena-identity";

export default function Home() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-dvh items-center justify-center bg-[#F7F7F5] text-[#141413] [color-scheme:light]">
          Loading Opposay...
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

  const seat = { userId: user.id, status: "APPROVED" } as const;
  const membership = { OR: [{ hostId: user.id }, { participants: { some: seat } }] };
  const select = {
    id: true, title: true, status: true, hostId: true,
    participants: { where: seat, select: { role: true }, take: 1 },
  } as const;
  const [profile, pending, counts, friends, live, recent, reports, publicDebates, recentClaims] = await Promise.all([
    prisma.user.findUnique({ where: { id: user.id }, select: { username: true, displayName: true } }),
    prisma.debateParticipant.count({ where: {
      userId: user.id, status: { in: ["PENDING", "INVITED"] },
      debate: { hostId: { not: user.id }, status: { in: ["DRAFT", "SCHEDULED", "LIVE"] } },
    } }),
    prisma.debate.groupBy({ by: ["status"], where: membership, _count: { _all: true } }),
    prisma.user.count({ where: {
      id: { not: user.id },
      debateParticipations: { some: { status: "APPROVED", debate: { participants: { some: seat } } } },
    } }),
    prisma.debate.findMany({ where: { ...membership, status: "LIVE" }, select, orderBy: { updatedAt: "desc" }, take: 5 }),
    prisma.debate.findMany({ where: { ...membership, status: { in: ["DRAFT", "SCHEDULED", "ENDED"] } }, select, orderBy: { updatedAt: "desc" }, take: 5 }),
    prisma.debateReport.findMany({ where: {
      debate: { status: "ENDED" }, OR: [
        { debate: { hostId: user.id } },
        { debate: { participants: { some: { ...seat, role: "MODERATOR" } } } },
        { isPublished: true, debate: { OR: [...membership.OR, { visibility: "PUBLIC" }] } },
      ],
    }, select: { debateId: true, generatedAt: true, debate: { select: { title: true } } }, orderBy: { generatedAt: "desc" }, take: 3 }),
    prisma.debate.findMany({
      where: { visibility: "PUBLIC", status: { in: ["LIVE", "DRAFT"] } },
      orderBy: { updatedAt: "desc" },
      take: 4,
      select: {
        id: true,
        title: true,
        category: true,
        status: true,
        maxDebaters: true,
        _count: { select: { participants: { where: { status: "APPROVED" } } } },
      },
    }),
    prisma.factCheckResult.findMany({
      where: { claim: { debate: membership } },
      orderBy: { checkedAt: "desc" },
      take: 4,
      select: {
        id: true,
        verdict: true,
        claim: {
          select: {
            debateId: true,
            normalizedClaim: true,
            debate: { select: { title: true } },
          },
        },
      },
    }),
  ]);
  const handle = publicUsername(profile?.username);
  const name = handle ? `@${handle}` : safeFullName(profile?.displayName) ?? safeFullName(user.user_metadata.full_name) ?? "Arena member";
  const total = (status: string) => counts.find(row => row.status === status)?._count._all ?? 0;
  return (
    <DashboardProvider account={{ name, pending }} overview={{
      upcoming: total("LIVE") + total("SCHEDULED") + total("DRAFT"),
      completed: total("ENDED"), friends,
      debates: [...live, ...recent].slice(0, 5).map(d => ({
        id: d.id, title: d.title, status: d.status, role: d.hostId === user.id ? "MODERATOR" : d.participants[0].role,
      })),
      reports: reports.map(r => ({ debateId: r.debateId, title: r.debate.title, date: r.generatedAt.toISOString().slice(0, 10) })),
      publicDebates: publicDebates.map(d => ({
        id: d.id,
        title: d.title,
        category: d.category ?? "General",
        status: d.status,
        approvedCount: d._count.participants,
        maxDebaters: d.maxDebaters,
      })),
      recentClaims: recentClaims.map(item => ({
        id: item.id,
        debateId: item.claim.debateId,
        verdict: item.verdict,
        claimText: item.claim.normalizedClaim,
        debateTitle: item.claim.debate.title,
      })),
    }}>
      <HomeClient />
    </DashboardProvider>
  );
}
