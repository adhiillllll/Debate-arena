"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import UsernameField from "@/components/auth/username-field";

export default function UsernameOnboarding() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function claimUsername(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/profile/username", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, fullName }),
      });
      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Could not save your username.");
      }
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your username. Please try again.");
      setSaving(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F7F7F5] p-4 text-slate-900 [color-scheme:light]">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <Link href="/" className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-slate-700 hover:text-slate-900"><span aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-[#18181B] text-[10px] text-white">DA</span>Debate Arena</Link>
        <h1 className="text-2xl font-bold text-slate-900">Claim your Arena username</h1>
        <p className="mt-2 mb-6 text-sm text-slate-600">Choose the handle people will see in debates and use to invite you.</p>
        <form onSubmit={claimUsername} className="space-y-4">
          <div className="text-slate-700 [&_input]:rounded-lg [&_input]:border [&_input]:border-slate-300 [&_input]:bg-white [&_input]:py-2.5 [&_input]:pr-3.5 [&_input]:text-slate-900 [&_input::placeholder]:text-slate-400 [&_input:focus]:border-slate-900 [&_input:focus]:outline-none [&_.auth-muted]:text-slate-600 [&_.auth-error]:text-red-700">
            <UsernameField value={username} onChange={setUsername} disabled={saving} />
          </div>
          <div>
            <label htmlFor="display-name" className="mb-1 block text-sm font-medium text-slate-700">Display name (optional)</label>
            <input id="display-name" autoComplete="name" maxLength={60} value={fullName}
              onChange={event => setFullName(event.target.value)} disabled={saving}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none" />
          </div>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button disabled={saving} className="w-full rounded-lg bg-[#18181B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50">
            {saving ? "Saving…" : "Continue to Debate Arena"}
          </button>
        </form>
      </div>
    </main>
  );
}
