import { NextRequest, NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { isValidUsername, normalizeUsername, publicUsername, safeFullName, usernameHint } from "@/lib/arena-identity";
import { isUniqueConflict, usernameAvailable } from "@/lib/username-profile";

type ProfilePreferences = {
  invitations: boolean;
  reminders: boolean;
};

function extractMetadata(userMetadata: Record<string, unknown> | undefined) {
  const rawPrefs =
    typeof userMetadata?.preferences === "object" &&
    userMetadata.preferences !== null
      ? (userMetadata.preferences as Record<string, unknown>)
      : {};

  return {
    location:
      typeof userMetadata?.location === "string" ? userMetadata.location : "",
    bio: typeof userMetadata?.bio === "string" ? userMetadata.bio : "",
    preferredFormat:
      userMetadata?.preferredFormat === "Team vs Team"
        ? "Team vs Team"
        : "1 vs 1",
    preferences: {
      invitations:
        typeof rawPrefs.invitations === "boolean"
          ? rawPrefs.invitations
          : true,
      reminders:
        typeof rawPrefs.reminders === "boolean" ? rawPrefs.reminders : false,
    } satisfies ProfilePreferences,
  };
}

export async function GET() {
  await connection();
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const fallbackDisplayName =
      safeFullName(user.user_metadata?.display_name) ??
      safeFullName(user.user_metadata?.full_name) ??
      "Debate User";

    const profile = await prisma.user.upsert({
      where: { id: user.id },
      update: {},
      create: {
        id: user.id,
        displayName: fallbackDisplayName,
      },
    });

    const [participatedCount, createdCount, claimsCheckedCount, votesCastCount] =
      await Promise.all([
        prisma.debateParticipant.count({
          where: {
            userId: user.id,
            status: "APPROVED",
          },
        }),
        prisma.debate.count({
          where: { hostId: user.id },
        }),
        prisma.factualClaim.count({
          where: {
            debate: {
              OR: [
                { hostId: user.id },
                { participants: { some: { userId: user.id } } },
              ],
            },
          },
        }),
        prisma.vote.count({
          where: { voterUserId: user.id },
        }),
      ]);

    const meta = extractMetadata(user.user_metadata);

    return NextResponse.json({
      profile: {
        id: profile.id,
        displayName: safeFullName(profile.displayName) ?? publicUsername(profile.username) ?? fallbackDisplayName,
        username: publicUsername(profile.username) ?? "",
        email: user.email ?? "",
        location: meta.location,
        bio: meta.bio,
        format: meta.preferredFormat,
        preferences: meta.preferences,
        createdAt: profile.createdAt,
      },
      statistics: {
        participatedCount,
        createdCount,
        claimsCheckedCount,
        votesCastCount,
      },
    });
  } catch (error) {
    console.error("GET /api/profile error:", error);
    return NextResponse.json(
      { error: "Failed to load profile." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const existingMeta = extractMetadata(user.user_metadata);

    // Preferences-only toggle update
    if (body.preferencesOnly && typeof body.preferences === "object") {
      const nextPrefs: ProfilePreferences = {
        invitations:
          typeof body.preferences.invitations === "boolean"
            ? body.preferences.invitations
            : existingMeta.preferences.invitations,
        reminders:
          typeof body.preferences.reminders === "boolean"
            ? body.preferences.reminders
            : existingMeta.preferences.reminders,
      };

      const { error: metaError } = await supabase.auth.updateUser({
        data: {
          ...user.user_metadata,
          preferences: nextPrefs,
        },
      });

      if (metaError) {
        return NextResponse.json(
          { error: metaError.message },
          { status: 400 }
        );
      }

      return NextResponse.json({ preferences: nextPrefs });
    }

    const displayName = safeFullName(body.displayName);
    const normalizedUsername = normalizeUsername(body.username);
    const location =
      typeof body.location === "string" ? body.location.trim().slice(0, 80) : "";
    const bio =
      typeof body.bio === "string" ? body.bio.trim().slice(0, 300) : "";
    const format =
      body.format === "Team vs Team" ? "Team vs Team" : "1 vs 1";

    if (!displayName || displayName.length > 60) {
      return NextResponse.json(
        { error: "Enter a display name of 1–60 characters without an email address." },
        { status: 400 }
      );
    }

    if (!isValidUsername(normalizedUsername)) {
      // Keep existing longer handles when editing other profile information.
      const existing = publicUsername(normalizedUsername) && await prisma.user.findUnique({
        where: { id: user.id }, select: { username: true },
      });
      if (!existing || normalizeUsername(existing.username) !== normalizedUsername) {
        return NextResponse.json({ error: usernameHint }, { status: 400 });
      }
    }
    if (!await usernameAvailable(normalizedUsername, user.id)) {
      return NextResponse.json({ error: "That username is already taken." }, { status: 409 });
    }

    const updatedProfile = await prisma.user.upsert({
      where: { id: user.id },
      update: {
        displayName,
        username: normalizedUsername,
      },
      create: {
        id: user.id,
        displayName,
        username: normalizedUsername,
      },
    });

    const { error: metaError } = await supabase.auth.updateUser({
      data: {
        ...user.user_metadata,
        display_name: displayName,
        location,
        bio,
        preferredFormat: format,
      },
    });

    if (metaError) {
      console.error("Supabase metadata update warning:", metaError.message);
    }

    return NextResponse.json({
      profile: {
        id: updatedProfile.id,
        displayName: updatedProfile.displayName ?? displayName,
        username: updatedProfile.username ?? "",
        email: user.email ?? "",
        location,
        bio,
        format,
        preferences: existingMeta.preferences,
      },
    });
  } catch (error) {
    if (isUniqueConflict(error)) return NextResponse.json({ error: "That username is already taken." }, { status: 409 });
    console.error("PATCH /api/profile error:", error);
    return NextResponse.json(
      { error: "Failed to save profile changes." },
      { status: 500 }
    );
  }
}
