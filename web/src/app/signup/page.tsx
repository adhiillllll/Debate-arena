"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { isValidUsername, normalizeUsername } from "@/lib/arena-identity";
import { FiEye, FiEyeOff } from "react-icons/fi";
import { FcGoogle } from "react-icons/fc";
import { createClient } from "@/lib/supabase/client";
import UsernameField, { checkUsername } from "@/components/auth/username-field";

export default function SignupPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F7F7F5] p-4 text-slate-900 [color-scheme:light]">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <Link href="/" className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-slate-700 hover:text-slate-900"><span aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-[#18181B] text-[10px] text-white">DA</span>Debate Arena</Link>
        <Suspense fallback={<p role="status">Loading sign-up…</p>}>
          <SignupForm />
        </Suspense>
      </div>
    </main>
  );
}

function SignupForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [username, setUsername] = useState(() => {
    const requested = normalizeUsername(params.get("username"));
    return isValidUsername(requested) ? requested : "";
  });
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

    try {
      if (!await checkUsername(username)) {
        setMessage("That username is already taken. Choose another handle.");
        return;
      }
      const supabase = createClient();
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { username },
          emailRedirectTo: `${window.location.origin}/auth/confirm`,
        },
      });
      if (error) throw error;
      if (data.session) {
        router.replace("/");
        router.refresh();
        return;
      }
      setMessage("Check your email to confirm your account and claim your username.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not complete sign-up. Please try again.");
    } finally {
      setLoading(false);
    }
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
    <>
      <h1 className="mb-2 text-2xl font-bold text-slate-900">Create your Debate Arena account</h1>
      <p className="mb-6 text-sm text-slate-600">
        Sign up to participate in debates.
      </p>

      <form onSubmit={handleSignup} className="space-y-4">
        <div className="text-slate-700 [&_input]:rounded-lg [&_input]:border [&_input]:border-slate-300 [&_input]:bg-white [&_input]:py-2.5 [&_input]:pr-3.5 [&_input]:text-slate-900 [&_input::placeholder]:text-slate-400 [&_input:focus]:border-slate-900 [&_input:focus]:outline-none [&_.auth-muted]:text-slate-600 [&_.auth-error]:text-red-700">
          <UsernameField value={username} onChange={setUsername} disabled={loading || googleLoading} />
        </div>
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
          <label htmlFor="password" className="mb-1 block text-sm font-medium text-slate-700">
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
              className="w-full rounded-lg border border-slate-300 bg-white pr-11 pl-3.5 py-2.5 text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              placeholder="Create a password"
              aria-describedby={passwordError ? "password-requirements password-error" : "password-requirements"}
              aria-invalid={passwordError || undefined}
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
          <p id="password-requirements" className="mt-1 text-xs text-slate-600">Min. 8 characters with uppercase, lowercase, and a number</p>
          {passwordError && <p id="password-error" role="alert" className="mt-1 text-sm text-red-700">Password must meet the requirements above.</p>}
        </div>

        <button
          type="submit"
          disabled={loading || googleLoading}
          className="w-full rounded-lg bg-[#18181B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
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
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50"
      >
        <FcGoogle aria-hidden="true" size={20} />
        {googleLoading ? "Connecting to Google..." : "Continue with Google"}
      </button>

      {message && (
        <p className="mt-4 text-sm" role="status">
          {message}
        </p>
      )}
    </>
  );
}
