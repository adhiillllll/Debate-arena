import Link from "next/link";
import type { ReactNode } from "react";
import "./auth-surface.css";

export default function AuthSurface({ children }: { children: ReactNode }) {
  return (
    <main className="celestial-auth">
      <div className="celestial-auth-card">
        <Link href="/" className="celestial-auth-brand"><span aria-hidden="true">DA</span> Debate Arena</Link>
        {children}
      </div>
    </main>
  );
}
