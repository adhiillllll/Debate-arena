"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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

    if (newPassword.length < 6) {
      setErrorMessage("Password must be at least 6 characters long.");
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
    <main className="flex min-h-screen items-center justify-center bg-gray-100 px-4">
      <div className="w-full max-w-md rounded-xl bg-white p-8 shadow">
        {checkingSession ? (
          <div className="py-4 text-center">
            <h1 className="mb-2 text-2xl font-bold">Reset password</h1>
            <p className="text-sm text-gray-600">
              Verifying your recovery session...
            </p>
          </div>
        ) : !hasRecoverySession ? (
          <div>
            <h1 className="mb-2 text-2xl font-bold">
              Recovery link missing or expired
            </h1>
            <p className="mb-6 text-sm text-gray-600">
              Your password reset session is missing or has expired. Please
              request a new password reset email to continue.
            </p>

            <Link
              href="/forgot-password"
              className="block w-full rounded-md bg-black px-4 py-2 text-center text-white"
            >
              Request a new reset link
            </Link>

            <p className="mt-6 text-sm text-gray-600">
              <Link href="/login" className="font-medium text-black underline">
                Back to Sign In
              </Link>
            </p>
          </div>
        ) : (
          <div>
            <h1 className="mb-2 text-2xl font-bold">Set a new password</h1>
            <p className="mb-6 text-sm text-gray-600">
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
                    minLength={6}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    className="w-full rounded-md border border-gray-300 px-3 py-2 pr-16"
                    placeholder="At least 6 characters"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label={
                      showNewPassword ? "Hide new password" : "Show new password"
                    }
                    className="absolute inset-y-0 right-2 flex items-center px-2 text-xs font-medium text-gray-600 hover:text-black"
                  >
                    {showNewPassword ? "Hide" : "Show"}
                  </button>
                </div>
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
                    minLength={6}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    className="w-full rounded-md border border-gray-300 px-3 py-2 pr-16"
                    placeholder="Re-enter your new password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={
                      showConfirmPassword
                        ? "Hide confirmation password"
                        : "Show confirmation password"
                    }
                    className="absolute inset-y-0 right-2 flex items-center px-2 text-xs font-medium text-gray-600 hover:text-black"
                  >
                    {showConfirmPassword ? "Hide" : "Show"}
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

            <p className="mt-6 text-sm text-gray-600">
              <Link href="/login" className="font-medium text-black underline">
                Back to Sign In
              </Link>
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
