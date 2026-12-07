import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import DashboardSidebar from "@/components/dashboard-sidebar";
import { prisma } from "@/lib/prisma";
import { createClient } from "@/lib/supabase/server";

const reportDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export default function ReportsPage() {
  return (
    <div className="dashboard-shell flex min-h-dvh flex-col md:flex-row">
      <DashboardSidebar />
      <Suspense
        fallback={
          <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 p-5 sm:p-8">
            <p className="text-sm opacity-75">Loading reports…</p>
          </main>
        }
      >
        <ReportsContent />
      </Suspense>
    </div>
  );
}

async function ReportsContent() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const seat = { userId: user.id, status: "APPROVED" } as const;
  const reports = await prisma.debateReport.findMany({
    where: {
      debate: {
        OR: [
          { hostId: user.id },
          { participants: { some: seat } },
          { votes: { some: { voterUserId: user.id } } },
        ],
      },
    },
    orderBy: { generatedAt: "desc" },
    select: {
      debateId: true,
      generatedAt: true,
      summary: true,
      isPublished: true,
      debate: {
        select: {
          title: true,
          category: true,
          hostId: true,
          participants: {
            where: { userId: user.id },
            select: { role: true, status: true },
            take: 1,
          },
          _count: { select: { factualClaims: { where: { status: "COMPLETED" } } } },
        },
      },
    },
  });
  const visibleReports = reports.map((report) => {
    const participant = report.debate.participants[0];
    const canRead =
      report.isPublished ||
      report.debate.hostId === user.id ||
      (participant?.status === "APPROVED" && participant.role === "MODERATOR");
    return {
      ...report,
      canRead,
      verifiedClaims: canRead ? report.debate._count.factualClaims : 0,
    };
  });
  const claims = visibleReports.reduce(
    (total, report) => total + report.verifiedClaims,
    0
  );

  return (
    <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 space-y-5 p-5 sm:p-8">
      <h1 className="text-3xl font-bold tracking-tight">Post-Debate Reports</h1>
      <dl className="shell-glass grid grid-cols-2 divide-x divide-[var(--shell-border)] rounded-2xl! py-3">
        <div className="px-5">
          <dt className="text-sm opacity-75">Total reports</dt>
          <dd className="text-2xl font-bold">{reports.length}</dd>
        </div>
        <div className="px-5">
          <dt className="text-sm opacity-75">Claims verified</dt>
          <dd className="text-2xl font-bold">{claims}</dd>
        </div>
      </dl>
      {reports.length ? (
        <ul className="grid gap-4 lg:grid-cols-2">
          {visibleReports.map((report) => (
            <li
              key={report.debateId}
              className="shell-glass flex flex-col gap-3 rounded-2xl! p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="rounded-full bg-[#D9AD60]/20 px-2.5 py-1 font-semibold">
                  {report.debate.category ?? "General"}
                </span>
                <time dateTime={report.generatedAt.toISOString()}>
                  {reportDate.format(report.generatedAt)}
                </time>
              </div>
              <h2 className="text-lg font-bold">{report.debate.title}</h2>
              <p className="line-clamp-3 text-sm opacity-80">
                {report.canRead ? report.summary : "Awaiting publication."}
              </p>
              {report.canRead && (
                <p className="text-xs opacity-75">
                  {report.verifiedClaims} claims verified
                </p>
              )}
              <Link
                href={`/debates/${report.debateId}/report`}
                className="mt-auto w-fit rounded-xl border border-[var(--shell-border)] px-3 py-2 text-sm font-semibold hover:bg-current/5"
              >
                Read Full Report →
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="shell-glass rounded-2xl! p-5">
          <p>No reports have been generated for your debates yet.</p>
          <Link
            href="/debates"
            className="mt-3 inline-block text-sm font-semibold underline"
          >
            Go to My debates →
          </Link>
        </div>
      )}
    </main>
  );
}
