import Link from "next/link";
import OpposayLogo from "@/components/opposay-logo";
import type { ReactNode } from "react";
import "./auth-surface.css";

export default function AuthSurface({ children }: { children: ReactNode }) {
  return (
    <main className="celestial-auth">
      <div className="celestial-auth-card">
        <Link href="/" className="mb-6 inline-flex text-[#F8F5EC]!"><OpposayLogo variant="full" /></Link>
        {children}
      </div>
    </main>
  );
}
