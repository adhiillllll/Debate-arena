"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import DashboardSidebar from "@/components/dashboard-sidebar";

type Peer = {
  id: string;
  name: string;
  username: string;
  rawUsername: string | null;
  status: "online" | "offline";
  inLiveDebate: boolean;
  debates: number;
  sharedDebates: number;
};

type HostedDebateOption = {
  id: string;
  title: string;
  status: string;
};

export default function FriendsPage() {
  const [peers, setPeers] = useState<Peer[]>([]);
  const [hostedDebates, setHostedDebates] = useState<HostedDebateOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedTab, setSelectedTab] = useState<"all" | "peers" | "online">(
    "all"
  );
  const [invitingPeerId, setInvitingPeerId] = useState<string | null>(null);
  const [selectedDebateId, setSelectedDebateId] = useState("");
  const [inviteRole, setInviteRole] = useState<"DEBATER" | "AUDIENCE">(
    "DEBATER"
  );
  const [sendingInvite, setSendingInvite] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadPeers() {
      try {
        const response = await fetch("/api/friends", { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error ?? "Failed to load community peers.");
        }
        if (!active) return;
        setPeers(Array.isArray(data.peers) ? data.peers : []);
        const hosted = Array.isArray(data.hostedDebates)
          ? data.hostedDebates
          : [];
        setHostedDebates(hosted);
        if (hosted.length > 0) {
          setSelectedDebateId((prev) => prev || hosted[0].id);
        }
        setError("");
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Could not load arena peers."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadPeers();

    return () => {
      active = false;
    };
  }, [refreshKey]);

  const refreshPeers = () => {
    setLoading(true);
    setError("");
    setRefreshKey((prev) => prev + 1);
  };

  const filteredPeers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return peers.filter((peer) => {
      const matchesSearch =
        !query ||
        peer.name.toLowerCase().includes(query) ||
        peer.username.toLowerCase().includes(query);

      const matchesTab =
        selectedTab === "all" ||
        (selectedTab === "peers" && peer.sharedDebates > 0) ||
        (selectedTab === "online" && peer.status === "online");

      return matchesSearch && matchesTab;
    });
  }, [peers, search, selectedTab]);

  const sendDirectInvite = async (peer: Peer) => {
    if (!selectedDebateId) return;
    setSendingInvite(true);
    setError("");
    setFeedback("");
    try {
      const response = await fetch("/api/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          debateId: selectedDebateId,
          targetUserId: peer.id,
          role: inviteRole,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Could not send invitation.");
      }
      setInvitingPeerId(null);
      setFeedback(`Sent ${inviteRole} invitation to ${peer.name}.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to send invitation."
      );
    } finally {
      setSendingInvite(false);
    }
  };

  const coDebatersCount = peers.filter((p) => p.sharedDebates > 0).length;

  return (
    <div className="dashboard-shell flex min-h-screen flex-col bg-[#F8F5EC] text-[#192F50] md:flex-row dark:bg-[#101D30] dark:text-[#F8F5EC] dark:[color-scheme:dark]">
      <DashboardSidebar />

      <main className="min-w-0 flex-1">
        <div className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">
          <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-sm font-medium text-[#9A7B43] dark:text-[#D9AD60]">
                SOCIAL
              </p>

              <h1 className="mt-2 text-3xl font-bold">Arena Peers</h1>

              <p className="mt-2 text-sm text-gray-600 dark:text-slate-300">
                Connect with co-debaters and registered community members to
                invite them to your debates.
              </p>
            </div>

            <button
              type="button"
              onClick={refreshPeers}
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

          {/* Summary */}
          <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#E7DFCF] bg-white p-5 dark:border-[#3B4C63] dark:bg-[#20334E]">
              <p className="text-sm text-gray-500 dark:text-slate-300">
                Registered Debaters
              </p>
              <p className="mt-2 text-3xl font-bold">
                {loading ? "—" : peers.length}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E7DFCF] bg-white p-5 dark:border-[#3B4C63] dark:bg-[#20334E]">
              <p className="text-sm text-gray-500 dark:text-slate-300">
                Co-Debated With You
              </p>
              <p className="mt-2 text-3xl font-bold">
                {loading ? "—" : coDebatersCount}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E7DFCF] bg-white p-5 dark:border-[#3B4C63] dark:bg-[#20334E]">
              <p className="text-sm text-gray-500 dark:text-slate-300">
                Recently Active
              </p>
              <p className="mt-2 text-3xl font-bold">
                {loading
                  ? "—"
                  : peers.filter((peer) => peer.status === "online").length}
              </p>
            </div>
          </div>

          {/* Search and tabs */}
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by display name or @username..."
              aria-label="Search arena peers"
              className="w-full rounded-xl border border-[#E7DFCF] bg-white px-4 py-3 outline-none focus:border-[#D9AD60] sm:max-w-md dark:border-[#3B4C63] dark:bg-[#20334E]"
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSelectedTab("all")}
                aria-pressed={selectedTab === "all"}
                className={`rounded-xl px-4 py-2 text-sm font-medium ${
                  selectedTab === "all"
                    ? "bg-[#192F50] text-white dark:bg-[#D9AD60] dark:text-[#101D30]"
                    : "border border-[#E7DFCF] bg-white dark:border-[#3B4C63] dark:bg-[#20334E]"
                }`}
              >
                All Members
              </button>

              <button
                type="button"
                onClick={() => setSelectedTab("peers")}
                aria-pressed={selectedTab === "peers"}
                className={`rounded-xl px-4 py-2 text-sm font-medium ${
                  selectedTab === "peers"
                    ? "bg-[#192F50] text-white dark:bg-[#D9AD60] dark:text-[#101D30]"
                    : "border border-[#E7DFCF] bg-white dark:border-[#3B4C63] dark:bg-[#20334E]"
                }`}
              >
                Co-Debaters ({coDebatersCount})
              </button>

              <button
                type="button"
                onClick={() => setSelectedTab("online")}
                aria-pressed={selectedTab === "online"}
                className={`rounded-xl px-4 py-2 text-sm font-medium ${
                  selectedTab === "online"
                    ? "bg-[#192F50] text-white dark:bg-[#D9AD60] dark:text-[#101D30]"
                    : "border border-[#E7DFCF] bg-white dark:border-[#3B4C63] dark:bg-[#20334E]"
                }`}
              >
                Active Now
              </button>
            </div>
          </div>

          {/* Peers list */}
          {loading ? (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="animate-pulse rounded-2xl border border-[#E7DFCF] bg-white p-5 dark:border-[#3B4C63] dark:bg-[#20334E]"
                >
                  <div className="h-12 w-48 rounded-xl bg-slate-200 dark:bg-[#304765]" />
                </div>
              ))}
            </div>
          ) : filteredPeers.length === 0 ? (
            <div className="rounded-2xl border border-[#E7DFCF] bg-white p-10 text-center dark:border-[#3B4C63] dark:bg-[#20334E]">
              <h2 className="font-semibold">No matching arena members</h2>
              <p className="mt-2 text-sm text-gray-500 dark:text-slate-300">
                Try clearing your search filter or create a debate to invite new
                participants.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {filteredPeers.map((peer) => {
                const initials =
                  peer.name
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((part) => part[0])
                    .join("")
                    .toUpperCase() || "U";
                const isInvitingThisPeer = invitingPeerId === peer.id;

                return (
                  <div
                    key={peer.id}
                    className="rounded-2xl border border-[#E7DFCF] bg-white p-5 dark:border-[#3B4C63] dark:bg-[#20334E]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-4">
                        <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#192F50] font-bold text-white">
                          {initials}

                          <span
                            className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white ${
                              peer.status === "online"
                                ? "bg-green-500"
                                : "bg-gray-400"
                            }`}
                          />
                        </div>

                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-semibold">{peer.name}</h2>
                            {peer.sharedDebates > 0 && (
                              <span className="rounded-full bg-[#F3EBDD] px-2.5 py-0.5 text-[11px] font-medium text-[#9B7435] dark:bg-[#2B3543] dark:text-[#D9AD60]">
                                {peer.sharedDebates} shared{" "}
                                {peer.sharedDebates === 1 ? "debate" : "debates"}
                              </span>
                            )}
                            {peer.inLiveDebate && (
                              <span className="rounded-full bg-[#E8EFED] px-2.5 py-0.5 text-[11px] font-medium text-[#5F9186] dark:bg-[#243F40] dark:text-[#9DC7BC]">
                                In Live Room
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-gray-500 dark:text-slate-300">
                            {peer.username}
                          </p>
                          <p className="mt-1 text-xs text-gray-500 dark:text-slate-300">
                            {peer.debates}{" "}
                            {peer.debates === 1 ? "debate" : "debates"}{" "}
                            participated
                          </p>
                        </div>
                      </div>

                      {hostedDebates.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setInvitingPeerId(
                              isInvitingThisPeer ? null : peer.id
                            );
                            setError("");
                            setFeedback("");
                          }}
                          className="rounded-xl bg-[#D9AD60] px-4 py-2 text-sm font-semibold text-[#192F50] transition hover:bg-[#C99A4C]"
                        >
                          {isInvitingThisPeer ? "Cancel" : "Invite to Debate"}
                        </button>
                      ) : (
                        <Link
                          href="/debates/create"
                          className="rounded-xl border border-[#E7DFCF] px-3.5 py-2 text-xs font-semibold transition hover:bg-gray-50 dark:border-[#3B4C63] dark:hover:bg-[#304765]"
                        >
                          Host Debate to Invite
                        </Link>
                      )}
                    </div>

                    {isInvitingThisPeer && hostedDebates.length > 0 && (
                      <div className="mt-4 flex flex-col gap-2 border-t border-[#E7DFCF] pt-4 sm:flex-row sm:items-center dark:border-[#3B4C63]">
                        <select
                          aria-label="Choose debate"
                          value={selectedDebateId}
                          onChange={(e) => setSelectedDebateId(e.target.value)}
                          className="min-w-0 flex-1 rounded-xl border border-[#D8DDE5] bg-[#FAFAF8] px-3 py-2 text-xs outline-none focus:border-[#D9AD60] dark:border-[#52637C] dark:bg-[#172940]"
                        >
                          {hostedDebates.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.title} ({d.status})
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label="Choose role"
                          value={inviteRole}
                          onChange={(e) =>
                            setInviteRole(
                              e.target.value as "DEBATER" | "AUDIENCE"
                            )
                          }
                          className="rounded-xl border border-[#D8DDE5] bg-[#FAFAF8] px-3 py-2 text-xs outline-none focus:border-[#D9AD60] dark:border-[#52637C] dark:bg-[#172940]"
                        >
                          <option value="DEBATER">Debater</option>
                          <option value="AUDIENCE">Audience</option>
                        </select>

                        <button
                          type="button"
                          disabled={sendingInvite}
                          onClick={() => void sendDirectInvite(peer)}
                          className="rounded-xl bg-[#192F50] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#304765] disabled:opacity-50 dark:bg-[#D9AD60] dark:text-[#101D30]"
                        >
                          {sendingInvite ? "Sending..." : "Send"}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}