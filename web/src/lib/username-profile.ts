import type { User } from "@supabase/supabase-js";
import { prisma } from "@/lib/prisma";
import { isValidUsername, normalizeUsername, publicUsername, safeFullName } from "@/lib/arena-identity";

export async function usernameAvailable(username: string, userId?: string) {
  // Compare literal handles, including underscores, against older mixed-case rows.
  const owners = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM profiles WHERE lower(username) = ${username}
  `;
  return owners.every(owner => owner.id === userId);
}

export function isUniqueConflict(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

export async function needsUsernameSetup(user: User, provider = user.app_metadata.provider) {
  const emailSignup = provider === "email";
  const username = normalizeUsername(user.user_metadata.username);
  const requiresHandle = !emailSignup || Boolean(username);
  const lookup = { where: { id: user.id }, select: { username: true } } as const;
  let profile = await prisma.user.findUnique(lookup);
  if (!profile) {
    await prisma.user.createMany({
      data: {
        id: user.id,
        username: requiresHandle ? `pending:${user.id}` : null,
        displayName: safeFullName(user.user_metadata.full_name)?.slice(0, 60),
      },
      skipDuplicates: true,
    });
    profile = await prisma.user.findUniqueOrThrow(lookup);
  }
  if (emailSignup ? publicUsername(profile.username) : isValidUsername(profile.username ?? "")) return false;
  // Email accounts registered before handle selection keep their existing dashboard.
  if (!requiresHandle) return profile.username?.startsWith("pending:") ?? false;

  // Email sign-ups carry the chosen handle until a verified session can claim it.
  if (!emailSignup || !isValidUsername(username)) return true;
  if (!await usernameAvailable(username, user.id)) return true;
  try {
    await prisma.user.updateMany({
      where: { id: user.id, username: profile.username },
      data: { username },
    });
    return false;
  } catch (error) {
    if (isUniqueConflict(error)) return true;
    throw error;
  }
}
