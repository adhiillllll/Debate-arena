import type { ReactNode } from "react";
import DashboardSidebar from "@/components/dashboard-sidebar";

export default function DashboardShell({ children, lockDesktopViewport = false }: {
  children: ReactNode;
  lockDesktopViewport?: boolean;
}) {
  const shell = "dashboard-shell flex min-h-dvh flex-col bg-[#F8F5EC] text-[#192F50] md:flex-row dark:bg-[#101D30] dark:text-[#F8F5EC] dark:[color-scheme:dark]";

  return (
    <div className={lockDesktopViewport ? `${shell} xl:h-dvh xl:overflow-hidden` : shell}>
      <DashboardSidebar />
      <main className={lockDesktopViewport ? "min-w-0 flex-1 xl:overflow-y-auto" : "min-w-0 flex-1"}>
        {children}
      </main>
    </div>
  );
}
