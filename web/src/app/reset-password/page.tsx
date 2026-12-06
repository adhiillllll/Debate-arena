"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiEye, FiEyeOff } from "react-icons/fi";
import { createClient } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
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
      }
      setCheckingSession(false);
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

    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (error) {
      setErrorMessage(error.message);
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
    <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-8 dark:bg-slate-950">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 text-slate-900 shadow-sm [color-scheme:light]">
        {checkingSession ? (
          <div className="py-4 text-center">
            <h1 className="mb-2 text-2xl font-bold">Reset password</h1>
            <p className="text-sm text-slate-600">
              Verifying your recovery session...
            </p>
          </div>
        ) : !hasRecoverySession ? (
          <div>
            <h1 className="mb-2 text-2xl font-bold">
              Recovery link missing or expired
            </h1>
            <p className="mb-6 text-sm text-slate-600">
              Your password reset session is missing or has expired. Please
              request a new password reset email to continue.
            </p>

            <Link
              href="/forgot-password"
              className="block w-full rounded-md bg-black px-4 py-2 text-center text-white"
            >
              Request a new reset link
            </Link>

            <p className="mt-6 text-sm text-slate-600">
              <Link href="/login" className="font-medium text-slate-900 underline">
                Back to Sign In
              </Link>
            </p>
          </div>
        ) : (
          <div>
            <h1 className="mb-2 text-2xl font-bold">Set a new password</h1>
            <p className="mb-6 text-sm text-slate-600">
              Enter your new password below to regain access to Debate Arena.
            </p>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="new-password"
                  className="mb-1 block text-sm font-medium"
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
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:ring-1 focus:ring-slate-900 focus:outline-none pr-11"
                    placeholder="Your new password"
                    aria-describedby="password-requirements"
                  />
                  <button
                    type="button"
                    aria-controls="new-password"
                    aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                    onClick={() => setShowNewPassword(visible => !visible)}
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-slate-600 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-slate-900"
                  >
                    {showNewPassword ? <FiEyeOff aria-hidden="true" /> : <FiEye aria-hidden="true" />}
                  </button>
                </div>
                <p id="password-requirements" className="mt-1 text-xs text-slate-600">Min. 8 characters with uppercase, lowercase, and a number</p>
              </div>

              <div>
                <label
                  htmlFor="confirm-password"
                  className="mb-1 block text-sm font-medium"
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
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:ring-1 focus:ring-slate-900 focus:outline-none pr-11"
                    placeholder="Re-enter your new password"
                  />
                  <button
                    type="button"
                    aria-controls="confirm-password"
                    aria-label={showConfirmPassword ? "Hide confirmation password" : "Show confirmation password"}
                    onClick={() => setShowConfirmPassword(visible => !visible)}
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-slate-600 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-slate-900"
                  >
                    {showConfirmPassword ? <FiEyeOff aria-hidden="true" /> : <FiEye aria-hidden="true" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || Boolean(successMessage)}
                className="w-full rounded-md bg-black px-4 py-2 text-white disabled:opacity-50"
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
                  className="mt-2 inline-block font-medium underline"
                >
                  Continue to Debate Arena
                </Link>
              </div>
            )}

            <p className="mt-6 text-sm text-slate-600">
              <Link href="/login" className="font-medium text-slate-900 underline">
                Back to Sign In
              </Link>
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
