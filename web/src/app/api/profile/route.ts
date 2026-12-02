import { NextRequest, NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";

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
      (user.user_metadata?.display_name as string | undefined) ??
      (user.user_metadata?.full_name as string | undefined) ??
      user.email?.split("@")[0] ??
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
        displayName: profile.displayName ?? fallbackDisplayName,
        username: profile.username ?? "",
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

    const displayName =
      typeof body.displayName === "string" ? body.displayName.trim() : "";
    const rawUsername =
      typeof body.username === "string"
        ? body.username.trim().replace(/^@+/, "")
        : "";
    const location =
      typeof body.location === "string" ? body.location.trim().slice(0, 80) : "";
    const bio =
      typeof body.bio === "string" ? body.bio.trim().slice(0, 300) : "";
    const format =
      body.format === "Team vs Team" ? "Team vs Team" : "1 vs 1";

    if (!displayName || displayName.length > 60) {
      return NextResponse.json(
        { error: "Display name must be between 1 and 60 characters." },
        { status: 400 }
      );
    }

    if (rawUsername && !/^[A-Za-z0-9_]{3,30}$/.test(rawUsername)) {
      return NextResponse.json(
        {
          error:
            "Username must be 3–30 characters using letters, numbers, or underscores.",
        },
        { status: 400 }
      );
    }

    const normalizedUsername = rawUsername ? rawUsername.toLowerCase() : null;

    if (normalizedUsername) {
      const taken = await prisma.user.findFirst({
        where: {
          username: { equals: normalizedUsername, mode: "insensitive" },
          id: { not: user.id },
        },
        select: { id: true },
      });

      if (taken) {
        return NextResponse.json(
          { error: `Username "@${normalizedUsername}" is already taken.` },
          { status: 409 }
        );
      }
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
    console.error("PATCH /api/profile error:", error);
    return NextResponse.json(
      { error: "Failed to save profile changes." },
      { status: 500 }
    );
  }
}