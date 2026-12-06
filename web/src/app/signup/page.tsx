
"use client";

import { useState } from "react";
import { FiEye, FiEyeOff } from "react-icons/fi";
import { FcGoogle } from "react-icons/fc";
import { createClient } from "@/lib/supabase/client";

export default function SignupPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [passwordError, setPasswordError] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSignup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setMessage("");
    const invalidPassword = !password || password.length < 8 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password);
    setPasswordError(invalidPassword);
    if (invalidPassword) return;

    setLoading(true);

    const supabase = createClient();

    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/confirm`,
      },
    });

    if (error) {
      setMessage(error.message);
    } else {
      setMessage("Signup successful! Check your email to confirm your account.");
    }

    setLoading(false);
  }

  async function handleGoogle() {
    setPasswordError(false);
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
    <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-8 dark:bg-slate-950">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 text-slate-900 shadow-sm [color-scheme:light]">
        <h1 className="mb-2 text-2xl font-bold">Create your Debate Arena account</h1>
        <p className="mb-6 text-sm text-slate-600">
          Sign up to participate in debates.
        </p>

        <form onSubmit={handleSignup} className="space-y-4">
          <div>
            <label htmlFor="email" className="mb-1 block text-sm font-medium">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:ring-1 focus:ring-slate-900 focus:outline-none"
              placeholder="you@example.com"
            />
          </div>

          <div>
            <label htmlFor="password" className="mb-1 block text-sm font-medium">
              Password
            </label>
            <div className="relative">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:ring-1 focus:ring-slate-900 focus:outline-none pr-11"
                placeholder="Create a password"
                aria-describedby={passwordError ? "password-requirements password-error" : "password-requirements"}
                aria-invalid={passwordError || undefined}
              />
              <button
                type="button"
                aria-controls="password"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword(visible => !visible)}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-slate-600 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-slate-900"
              >
                {showPassword ? <FiEyeOff aria-hidden="true" /> : <FiEye aria-hidden="true" />}
              </button>
            </div>
            <p id="password-requirements" className="mt-1 text-xs text-slate-600">Min. 8 characters with uppercase, lowercase, and a number</p>
            {passwordError && <p id="password-error" role="alert" className="mt-1 text-sm text-red-700">Password must meet the requirements above.</p>}
          </div>

          <button
            type="submit"
            disabled={loading || googleLoading}
            className="w-full rounded-md bg-black px-4 py-2 text-white disabled:opacity-50"
          >
            {loading ? "Creating account..." : "Sign up"}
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
          className="flex w-full items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 font-medium text-slate-900 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:opacity-50"
        >
          <FcGoogle aria-hidden="true" size={20} />
          {googleLoading ? "Connecting to Google..." : "Continue with Google"}
        </button>

        {message && (
          <p className="mt-4 text-sm" role="status">
            {message}
          </p>
        )}
      </div>
    </main>
  );
}
