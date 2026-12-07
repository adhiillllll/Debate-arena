"use client";

import { useEffect, useState } from "react";
import { isValidUsername, normalizeUsername, usernameHint, usernamePattern } from "@/lib/arena-identity";

export async function checkUsername(username: string, signal?: AbortSignal, allowOwn = false) {
  const query = new URLSearchParams({ username });
  if (allowOwn) query.set("scope", "self");
  const response = await fetch(`/api/profile/username-check?${query}`, { cache: "no-store", signal });
  if (!response.ok) throw new Error("Could not check availability. Please try again.");
  const data = await response.json();
  return data.available === true;
}

export default function UsernameField({ value, onChange, disabled, allowOwn = false }: {
  value: string;
  onChange: (username: string) => void;
  disabled: boolean;
  allowOwn?: boolean;
}) {
  const [result, setResult] = useState<{ username: string; message: string; taken?: boolean } | null>(null);
  const valid = isValidUsername(value);
  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const available = await checkUsername(value, controller.signal, allowOwn);
        if (!controller.signal.aborted) setResult({
          username: value, taken: !available,
          message: available ? "Username available." : "That username is already taken.",
        });
      } catch {
        if (!controller.signal.aborted) setResult({ username: value, message: "Availability check failed. Submit to try again." });
      }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [valid, value, allowOwn]);

  const current = result?.username === value ? result : null;
  const invalid = Boolean(value && (!valid || current?.taken));
  return (
    <div>
      <label htmlFor="arena-username" className="mb-1 block text-sm font-medium">Opposay Username (@handle)</label>
      <div className="relative">
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 flex items-center auth-muted">@</span>
        <input id="arena-username" autoComplete="username" autoCapitalize="none" spellCheck={false}
          value={value} onChange={event => onChange(normalizeUsername(event.target.value))}
          required disabled={disabled} pattern={usernamePattern} maxLength={20} title={usernameHint}
          aria-invalid={invalid} aria-describedby="arena-username-feedback" placeholder="your_handle"
          className="w-full rounded-md py-2 pr-3 pl-8" />
      </div>
      <p id="arena-username-feedback" aria-live="polite" className={`mt-1 text-xs ${invalid ? "auth-error" : "auth-muted"}`}>
        {valid ? current?.message ?? "Checking availability…" : usernameHint}
      </p>
    </div>
  );
}
