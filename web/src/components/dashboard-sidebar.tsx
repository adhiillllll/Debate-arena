"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { FiHome, FiPlusCircle, FiCompass, FiMessageSquare, FiUsers, FiMail, FiUser, FiMenu, FiX } from "react-icons/fi";
import SignOutButton from "@/components/auth/signout-button";
import ThemeToggle from "@/components/theme-toggle";

const navigation = [
  { name: "Dashboard", href: "/", icon: FiHome },
  { name: "Create Debate", href: "/debates/create", icon: FiPlusCircle },
  { name: "Discover Debates", href: "/debates/discover", icon: FiCompass },
  { name: "My Debates", href: "/debates", icon: FiMessageSquare },
  { name: "Friends", href: "/friends", icon: FiUsers },
  { name: "Invitations", href: "/invitations", icon: FiMail },
  { name: "Profile", href: "/profile", icon: FiUser },
];

export default function DashboardSidebar() {
  const pathname = usePathname();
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
    <Link href="/" className="shell-brand" onClick={closeDrawer}>
      <span className="shell-emblem">DA</span>
      <span>Debate Arena
        <span className="block text-[9px] font-semibold uppercase tracking-[.16em] opacity-75">Speak. Challenge. Prove.</span>
      </span>
    </Link>
  );
  const controls = (
    <>
      <nav aria-label="Dashboard navigation" className="shell-nav">
        {navigation.map(({ name, href, icon: Icon }) => (
          <Link key={href} href={href} onClick={closeDrawer}
            aria-current={activeHref === href ? "page" : undefined}
            className={href === "/debates/create" ? "shell-link shell-create" : "shell-link"}>
            <Icon size={18} aria-hidden="true" />{name}
            {href === "/debates/create" && <span className="ml-auto" aria-hidden="true">→</span>}
          </Link>
        ))}
      </nav>
      <div className="shell-controls">
        <ThemeToggle />
        <SignOutButton />
      </div>
    </>
  );

  return (
    <>
      <aside className="shell-glass shell-rail">{brand}{controls}</aside>
      <div className="shell-glass shell-mobile-bar">
        {brand}
        <button type="button" aria-label="Open navigation" aria-haspopup="dialog"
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
