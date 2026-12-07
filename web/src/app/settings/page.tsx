import Link from "next/link";
import DashboardSidebar from "@/components/dashboard-sidebar";
import ThemeToggle from "@/components/theme-toggle";
import SignOutButton from "@/components/auth/signout-button";

export default function SettingsPage() {
  return (
    <div className="dashboard-shell flex min-h-screen flex-col md:flex-row">
      <DashboardSidebar />
      <main className="w-full min-w-0 max-w-3xl space-y-5 p-5 sm:p-8">
        <h1 className="text-3xl font-bold">Settings</h1>
        <section className="shell-glass rounded-2xl! p-5">
          <h2 className="text-xl font-bold">Appearance</h2>
          <p className="my-3 text-sm opacity-75">Switch between Warm Ivory Light Mode and Abyssal Teal Dark Mode</p>
          <div className="w-fit"><ThemeToggle /></div>
        </section>
        <section className="shell-glass rounded-2xl! p-5">
          <h2 className="text-xl font-bold">Account &amp; Session</h2>
          <div className="mt-4 flex items-center justify-between gap-4">
            <Link href="/profile" className="font-medium underline">Edit profile</Link>
            <SignOutButton />
          </div>
        </section>
      </main>
    </div>
  );
}
