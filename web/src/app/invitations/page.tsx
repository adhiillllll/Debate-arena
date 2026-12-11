"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import DashboardSidebar from "@/components/dashboard-sidebar";
import DebateJoinRequests, { type DebateJoinRequest } from "@/components/debate-join-requests";

type Invitation = {
  id: string;
  debateId: string;
  debateTitle: string;
  debateStatus: string;
  from: string;
  fromUsername: string | null;
  category: string;
  format: string;
  role: string;
  date: string;
  status: "pending" | "accepted" | "declined";
};

type HostedDebateOption = {
  id: string;
  title: string;
  category: string | null;
  status: string;
};

export default function InvitationsPage() {
  const router = useRouter();
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [joinRequests, setJoinRequests] = useState<DebateJoinRequest[]>([]);
  const [hostedDebates, setHostedDebates] = useState<HostedDebateOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<
    "all" | "pending" | "accepted" | "declined"
  >("all");
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  // Invite sender state
  const [selectedDebateId, setSelectedDebateId] = useState("");
  const [targetUsername, setTargetUsername] = useState("");
  const [inviteRole, setInviteRole] = useState<"DEBATER" | "AUDIENCE">(
    "DEBATER"
  );
  const [sendingInvite, setSendingInvite] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let loading = false;

    async function loadInvitations() {
      if (loading) return;
      loading = true;
      try {
        const response = await fetch("/api/invitations", { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error ?? "Failed to load invitations.");
        }
        if (controller.signal.aborted) return;
        setInvitations(data.incomingInvites);
        setJoinRequests(data.joinRequests);
        const hosted = Array.isArray(data.hostedDebates)
          ? data.hostedDebates
          : [];
        setHostedDebates(hosted);
        if (hosted.length > 0) {
          setSelectedDebateId((prev) => prev || hosted[0].id);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error ? err.message : "Could not load invitations."
          );
        }
      } finally {
        loading = false;
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadInvitations();
    const timer = setInterval(loadInvitations, 10_000);
    window.addEventListener("focus", loadInvitations);

    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("focus", loadInvitations);
    };
  }, [refreshKey]);

  const refreshInvitations = () => {
    setLoading(true);
    setError("");
    setRefreshKey((prev) => prev + 1);
  };

  const updateInvitation = async (
    id: string,
    action: "ACCEPT" | "DECLINE"
  ) => {
    if (updatingId) return;
    setUpdatingId(id);
    setError("");
    setFeedback("");
    try {
      const response = await fetch("/api/invitations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invitationId: id, action }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to update invitation.");
      }

      const status = data.status === "APPROVED" ? "accepted" : "declined";
      setInvitations((current) =>
        current.map((invitation) =>
          invitation.id === id
            ? { ...invitation, status, role: data.assignedRole ?? invitation.role }
            : invitation
        )
      );
      window.dispatchEvent(new Event("invitations-changed"));
      if (status === "accepted") {
        router.push(`/debates/${data.debateId}/${data.assignedRole === "AUDIENCE" ? "live" : "precheck"}`);
      } else {
        setFeedback("Invitation declined.");
        setRefreshKey(current => current + 1);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not update invitation."
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const handleSendInvite = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedDebateId || !targetUsername.trim()) return;

    setSendingInvite(true);
    setError("");
    setFeedback("");
    try {
      const response = await fetch("/api/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          debateId: selectedDebateId,
          targetUsername: targetUsername.trim(),
          role: inviteRole,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Could not send invitation.");
      }

      setTargetUsername("");
      setFeedback(`Invitation sent to ${data.inviteeName} (${inviteRole}).`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not send invitation."
      );
    } finally {
      setSendingInvite(false);
    }
  };

  const filteredInvitations = invitations.filter((invitation) => {
    if (activeTab === "all") return true;
    return invitation.status === activeTab;
  });

  const pendingCount = invitations.filter(
    (invitation) => invitation.status === "pending"
  ).length;

  return (
    <div className="dashboard-shell flex min-h-screen flex-col md:flex-row dark:[color-scheme:dark]">
      <DashboardSidebar />

      <main className="min-w-0 flex-1">
        <div className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">
          {/* Header */}
          <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-sm font-medium text-[#9A7B43] dark:text-[#D9AD60]">
                SOCIAL
              </p>

              <h1 className="mt-2 text-3xl font-bold">Invitations</h1>

              <p className="mt-2 text-sm text-gray-600 dark:text-slate-300">
                Respond to debate invitations and invite debaters to your
                moderated rooms.
              </p>
            </div>

            <button
              type="button"
              onClick={refreshInvitations}
              disabled={loading}
              className="self-start rounded-xl border border-[#E7DFCF] bg-white px-4 py-2.5 text-sm font-semibold transition hover:bg-gray-50 disabled:opacity-50 sm:self-auto dark:border-[#3B4C63] dark:bg-[#20334E] dark:hover:bg-[#304765]"
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-6 rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
            >
              {error}
            </div>
          )}

          {feedback && (
            <div
              role="status"
              className="mb-6 rounded-2xl border border-[#D9AD60] bg-[#F3EBDD] p-4 text-sm font-medium text-[#192F50] dark:bg-[#2B3543] dark:text-[#F8F5EC]"
            >
              {feedback}
            </div>
          )}

          {!loading && <DebateJoinRequests requests={joinRequests} onResolved={id => {
            setJoinRequests(current => current.filter(request => request.id !== id));
            setRefreshKey(current => current + 1);
          }} />}

          {/* Summary */}
          <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="shell-glass p-5">
              <p className="text-sm text-gray-500 dark:text-slate-300">
                Total Invitations
              </p>
              <p className="mt-2 text-3xl font-bold">
                {loading ? "—" : invitations.length}
              </p>
            </div>

            <div className="shell-glass p-5">
              <p className="text-sm text-gray-500 dark:text-slate-300">
                Pending Invitations
              </p>
              <p className="mt-2 text-3xl font-bold">
                {loading ? "—" : pendingCount}
              </p>
            </div>
          </div>

          {/* Send Debate Invitation (for moderators with active rooms) */}
          {hostedDebates.length > 0 && (
            <section className="shell-glass mb-8 p-5">
              <h2 className="text-base font-bold">Invite a Debater by @username</h2>
              <p className="mt-1 text-xs text-gray-500 dark:text-slate-300">
                Send a direct room invitation to any registered user who has set
                their @username.
              </p>

              <form
                onSubmit={handleSendInvite}
                className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_150px_auto]"
              >
                <select
                  aria-label="Select debate"
                  value={selectedDebateId}
                  onChange={(e) => setSelectedDebateId(e.target.value)}
                  className="rounded-xl border border-[#D8DDE5] bg-[#FAFAF8] px-3.5 py-2.5 text-sm outline-none focus:border-[#D9AD60] dark:border-[#52637C] dark:bg-[#172940]"
                >
                  {hostedDebates.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title} ({d.status})
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  required
                  value={targetUsername}
                  onChange={(e) => setTargetUsername(e.target.value)}
                  placeholder="Enter @username..."
                  aria-label="Invitee username"
                  className="rounded-xl border border-[#D8DDE5] bg-[#FAFAF8] px-3.5 py-2.5 text-sm outline-none focus:border-[#D9AD60] dark:border-[#52637C] dark:bg-[#172940]"
                />

                <select
                  aria-label="Role"
                  value={inviteRole}
                  onChange={(e) =>
                    setInviteRole(e.target.value as "DEBATER" | "AUDIENCE")
                  }
                  className="rounded-xl border border-[#D8DDE5] bg-[#FAFAF8] px-3.5 py-2.5 text-sm outline-none focus:border-[#D9AD60] dark:border-[#52637C] dark:bg-[#172940]"
                >
                  <option value="DEBATER">Debater</option>
                  <option value="AUDIENCE">Audience</option>
                </select>

                <button
                  type="submit"
                  disabled={sendingInvite}
                  className="rounded-xl bg-[#192F50] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#304765] disabled:opacity-50 dark:bg-[#D9AD60] dark:text-[#101D30]"
                >
                  {sendingInvite ? "Sending..." : "Send Invite"}
                </button>
              </form>
            </section>
          )}

          {/* Tabs */}
          <div className="mb-6 flex flex-wrap gap-2">
            {(["all", "pending", "accepted", "declined"] as const).map(
              (tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  aria-pressed={activeTab === tab}
                  className={`rounded-xl px-4 py-2 text-sm font-medium capitalize transition ${
                    activeTab === tab
                      ? "bg-[#192F50] text-white dark:bg-[#D9AD60] dark:text-[#101D30]"
                      : "border border-[#E7DFCF] bg-white hover:bg-gray-50 dark:border-[#3B4C63] dark:bg-[#20334E] dark:hover:bg-[#304765]"
                  }`}
                >
                  {tab === "all" ? "All Invitations" : tab}
                </button>
              )
            )}
          </div>

          {/* Invitation cards */}
          {loading ? (
            <div className="space-y-4">
              {[1, 2].map((n) => (
                <div
                  key={n}
                  className="shell-glass animate-pulse p-6"
                >
                  <div className="h-5 w-40 rounded bg-slate-200 dark:bg-[#304765]" />
                  <div className="mt-3 h-6 w-2/3 rounded bg-slate-200 dark:bg-[#304765]" />
                </div>
              ))}
            </div>
          ) : filteredInvitations.length === 0 ? (
            <div className="shell-glass p-10 text-center">
              <h2 className="font-semibold">
                No {activeTab === "all" ? "" : activeTab} invitations
              </h2>

              <p className="mt-2 text-sm text-gray-500 dark:text-slate-300">
                Invitations from debate moderators will appear here. Make sure
                your @username is configured on your{" "}
                <Link
                  href="/profile"
                  className="font-semibold text-[#B58A42] hover:underline dark:text-[#D9AD60]"
                >
                  Profile
                </Link>
                .
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredInvitations.map((invitation) => (
                <div
                  key={invitation.id}
                  className="shell-glass p-5 md:p-6"
                >
                  <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <div className="mb-3 flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-[#F2E8D4] px-3 py-1 text-xs font-medium text-[#9A7B43] dark:bg-[#2B3543] dark:text-[#D9AD60]">
                          {invitation.category}
                        </span>

                        <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600 dark:bg-[#2B405C] dark:text-slate-300">
                          {invitation.format} · {invitation.role}
                        </span>

                        <span
                          className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${
                            invitation.status === "pending"
                              ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                              : invitation.status === "accepted"
                              ? "bg-green-100 text-green-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                              : "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300"
                          }`}
                        >
                          {invitation.status}
                        </span>
                      </div>

                      <h2 className="text-lg font-bold">
                        {invitation.debateTitle}
                      </h2>

                      <p className="mt-2 text-sm text-gray-600 dark:text-slate-300">
                        Invited by{" "}
                        <span className="font-semibold text-[#192F50] dark:text-[#F8F5EC]">
                          {invitation.from}
                        </span>
                        {invitation.fromUsername && (
                          <span className="ml-1 text-xs text-gray-400">
                            (@{invitation.fromUsername})
                          </span>
                        )}
                      </p>

                      <p className="mt-1 text-xs text-gray-500 dark:text-slate-300">
                        {new Date(invitation.date).toLocaleDateString("en-IN", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </p>
                    </div>

                    {invitation.status === "pending" ? (
                      <div className="flex shrink-0 flex-wrap gap-3">
                        <button
                          type="button"
                          disabled={updatingId !== null}
                          onClick={() =>
                            void updateInvitation(invitation.id, "ACCEPT")
                          }
                          className="rounded-xl bg-[#D9AD60] px-5 py-2.5 text-sm font-semibold text-[#192F50] transition hover:bg-[#C99A4C] disabled:opacity-50"
                        >
                          Accept
                        </button>

                        <button
                          type="button"
                          disabled={updatingId !== null}
                          onClick={() =>
                            void updateInvitation(invitation.id, "DECLINE")
                          }
                          className="rounded-xl border border-[#E7DFCF] px-5 py-2.5 text-sm font-medium text-gray-600 transition hover:bg-gray-100 disabled:opacity-50 dark:border-[#3B4C63] dark:text-slate-300 dark:hover:bg-[#304765]"
                        >
                          Decline
                        </button>
                      </div>
                    ) : invitation.status === "accepted" ? (
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <Link
                          href={`/debates/${invitation.debateId}/${invitation.role === "AUDIENCE" ? "live" : "precheck"}`}
                          className="rounded-xl border border-[#D8DDE5] px-4 py-2 text-xs font-semibold transition hover:bg-[#F8F5EC] dark:border-[#52637C] dark:hover:bg-[#304765]"
                        >
                          {invitation.role === "AUDIENCE" ? "Enter Live Arena →" : "Topic Brief & Precheck →"}
                        </Link>
                      </div>
                    ) : (
                      <p className="text-sm font-medium capitalize text-gray-500 dark:text-slate-300">
                        Declined
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
