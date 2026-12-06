export const usernamePattern = "^[a-z0-9_]{3,20}$";
export const usernameHint = "Use 3–20 letters, numbers, or underscores.";

export function normalizeUsername(value: unknown) {
  return typeof value === "string" ? value.toLowerCase() : "";
}

export function isValidUsername(value: string) {
  return new RegExp(usernamePattern).test(value);
}

// Existing profiles may have handles created under the former 30-character limit.
export function publicUsername(value?: string | null) {
  return value && /^[a-z0-9_]{3,30}$/i.test(value) ? value : null;
}

export function safeFullName(value: unknown) {
  if (typeof value !== "string" || /\S@\S/.test(value)) return null;
  return value.trim() || null;
}

export function arenaName(profile: { username?: string | null; displayName?: string | null } | null, fallback: string) {
  const handle = publicUsername(profile?.username);
  return handle ?? safeFullName(profile?.displayName) ?? fallback;
}
