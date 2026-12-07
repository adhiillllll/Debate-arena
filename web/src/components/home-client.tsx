import DashboardSidebar from "@/components/dashboard-sidebar";
import DashboardOverview from "@/components/dashboard-overview";
import { prisma } from "@/lib/prisma";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export default async function HomeClient() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const userId = user.id;
  const seat = { userId, status: "APPROVED" } as const;
  const membership = { OR: [{ hostId: user.id }, { participants: { some: seat } }] };
  const fields = {
    id: true, title: true, hostId: true, category: true,
    participants: { where: seat, take: 1, select: { role: true } },
  } as const;
  const [live, upcoming, hosted, joined, claims, reports] = await Promise.all([
    prisma.debate.findFirst({ where: { ...membership, status: "LIVE" }, orderBy: { updatedAt: "desc" }, select: fields }),
    prisma.debate.findMany({
      where: { ...membership, status: { in: ["DRAFT", "SCHEDULED"] } },
      orderBy: [{ startsAt: { sort: "asc", nulls: "last" } }, { updatedAt: "desc" }], select: fields, take: 3,
    }),
    prisma.debate.count({ where: { hostId: user.id } }),
    prisma.debateParticipant.count({ where: { ...seat, debate: { hostId: { not: user.id } } } }),
    prisma.factualClaim.count({ where: { debate: membership } }),
    prisma.debateReport.count({ where: { debate: membership } }),
  ]);
  function room(debate: (typeof upcoming)[number]) {
    const role = debate.hostId === userId ? "MODERATOR" : debate.participants[0].role;
    return {
      id: debate.id, title: debate.title, category: debate.category ?? "General",
      role: role.charAt(0) + role.slice(1).toLowerCase(),
    };
  }
  return (
    <div className="dashboard-shell flex min-h-dvh flex-col md:flex-row lg:h-dvh lg:overflow-hidden">
      <DashboardSidebar />
      <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 px-6 py-4 lg:h-dvh lg:overflow-hidden lg:py-5">
        <DashboardOverview live={live && room(live)} upcoming={upcoming.map(room)} metrics={{ hosted, joined, claims, reports }} />
      </main>
    </div>
  );
}
