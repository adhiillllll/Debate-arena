"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FiEye, FiEyeOff } from "react-icons/fi";
import { FcGoogle } from "react-icons/fc";
import { createClient } from "@/lib/supabase/client";

function OAuthError() {
  const searchParams = useSearchParams();
  if (searchParams.get("error") !== "oauth_failed") return null;
  return <p role="alert" className="mb-4 text-sm text-red-700">Google sign-in could not finish. Please try again.</p>;
}

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const router = useRouter();

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setLoading(true);
    setMessage("");

    const supabase = createClient();

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      setMessage(error.message);
      setLoading(false);
      return;
    }

    router.push("/");
    router.refresh();
  }

  async function handleGoogle() {
    setGoogleLoading(true);
    setMessage("");
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
      if (!error) return;
      setMessage(error.message);
    } catch {
      setMessage("Google sign-in could not start. Please try again.");
    }
    setGoogleLoading(false);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F7F7F5] p-4 text-slate-900 [color-scheme:light]">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <Link href="/" className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-slate-700 hover:text-slate-900"><span aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-[#18181B] text-[10px] text-white">DA</span>Debate Arena</Link>
        <h1 className="mb-2 text-2xl font-bold text-slate-900">Welcome back</h1>

        <p className="mb-6 text-sm text-slate-600">
          Sign in to your Debate Arena account.
        </p>

        <Suspense fallback={null}><OAuthError /></Suspense>

        <form onSubmit={handleLogin} className="space-y-4">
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

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label htmlFor="password" className="block text-sm font-medium text-slate-700">
                Password
              </label>

              <Link
                href="/forgot-password"
                className="text-sm font-medium text-slate-600 underline"
              >
                Forgot password?
              </Link>
            </div>

            <div className="relative">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white pr-11 pl-3.5 py-2.5 text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                placeholder="Your password"
              />
              <button
                type="button"
                aria-controls="password"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword(visible => !visible)}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-slate-600 hover:text-slate-900 focus-visible:outline-2"
              >
                {showPassword ? <FiEyeOff aria-hidden="true" /> : <FiEye aria-hidden="true" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || googleLoading}
            className="w-full rounded-lg bg-[#18181B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <div className="my-5 flex items-center gap-3 text-sm text-slate-600">
          <span aria-hidden="true" className="h-px flex-1 bg-slate-200" />
          or
          <span aria-hidden="true" className="h-px flex-1 bg-slate-200" />
        </div>
        <button
          type="button"
          disabled={loading || googleLoading}
          onClick={handleGoogle}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50"
        >
          <FcGoogle aria-hidden="true" size={20} />
          {googleLoading ? "Connecting to Google..." : "Continue with Google"}
        </button>

        {message && (
          <p className="mt-4 text-sm text-red-700" role="alert">
            {message}
          </p>
        )}

        <p className="mt-6 text-sm text-slate-600">
          Don&apos;t have an account?{" "}
          <Link href="/signup" className="font-medium text-slate-800 underline">
            Sign up
          </Link>
        </p>
      </div>
    </main>
  );
}
