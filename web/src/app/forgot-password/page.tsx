"use client";

import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

function formatResetErrorMessage(error: {
  message: string;
  status?: number;
}): string {
  const lower = error.message.toLowerCase();
  if (
    error.status === 429 ||
    lower.includes("rate limit") ||
    lower.includes("too many") ||
    lower.includes("security purposes")
  ) {
    return "Too many password reset requests. Please wait a minute before trying again.";
  }

  return error.message;
}

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMessage("Please enter your email address.");
      return;
    }

    setLoading(true);
    setErrorMessage("");
    setSuccessMessage("");

    const supabase = createClient();

    const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
      redirectTo: `${window.location.origin}/auth/confirm?next=/reset-password`,
    });

    if (error) {
      setErrorMessage(formatResetErrorMessage(error));
      setLoading(false);
      return;
    }

    setSuccessMessage(
      "If an account exists for that email, a password reset link has been sent. Please check your inbox and spam folder."
    );
    setLoading(false);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F7F7F5] p-4 text-slate-900 [color-scheme:light]">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <Link href="/" className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-slate-700 hover:text-slate-900"><span aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-[#18181B] text-[10px] text-white">DA</span>Debate Arena</Link>
        <h1 className="mb-2 text-2xl font-bold text-slate-900">Reset your password</h1>

        <p className="mb-6 text-sm text-slate-600">
          Enter the email address associated with your Debate Arena account and
          we&apos;ll send you a reset link.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="mb-1 block text-sm font-medium text-slate-700">
              Email
            </label>

            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              placeholder="you@example.com"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-[#18181B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {loading ? "Sending reset link..." : "Send reset link"}
          </button>
        </form>

        {errorMessage && (
          <p
            className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            role="alert"
          >
            {errorMessage}
          </p>
        )}

        {successMessage && (
          <p
            className="mt-4 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800"
            role="status"
          >
            {successMessage}
          </p>
        )}

        <p className="mt-6 text-sm text-slate-600">
          Remembered your password?{" "}
          <Link href="/login" className="font-medium text-slate-800 underline">
            Back to Sign In
          </Link>
        </p>
      </div>
    </main>
  );
}
