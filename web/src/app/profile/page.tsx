"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import DashboardSidebar from "@/components/dashboard-sidebar";

type ProfileData = {
  id: string;
  displayName: string;
  username: string;
  email: string;
  location: string;
  bio: string;
  format: string;
  preferences: {
    invitations: boolean;
    reminders: boolean;
  };
};

type ProfileStats = {
  participatedCount: number;
  createdCount: number;
  claimsCheckedCount: number;
  votesCastCount: number;
};

const emptyProfile: ProfileData = {
  id: "",
  displayName: "",
  username: "",
  email: "",
  location: "",
  bio: "",
  format: "1 vs 1",
  preferences: { invitations: true, reminders: false },
};

const inputClass =
  "w-full rounded-xl border border-[#D8DDE5] bg-[#FAFAF8] p-3 text-sm outline-none focus:border-[#D9AD60] dark:border-[#52637C] dark:bg-[#172940]";
const secondaryButton =
  "rounded-xl border border-[#D8DDE5] px-5 py-3 text-sm font-semibold transition hover:bg-[#F8F5EC] dark:border-[#52637C] dark:hover:bg-[#304765]";

export default function ProfilePage() {
  const [profile, setProfile] = useState<ProfileData>(emptyProfile);
  const [draft, setDraft] = useState<ProfileData>(emptyProfile);
  const [stats, setStats] = useState<ProfileStats>({
    participatedCount: 0,
    createdCount: 0,
    claimsCheckedCount: 0,
    votesCastCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const nameInput = useRef<HTMLInputElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      try {
        const response = await fetch("/api/profile", { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error ?? "Failed to load profile.");
        }
        if (!active) return;
        setProfile(data.profile);
        setDraft(data.profile);
        setStats(data.statistics);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Could not load your profile."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadProfile();

    return () => {
      active = false;
    };
  }, []);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: draft.displayName.trim(),
          username: draft.username.trim(),
          location: draft.location.trim(),
          bio: draft.bio.trim(),
          format: draft.format,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to update profile.");
      }

      setProfile(data.profile);
      setDraft(data.profile);
      setEditing(false);
      setMessage("Profile saved to your account.");
      editButton.current?.focus();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save profile changes."
      );
    } finally {
      setSaving(false);
    }
  }

  async function togglePreference(key: "invitations" | "reminders") {
    const nextPrefs = {
      ...profile.preferences,
      [key]: !profile.preferences[key],
    };

    setProfile((current) => ({ ...current, preferences: nextPrefs }));
    setMessage("");
    setError("");

    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preferencesOnly: true,
          preferences: nextPrefs,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to update preference.");
      }
      setMessage("Notification preference saved.");
    } catch (err) {
      setProfile((current) => ({
        ...current,
        preferences: { ...current.preferences, [key]: !nextPrefs[key] },
      }));
      setError(
        err instanceof Error ? err.message : "Could not update preference."
      );
    }
  }

  const displayNameOrFallback = profile.displayName || "Debate User";
  const initials =
    displayNameOrFallback
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "DA";

  const statistics = [
    {
      label: "Debates participated",
      value: stats.participatedCount,
      hint: "Approved sessions",
    },
    {
      label: "Debates created",
      value: stats.createdCount,
      hint: "Moderated rooms",
    },
    {
      label: "Claims fact-checked",
      value: stats.claimsCheckedCount,
      hint: "Across your debates",
    },
    {
      label: "Votes cast",
      value: stats.votesCastCount,
      hint: "Audience polls",
    },
  ];

  return (
    <div className="dashboard-shell flex min-h-screen flex-col bg-[#F8F5EC] text-[#192F50] md:flex-row dark:bg-[#101D30] dark:text-[#F8F5EC] dark:[color-scheme:dark]">
      <DashboardSidebar />
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-7xl space-y-8">
          <header>
            <p className="text-sm font-medium text-[#B58A42] dark:text-[#D9AD60]">
              YOUR DEBATE IDENTITY
            </p>
            <h1 className="mt-2 text-3xl font-bold">Profile</h1>
            <p className="mt-2 text-slate-500 dark:text-slate-300">
              Your introduction to the arena, public handle, and verified debate
              activity.
            </p>
          </header>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <section
            aria-label="Profile summary"
            className="rounded-2xl border border-[#E5DFD2] bg-white p-5 sm:p-6 dark:border-[#3B4C63] dark:bg-[#20334E]"
          >
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <div
                aria-label={`Avatar placeholder for ${displayNameOrFallback}`}
                role="img"
                className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-[#192F50] text-2xl font-bold text-[#D9AD60]"
              >
                {loading ? "…" : initials}
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-2xl font-bold">
                  {loading ? "Loading profile..." : displayNameOrFallback}
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-300">
                  {profile.username
                    ? `@${profile.username}`
                    : "No @username set yet (add one so friends can invite you)"}
                </p>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  {profile.email}
                </p>
              </div>
              <button
                ref={editButton}
                type="button"
                disabled={loading}
                aria-controls="profile-details"
                onClick={() => {
                  setDraft(profile);
                  setEditing(true);
                  setMessage("");
                  setError("");
                  setTimeout(() => nameInput.current?.focus(), 0);
                }}
                className="shrink-0 rounded-xl bg-[#192F50] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#304765] disabled:opacity-50 dark:bg-[#D9AD60] dark:text-[#101D30]"
              >
                Edit Profile
              </button>
            </div>
          </section>

          <section
            aria-label="Debate statistics"
            className="grid grid-cols-2 gap-4 xl:grid-cols-4"
          >
            {statistics.map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl border border-[#E5DFD2] bg-white p-5 dark:border-[#3B4C63] dark:bg-[#20334E]"
              >
                <p className="text-sm text-slate-500 dark:text-slate-300">
                  {stat.label}
                </p>
                <p className="mt-3 text-3xl font-bold tabular-nums">
                  {loading ? "—" : stat.value}
                </p>
                <p className="mt-2 text-xs text-[#9B7435] dark:text-[#D9AD60]">
                  {stat.hint}
                </p>
              </div>
            ))}
          </section>

          <p
            role="status"
            className="text-sm font-medium text-[#5F7664] empty:hidden dark:text-[#9DC7BC]"
          >
            {message}
          </p>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <section
              id="profile-details"
              aria-labelledby="profile-details-heading"
              className="min-w-0 rounded-2xl border border-[#E5DFD2] bg-white p-5 sm:p-6 dark:border-[#3B4C63] dark:bg-[#20334E]"
            >
              <h2 id="profile-details-heading" className="text-xl font-bold">
                Basic information
              </h2>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-300">
                Set a unique username so moderators and peers can invite you to
                debates.
              </p>

              <form onSubmit={saveProfile} className="mt-6 space-y-5">
                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="profile-name"
                      className="mb-2 block text-sm font-semibold"
                    >
                      Display name
                    </label>
                    <input
                      ref={nameInput}
                      id="profile-name"
                      autoComplete="off"
                      value={editing ? draft.displayName : profile.displayName}
                      readOnly={!editing}
                      required
                      pattern=".*\S.*"
                      maxLength={60}
                      onChange={(event) =>
                        setDraft({ ...draft, displayName: event.target.value })
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="profile-username"
                      className="mb-2 block text-sm font-semibold"
                    >
                      Username
                    </label>
                    <input
                      id="profile-username"
                      autoComplete="off"
                      placeholder="e.g. rahul_menon"
                      value={editing ? draft.username : profile.username}
                      readOnly={!editing}
                      pattern="[A-Za-z0-9_]{3,30}"
                      title="Use 3–30 letters, numbers, or underscores."
                      onChange={(event) =>
                        setDraft({ ...draft, username: event.target.value })
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="profile-email"
                      className="mb-2 block text-sm font-semibold"
                    >
                      Email
                    </label>
                    <input
                      id="profile-email"
                      type="email"
                      value={profile.email}
                      readOnly
                      aria-describedby="profile-email-note"
                      className={`${inputClass} text-slate-500 dark:text-slate-300`}
                    />
                    <p
                      id="profile-email-note"
                      className="mt-2 text-xs text-slate-500 dark:text-slate-300"
                    >
                      Managed by your Supabase Auth login.
                    </p>
                  </div>
                  <div>
                    <label
                      htmlFor="profile-location"
                      className="mb-2 block text-sm font-semibold"
                    >
                      Location
                    </label>
                    <input
                      id="profile-location"
                      autoComplete="off"
                      placeholder="e.g. Kochi, India"
                      value={editing ? draft.location : profile.location}
                      readOnly={!editing}
                      maxLength={80}
                      onChange={(event) =>
                        setDraft({ ...draft, location: event.target.value })
                      }
                      className={inputClass}
                    />
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="profile-bio"
                    className="mb-2 block text-sm font-semibold"
                  >
                    About you
                  </label>
                  <textarea
                    id="profile-bio"
                    placeholder="Share your debate interests, languages, or areas of expertise..."
                    value={editing ? draft.bio : profile.bio}
                    readOnly={!editing}
                    maxLength={300}
                    rows={4}
                    onChange={(event) =>
                      setDraft({ ...draft, bio: event.target.value })
                    }
                    className={`${inputClass} resize-y`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="profile-format"
                    className="mb-2 block text-sm font-semibold"
                  >
                    Preferred debate format
                  </label>
                  {editing ? (
                    <select
                      id="profile-format"
                      value={draft.format}
                      onChange={(event) =>
                        setDraft({ ...draft, format: event.target.value })
                      }
                      className={inputClass}
                    >
                      <option value="1 vs 1">1 vs 1</option>
                      <option value="Team vs Team">Team vs Team</option>
                    </select>
                  ) : (
                    <input
                      id="profile-format"
                      readOnly
                      value={profile.format}
                      className={inputClass}
                    />
                  )}
                </div>
                {editing && (
                  <div className="flex flex-wrap justify-end gap-3 border-t border-[#E5DFD2] pt-5 dark:border-[#3B4C63]">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        setDraft(profile);
                        setEditing(false);
                        editButton.current?.focus();
                      }}
                      className={secondaryButton}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="rounded-xl bg-[#192F50] px-5 py-3 text-sm font-semibold text-white hover:bg-[#304765] disabled:opacity-50 dark:bg-[#D9AD60] dark:text-[#101D30]"
                    >
                      {saving ? "Saving..." : "Save profile"}
                    </button>
                  </div>
                )}
              </form>
            </section>

            <div className="min-w-0 space-y-6">
              <section
                aria-labelledby="account-settings-heading"
                className="rounded-2xl border border-[#E5DFD2] bg-white p-5 sm:p-6 dark:border-[#3B4C63] dark:bg-[#20334E]"
              >
                <h2
                  id="account-settings-heading"
                  className="text-xl font-bold"
                >
                  Account preferences
                </h2>
                <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-300">
                  Manage how you receive debate invitations and session updates.
                </p>
                <div className="mt-5 divide-y divide-[#E5DFD2] dark:divide-[#3B4C63]">
                  {(
                    [
                      {
                        key: "invitations",
                        title: "Debate invitations",
                        description:
                          "Allow moderators and peers to invite you to debate rooms.",
                      },
                      {
                        key: "reminders",
                        title: "Upcoming debates",
                        description:
                          "Highlight upcoming scheduled debates on your dashboard.",
                      },
                    ] as const
                  ).map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-4 py-4"
                    >
                      <div>
                        <p
                          id={`${item.key}-label`}
                          className="text-sm font-semibold"
                        >
                          {item.title}
                        </p>
                        <p
                          id={`${item.key}-description`}
                          className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-300"
                        >
                          {item.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={profile.preferences[item.key]}
                        aria-labelledby={`${item.key}-label`}
                        aria-describedby={`${item.key}-description`}
                        onClick={() => void togglePreference(item.key)}
                        className={`flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors ${
                          profile.preferences[item.key]
                            ? "bg-[#192F50] dark:bg-[#D9AD60]"
                            : "bg-slate-300 dark:bg-slate-600"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-5 w-5 rounded-full bg-white transition-transform ${
                            profile.preferences[item.key]
                              ? "translate-x-5"
                              : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
              <section className="rounded-2xl border border-[#E5DFD2] bg-[#F3EBDD] p-5 sm:p-6 dark:border-[#3B4C63] dark:bg-[#2B3543]">
                <h2 className="font-bold">Keep the conversation going</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
                  Find your next topic or revisit the debates you have taken
                  part in.
                </p>
                <div className="mt-4 flex flex-wrap gap-x-5 gap-y-3 text-sm font-semibold">
                  <Link href="/debates/discover" className="hover:underline">
                    Discover debates →
                  </Link>
                  <Link href="/debates" className="hover:underline">
                    My debates →
                  </Link>
                </div>
              </section>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}