"use client";

import Link from "next/link";
import OpposayLogo from "@/components/opposay-logo";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { FiHome, FiCompass, FiMessageSquare, FiUsers, FiMail, FiMenu, FiX, FiFileText, FiSettings, FiMoreHorizontal } from "react-icons/fi";
import { publicUsername, safeFullName } from "@/lib/arena-identity";

const navigation = [
  { name: "Dashboard", href: "/", icon: FiHome },
  { name: "Discover", href: "/debates/discover", icon: FiCompass },
  { name: "My debates", href: "/debates", icon: FiMessageSquare },
  { name: "Reports", href: "/reports", icon: FiFileText },
  { name: "Friends", href: "/friends", icon: FiUsers },
  { name: "Invitations", href: "/invitations", icon: FiMail },
];

export const SidebarAccount = createContext<{ name: string; pending: number } | null>(null);

export function useInvitationCount(enabled = true) {
  const [pending, setPending] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let revision = 0;
    async function refresh() {
      const current = ++revision;
      try {
        const response = await fetch("/api/invitations", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) return;
        const { incomingInvites, joinRequests } = await response.json();
        if (!controller.signal.aborted && current === revision) {
          setPending(incomingInvites.filter((invite: { status: string }) => invite.status === "pending").length + joinRequests.length);
        }
      } catch {
        // Keep the last count until the next refresh.
      }
    }
    void refresh();
    const timer = setInterval(refresh, 10_000);
    window.addEventListener("focus", refresh);
    window.addEventListener("invitations-changed", refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("invitations-changed", refresh);
    };
  }, [enabled]);
  return pending;
}

export default function DashboardSidebar() {
  const pathname = usePathname();
  const supplied = useContext(SidebarAccount);
  const [profileName, setProfileName] = useState<string | null>(null);
  const fetchedPending = useInvitationCount(!supplied);
  useEffect(() => {
    if (supplied) return;
    const controller = new AbortController();
    async function refresh() {
      const options = { signal: controller.signal, cache: "no-store" as const };
      const profile = await fetch("/api/profile", options);
      if (!profile.ok) return;
      const { profile: user } = await profile.json();
      const handle = publicUsername(user.username);
      if (!controller.signal.aborted) setProfileName(handle ? `@${handle}` : safeFullName(user.displayName));
    }
    const load = () => { void refresh().catch(() => {}); };
    load();
    window.addEventListener("focus", load);
    return () => { controller.abort(); window.removeEventListener("focus", load); };
  }, [pathname, supplied]);
  const name = supplied?.name ?? profileName ?? "Arena member";
  const pending = supplied?.pending ?? fetchedPending;
  const drawer = useRef<HTMLDialogElement>(null);
  const closeDrawer = () => drawer.current?.close();

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 48rem)");
    const handleResize = () => { if (desktop.matches) closeDrawer(); };
    desktop.addEventListener("change", handleResize);
    return () => desktop.removeEventListener("change", handleResize);
  }, []);

  const activeHref = navigation
    .filter(item => pathname === item.href || (item.href !== "/" && pathname.startsWith(`${item.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  const brand = (
    <Link href="/" className="inline-flex min-w-0 max-w-full items-center text-[#141413] dark:text-[#F8F5EC]" onClick={closeDrawer}>
      <OpposayLogo variant="full" showTagline />
    </Link>
  );
  const controls = (
    <>
      <nav aria-label="Dashboard navigation" className="my-6 grid gap-5">
        {[{ title: "Workspace", items: navigation.slice(0, 4) }, { title: "Community", items: navigation.slice(4) }].map(group => (
          <div key={group.title} className="grid gap-1">
          <h2 className="mb-1 px-3 text-[11px] font-semibold tracking-wider uppercase opacity-55">{group.title}</h2>
          {group.items.map(({ name, href, icon: Icon }) => {
            const active = pathname.endsWith("/report") ? href === "/reports" : activeHref === href;
            return <Link key={name} href={href} onClick={closeDrawer}
            aria-current={active ? "page" : undefined}
            className="relative flex min-h-10 items-center gap-3 rounded-lg px-4 text-sm font-medium hover:bg-current/5 aria-[current=page]:bg-current/10">
            {active && <span aria-hidden="true" className="absolute left-0 h-5 w-1 rounded-full bg-[#D9AD60]" />}
            <Icon size={17} aria-hidden="true" />{name}
            {href === "/invitations" && pending > 0 && <span className="ml-auto rounded-full bg-[#D9AD60]/25 px-2 text-xs">{pending}</span>}
          </Link>;
          })}
          </div>
        ))}
      </nav>
      <div className="mt-auto pt-4">
        <Link href="/settings" onClick={closeDrawer} aria-current={pathname === "/settings" ? "page" : undefined}
          className="relative mb-2 flex items-center gap-3 rounded-lg px-4 py-2 text-sm font-medium hover:bg-current/5 aria-[current=page]:bg-current/10">
          {pathname === "/settings" && <span className="absolute left-0 h-5 w-1 rounded-full bg-[#D9AD60]" />}
          <FiSettings aria-hidden="true" />Settings
        </Link>
        <hr className="border-[var(--shell-border)]" />
        <Link href="/profile" onClick={closeDrawer} aria-current={pathname === "/profile" ? "page" : undefined}
          className="relative mt-2 flex items-center gap-3 rounded-lg p-2.5 hover:bg-current/5 aria-[current=page]:bg-current/10">
          {pathname === "/profile" && <span className="absolute left-0 h-5 w-1 rounded-full bg-[#D9AD60]" />}
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-[#D9AD60]/25 font-bold">{name.replace(/^@/, "").slice(0, 1).toUpperCase()}</span>
          <span className="min-w-0"><strong className="block truncate text-sm">{name}</strong><small className="opacity-70">My profile</small></span>
          <FiMoreHorizontal className="ml-auto shrink-0" aria-hidden="true" />
        </Link>
      </div>
    </>
  );

  return (
    <>
      <aside className="hidden border-r border-[var(--shell-border)] bg-[var(--shell-surface)] p-4 backdrop-blur-md md:sticky md:top-0 md:flex md:h-dvh md:w-60 md:shrink-0 md:flex-col md:justify-between md:self-start md:overflow-y-auto">{brand}{controls}</aside>
      <div className="shell-glass shell-mobile-bar min-w-0 max-w-full overflow-hidden">
        {brand}
        <button type="button" className="shrink-0" aria-label="Open navigation" aria-haspopup="dialog"
          onClick={() => drawer.current?.showModal()}><FiMenu aria-hidden="true" /></button>
      </div>
      <dialog ref={drawer} className="shell-drawer" aria-label="Dashboard navigation"
        onClick={event => {
          if (event.target === event.currentTarget) closeDrawer();
        }}>
        <div className="shell-glass shell-drawer-panel">
          <div className="flex items-center justify-between">{brand}
            <button type="button" aria-label="Close navigation" onClick={closeDrawer}><FiX aria-hidden="true" /></button>
          </div>
          {controls}
        </div>
      </dialog>
    </>
  );
}
