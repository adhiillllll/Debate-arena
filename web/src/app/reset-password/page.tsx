"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiEye, FiEyeOff } from "react-icons/fi";
import { createClient } from "@/lib/supabase/client";
import UsernameField, { checkUsername } from "@/components/auth/username-field";

export default function ResetPasswordPage() {
  const [username, setUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [checkingSession, setCheckingSession] = useState(true);
  const [hasRecoverySession, setHasRecoverySession] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const router = useRouter();

  useEffect(() => {
    let active = true;
    const supabase = createClient();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY" || (event === "SIGNED_IN" && session)) {
        setHasRecoverySession(true);
        setCheckingSession(false);
      }
    });

    async function checkSession() {
      const { data, error } = await supabase.auth.getUser();
      if (!active) return;

      if (!error && data.user) {
        setHasRecoverySession(true);
        try {
          const response = await fetch("/api/profile/username-check?scope=self", { cache: "no-store" });
          if (response.ok) {
            const profile = await response.json();
            if (active) setUsername(current => current || profile.username || "");
          }
        } catch {
          // The user can still enter their handle if prefill is unavailable.
        }
      }
      if (active) setCheckingSession(false);
    }

    void checkSession();

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");

    if (!newPassword || newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setErrorMessage("Use at least 8 characters, including an uppercase letter, a lowercase letter, and a number.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage("Passwords do not match.");
      return;
    }

    setLoading(true);
    const supabase = createClient();

    let handleSaved = false;
    try {
      if (!await checkUsername(username, undefined, true)) throw new Error("That username is already taken.");
      const response = await fetch("/api/profile/username", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username }),
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error ?? "Could not save your username.");
      }
      handleSaved = true;
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Please try again.";
      setErrorMessage(handleSaved ? `Your username is saved. Password update failed. ${message}` : message);
      setLoading(false);
      return;
    }

    setSuccessMessage(
      "Your password has been updated successfully. Redirecting to Debate Arena..."
    );
    setLoading(false);

    setTimeout(() => {
      router.push("/");
      router.refresh();
    }, 1500);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F7F7F5] p-4 text-slate-900 [color-scheme:light]">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <Link href="/" className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-slate-700 hover:text-slate-900"><span aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-[#18181B] text-[10px] text-white">DA</span>Debate Arena</Link>
        {checkingSession ? (
          <div className="py-4 text-center">
            <h1 className="mb-2 text-2xl font-bold text-slate-900">Reset password</h1>
            <p className="text-sm text-slate-600">
              Verifying your recovery session...
            </p>
          </div>
        ) : !hasRecoverySession ? (
          <div>
            <h1 className="mb-2 text-2xl font-bold text-slate-900">
              Recovery link missing or expired
            </h1>
            <p className="mb-6 text-sm text-slate-600">
              Your password reset session is missing or has expired. Please
              request a new password reset email to continue.
            </p>

            <Link
              href="/forgot-password"
              className="block w-full rounded-lg bg-[#18181B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 text-center"
            >
              Request a new reset link
            </Link>

            <p className="mt-6 text-sm text-slate-600">
              <Link href="/login" className="font-medium text-slate-800 underline">
                Back to Sign In
              </Link>
            </p>
          </div>
        ) : (
          <div>
            <h1 className="mb-2 text-2xl font-bold text-slate-900">Set a new password</h1>
            <p className="mb-6 text-sm text-slate-600">
              Enter your new password below to regain access to Debate Arena.
            </p>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="text-slate-700 [&_input]:rounded-lg [&_input]:border [&_input]:border-slate-300 [&_input]:bg-white [&_input]:py-2.5 [&_input]:pr-3.5 [&_input]:text-slate-900 [&_input::placeholder]:text-slate-400 [&_input:focus]:border-slate-900 [&_input:focus]:outline-none [&_.auth-muted]:text-slate-600 [&_.auth-error]:text-red-700">
                <UsernameField value={username} onChange={setUsername} allowOwn disabled={loading || Boolean(successMessage)} />
              </div>
              <div>
                <label
                  htmlFor="new-password"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  New password
                </label>

                <div className="relative">
                  <input
                    id="new-password"
                    type={showNewPassword ? "text" : "password"}
                    required
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white pr-11 pl-3.5 py-2.5 text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                    placeholder="Your new password"
                    aria-describedby="password-requirements"
                  />
                  <button
                    type="button"
                    aria-controls="new-password"
                    aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                    onClick={() => setShowNewPassword(visible => !visible)}
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-slate-600 hover:text-slate-900 focus-visible:outline-2"
                  >
                    {showNewPassword ? <FiEyeOff aria-hidden="true" /> : <FiEye aria-hidden="true" />}
                  </button>
                </div>
                <p id="password-requirements" className="mt-1 text-xs text-slate-600">Min. 8 characters with uppercase, lowercase, and a number</p>
              </div>

              <div>
                <label
                  htmlFor="confirm-password"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Confirm new password
                </label>

                <div className="relative">
                  <input
                    id="confirm-password"
                    type={showConfirmPassword ? "text" : "password"}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white pr-11 pl-3.5 py-2.5 text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                    placeholder="Re-enter your new password"
                  />
                  <button
                    type="button"
                    aria-controls="confirm-password"
                    aria-label={showConfirmPassword ? "Hide confirmation password" : "Show confirmation password"}
                    onClick={() => setShowConfirmPassword(visible => !visible)}
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-slate-600 hover:text-slate-900 focus-visible:outline-2"
                  >
                    {showConfirmPassword ? <FiEyeOff aria-hidden="true" /> : <FiEye aria-hidden="true" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || Boolean(successMessage)}
                className="w-full rounded-lg bg-[#18181B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {loading ? "Updating password..." : "Update password"}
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
              <div
                className="mt-4 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800"
                role="status"
              >
                <p>{successMessage}</p>
                <Link
                  href="/"
                  className="mt-2 inline-block font-medium text-slate-800 underline"
                >
                  Continue to Debate Arena
                </Link>
              </div>
            )}

            <p className="mt-6 text-sm text-slate-600">
              <Link href="/login" className="font-medium text-slate-800 underline">
                Back to Sign In
              </Link>
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
