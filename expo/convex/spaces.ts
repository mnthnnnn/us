import { v } from "convex/values";
import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import { computeDaysCounter, DEFAULT_DAYS_START_DATE, formatLocalDateIso, isValidIsoDate } from "./lib/daysCounter";
import { assertSpaceObjectKey } from "./lib/r2";
import {
  checkRateLimit,
  enforceTwoMemberMax,
  formatDateKey,
  generateInviteCode,
  getPartnerUserId,
  requireAuth,
  requireMember,
  sha256Hex,
} from "./lib/security";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const getMySpace = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireAuth(ctx);

    const memberships = await ctx.db
      .query("spaceMembers")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(5);

    const activeMembership = memberships.find((m) => m.state === "active");
    if (!activeMembership) {
      const profile = await ctx.db
        .query("profiles")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .unique();
      return {
        userId,
        profile,
        space: null,
        membership: null,
        partner: null,
        partnerPreset: null,
        memberCount: 0,
      };
    }

    const space = await ctx.db.get(activeMembership.spaceId);
    if (!space) return null;

    const allMembers = await ctx.db
      .query("spaceMembers")
      .withIndex("by_space_state", (q) =>
        q.eq("spaceId", activeMembership.spaceId).eq("state", "active"),
      )
      .take(2);

    const selfProfile = await ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();

    const partnerMember = allMembers.find((m) => m.userId !== userId);
    const partnerProfile = partnerMember
      ? await ctx.db
          .query("profiles")
          .withIndex("by_user", (q) => q.eq("userId", partnerMember.userId))
          .unique()
      : null;

    const prefs = await ctx.db
      .query("preferences")
      .withIndex("by_user_space", (q) =>
        q.eq("userId", userId).eq("spaceId", activeMembership.spaceId),
      )
      .unique();

    return {
      userId,
      profile: selfProfile,
      space,
      membership: activeMembership,
      partner: partnerProfile,
      partnerPreset: partnerProfile ? null : space.partnerPreset ?? null,
      memberCount: allMembers.length,
      preferences: prefs,
    };
  },
});

export const createSpace = mutation({
  args: {
    displayName: v.string(),
    spaceName: v.optional(v.string()),
    timezone: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await requireAuth(ctx);
    const now = Date.now();
    const cleanName = args.displayName.trim().slice(0, 60);
    if (!cleanName) throw new Error("Display name is required.");

    const existing = await ctx.db
      .query("spaceMembers")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(5);
    if (existing.some((m) => m.state === "active")) {
      throw new Error("You are already in an active space.");
    }

    const tz = args.timezone?.trim() || "Asia/Kolkata";
    const existingProfile = await ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    if (existingProfile) {
      await ctx.db.patch(existingProfile._id, { displayName: cleanName, timezone: tz, updatedAt: now });
    } else {
      await ctx.db.insert("profiles", {
        userId,
        displayName: cleanName,
        timezone: tz,
        createdAt: now,
        updatedAt: now,
      });
    }

    const spaceId = await ctx.db.insert("spaces", {
      name: (args.spaceName?.trim() || "Us").slice(0, 40),
      status: "active",
      daysStartDate: DEFAULT_DAYS_START_DATE,
      createdBy: userId,
      createdAt: now,
    });

    await ctx.db.insert("spaceMembers", {
      spaceId,
      userId,
      role: "creator",
      state: "active",
      joinedAt: now,
    });

    await ctx.db.insert("preferences", {
      spaceId,
      userId,
      timezone: tz,
      readReceiptsEnabled: true,
      typingIndicatorEnabled: true,
      keepOriginalQuality: false,
      dailyQuestionReminder: true,
      dailyQuestionHour: 20,
      quietHoursStartHour: 0,
      quietHoursEndHour: 0,
      lockScreenGenericOnly: true,
      littleWindowUpdates: true,
      thinkingOfYouPing: true,
      letterUnlocks: true,
      importantDates: true,
      callsBreakQuietHours: true,
      goalEncouragements: true,
      autoRotateLittleWindow: true,
      updatedAt: now,
    });

    await ctx.db.insert("dailyQuestions", {
      spaceId,
      dateKey: formatDateKey(now, tz),
      category: "thoughtful",
      prompt: "What small ordinary moment from this week felt unexpectedly warm?",
      isCustom: false,
      createdAt: now,
    });

    // Seed core personal dates (12 Aug 2026 anniversary & birthdays) so calendar/dates start accurate.
    await ctx.db.insert("importantDates", {
      spaceId,
      createdBy: userId,
      title: "Our anniversary",
      dateIso: "2026-08-12",
      enabled: true,
      createdAt: now,
    });
    await ctx.db.insert("importantDates", {
      spaceId,
      createdBy: userId,
      title: "Saee's birthday",
      dateIso: "2009-06-12",
      enabled: true,
      createdAt: now + 1,
    });
    await ctx.db.insert("importantDates", {
      spaceId,
      createdBy: userId,
      title: "Manthan's birthday",
      dateIso: "2006-10-22",
      enabled: true,
      createdAt: now + 2,
    });

    return { spaceId };
  },
});

export const createInvitation = mutation({
  args: {
    spaceId: v.id("spaces"),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const now = Date.now();
    await checkRateLimit(ctx, `invite:create:${args.spaceId}`, 5, 60 * 60 * 1000, now);
    await enforceTwoMemberMax(ctx, args.spaceId);

    const rawCode = generateInviteCode();
    const tokenHash = await sha256Hex(rawCode);

    const invitationId = await ctx.db.insert("invitations", {
      spaceId: args.spaceId,
      tokenHash,
      expiresAt: now + INVITE_TTL_MS,
      status: "pending",
      createdBy: userId,
      createdAt: now,
    });

    // Raw code is returned once to the creator and never stored in the database.
    return { invitationId, rawCode, expiresAt: now + INVITE_TTL_MS };
  },
});

export const listInvitations = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const rows = await ctx.db
      .query("invitations")
      .withIndex("by_space", (q) => q.eq("spaceId", args.spaceId))
      .order("desc")
      .take(10);

    return rows.map((inv) => ({
      _id: inv._id,
      status: inv.status,
      expiresAt: inv.expiresAt,
      createdAt: inv.createdAt,
    }));
  },
});

export const revokeInvitation = mutation({
  args: {
    spaceId: v.id("spaces"),
    invitationId: v.id("invitations"),
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const inv = await ctx.db.get(args.invitationId);
    if (!inv || inv.spaceId !== args.spaceId) {
      throw new Error("Invitation not found in this space.");
    }
    if (inv.status === "pending") {
      await ctx.db.patch(inv._id, { status: "revoked" });
    }
    return { revoked: true };
  },
});

export const acceptInvitation = mutation({
  args: {
    inviteCode: v.string(),
    displayName: v.string(),
    timezone: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await requireAuth(ctx);
    const now = Date.now();
    await checkRateLimit(ctx, `invite:accept:${userId}`, 10, 15 * 60 * 1000, now);

    const cleanName = args.displayName.trim().slice(0, 60);
    if (!cleanName) throw new Error("Display name is required.");

    const tokenHash = await sha256Hex(args.inviteCode.trim().toUpperCase());
    const invite = await ctx.db
      .query("invitations")
      .withIndex("by_token_hash", (q) => q.eq("tokenHash", tokenHash))
      .unique();

    if (!invite) {
      throw new Error("Invalid invite code.");
    }
    if (invite.status !== "pending") {
      throw new Error("This invite has already been used or revoked.");
    }
    if (invite.expiresAt <= now) {
      await ctx.db.patch(invite._id, { status: "expired" });
      throw new Error("This invite has expired.");
    }

    const space = await ctx.db.get(invite.spaceId);
    if (!space || space.status === "disconnected") {
      throw new Error("This space is no longer active.");
    }

    const existingInSpace = await ctx.db
      .query("spaceMembers")
      .withIndex("by_space_user", (q) =>
        q.eq("spaceId", invite.spaceId).eq("userId", userId),
      )
      .unique();
    if (existingInSpace && existingInSpace.state === "active") {
      throw new Error("You are already a member of this space.");
    }

    // Hard server-enforced cap of 2 active members.
    await enforceTwoMemberMax(ctx, invite.spaceId);

    const tz = args.timezone?.trim() || "Asia/Kolkata";
    const preset = space.partnerPreset;
    const resolvedDisplayName = cleanName || preset?.displayName || "Partner";
    const existingProfile = await ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    if (existingProfile) {
      await ctx.db.patch(existingProfile._id, {
        displayName: resolvedDisplayName,
        ...(preset?.nickname && !existingProfile.nickname ? { nickname: preset.nickname } : {}),
        ...(preset?.bio && !existingProfile.bio ? { bio: preset.bio } : {}),
        ...(preset?.birthday && !existingProfile.birthday ? { birthday: preset.birthday } : {}),
        ...(preset?.favoriteColor && !existingProfile.favoriteColor
          ? { favoriteColor: preset.favoriteColor }
          : {}),
        ...(preset?.avatarR2Key && !existingProfile.avatarR2Key
          ? { avatarR2Key: preset.avatarR2Key }
          : {}),
        timezone: tz,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("profiles", {
        userId,
        displayName: resolvedDisplayName,
        ...(preset?.nickname ? { nickname: preset.nickname } : {}),
        ...(preset?.bio ? { bio: preset.bio } : {}),
        ...(preset?.birthday ? { birthday: preset.birthday } : {}),
        ...(preset?.favoriteColor ? { favoriteColor: preset.favoriteColor } : {}),
        ...(preset?.avatarR2Key ? { avatarR2Key: preset.avatarR2Key } : {}),
        timezone: tz,
        createdAt: now,
        updatedAt: now,
      });
    }

    if (space.partnerPreset) {
      await ctx.db.patch(space._id, { partnerPreset: undefined });
    }

    await ctx.db.patch(invite._id, {
      status: "accepted",
      acceptedBy: userId,
    });

    await ctx.db.insert("spaceMembers", {
      spaceId: invite.spaceId,
      userId,
      role: "partner",
      state: "active",
      joinedAt: now,
    });

    await ctx.db.insert("preferences", {
      spaceId: invite.spaceId,
      userId,
      timezone: tz,
      readReceiptsEnabled: true,
      typingIndicatorEnabled: true,
      keepOriginalQuality: false,
      dailyQuestionReminder: true,
      dailyQuestionHour: 20,
      quietHoursStartHour: 0,
      quietHoursEndHour: 0,
      lockScreenGenericOnly: true,
      littleWindowUpdates: true,
      thinkingOfYouPing: true,
      letterUnlocks: true,
      importantDates: true,
      callsBreakQuietHours: true,
      goalEncouragements: true,
      updatedAt: now,
    });

    await ctx.db.insert("notifications", {
      spaceId: invite.spaceId,
      recipientId: invite.createdBy,
      category: "system",
      genericTitle: "Us",
      genericBody: `${cleanName} joined Us.`,
      targetRoute: "/(tabs)",
      createdAt: now,
    });

    return { spaceId: invite.spaceId };
  },
});

const DEFAULT_SPACE_TAGS = ["Us", "Trips", "Home", "Everyday", "Celebrations", "Milestone"];

/**
 * Allows the space creator (Manthan) to pre-fill partner profile details (photo, name, bio,
 * favourite colour) BEFORE the partner joins and creates her own account/password.
 * Rejected as soon as the second member claims their seat so profiles stay strictly owner-only.
 */
export const presetPartnerSeat = mutation({
  args: {
    spaceId: v.id("spaces"),
    displayName: v.optional(v.string()),
    nickname: v.optional(v.string()),
    bio: v.optional(v.string()),
    birthday: v.optional(v.string()),
    favoriteColor: v.optional(v.string()),
    avatarR2Key: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const space = await ctx.db.get(args.spaceId);
    if (!space) throw new Error("Space not found.");

    const activeMembers = await ctx.db
      .query("spaceMembers")
      .withIndex("by_space_state", (q) => q.eq("spaceId", args.spaceId).eq("state", "active"))
      .take(3);
    if (activeMembers.length >= 2) {
      throw new Error("Forbidden: partner has already joined and owns their own profile.");
    }

    if (args.avatarR2Key) assertSpaceObjectKey(args.spaceId, args.avatarR2Key);
    if (args.birthday !== undefined && args.birthday.trim() && !isValidIsoDate(args.birthday.trim())) {
      throw new Error("Birthday must be YYYY-MM-DD.");
    }
    if (
      args.favoriteColor !== undefined &&
      args.favoriteColor.trim() &&
      !/^#[0-9A-Fa-f]{6}$/.test(args.favoriteColor.trim())
    ) {
      throw new Error("Favourite colour must be a 6-digit hex colour.");
    }

    const prev = space.partnerPreset;
    const now = Date.now();
    await ctx.db.patch(args.spaceId, {
      partnerPreset: {
        displayName:
          args.displayName !== undefined
            ? args.displayName.trim().slice(0, 60) || prev?.displayName || "Saee"
            : prev?.displayName || "Saee",
        nickname:
          args.nickname !== undefined ? args.nickname.trim().slice(0, 40) || undefined : prev?.nickname,
        bio: args.bio !== undefined ? args.bio.trim().slice(0, 240) || undefined : prev?.bio,
        birthday:
          args.birthday !== undefined ? args.birthday.trim() || undefined : prev?.birthday,
        favoriteColor:
          args.favoriteColor !== undefined
            ? args.favoriteColor.trim() || undefined
            : prev?.favoriteColor,
        avatarR2Key: args.avatarR2Key !== undefined ? args.avatarR2Key : prev?.avatarR2Key,
        updatedAt: now,
      },
    });
    return { saved: true };
  },
});

export const updateSpaceTags = mutation({
  args: {
    spaceId: v.id("spaces"),
    addTag: v.optional(v.string()),
    renameFrom: v.optional(v.string()),
    renameTo: v.optional(v.string()),
    removeTag: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const space = await ctx.db.get(args.spaceId);
    if (!space) throw new Error("Space not found.");

    const cleanOne = (t: string) => t.trim().slice(0, 28);
    let current = (space.customTags && space.customTags.length > 0 ? space.customTags : DEFAULT_SPACE_TAGS)
      .map(cleanOne)
      .filter(Boolean);

    if (args.tags) {
      current = Array.from(new Set(args.tags.map(cleanOne).filter(Boolean))).slice(0, 24);
    }

    if (args.addTag) {
      const nextTag = cleanOne(args.addTag);
      if (nextTag && !current.some((t) => t.toLowerCase() === nextTag.toLowerCase())) {
        current = [...current, nextTag].slice(0, 24);
      }
    }

    if (args.renameFrom && args.renameTo) {
      const from = cleanOne(args.renameFrom);
      const to = cleanOne(args.renameTo);
      if (from && to) {
        current = Array.from(
          new Set(current.map((t) => (t.toLowerCase() === from.toLowerCase() ? to : t))),
        ).slice(0, 24);

        const [mems, diaryRows] = await Promise.all([
          ctx.db
            .query("memories")
            .withIndex("by_space_taken", (q) => q.eq("spaceId", args.spaceId))
            .take(200),
          ctx.db
            .query("diaryEntries")
            .withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId))
            .take(200),
        ]);
        await Promise.all([
          ...mems
            .filter((m) => m.tags.some((t) => t.toLowerCase() === from.toLowerCase()))
            .map((m) =>
              ctx.db.patch(m._id, {
                tags: Array.from(
                  new Set(m.tags.map((t) => (t.toLowerCase() === from.toLowerCase() ? to : t))),
                ),
              }),
            ),
          ...diaryRows
            .filter((d) => d.tags.some((t) => t.toLowerCase() === from.toLowerCase()))
            .map((d) =>
              ctx.db.patch(d._id, {
                tags: Array.from(
                  new Set(d.tags.map((t) => (t.toLowerCase() === from.toLowerCase() ? to : t))),
                ),
              }),
            ),
        ]);
      }
    }

    if (args.removeTag) {
      const rem = cleanOne(args.removeTag);
      if (rem) {
        current = current.filter((t) => t.toLowerCase() !== rem.toLowerCase());
        const mems = await ctx.db
          .query("memories")
          .withIndex("by_space_taken", (q) => q.eq("spaceId", args.spaceId))
          .take(200);
        await Promise.all(
          mems
            .filter((m) => m.tags.some((t) => t.toLowerCase() === rem.toLowerCase()))
            .map((m) =>
              ctx.db.patch(m._id, {
                tags: m.tags.filter((t) => t.toLowerCase() !== rem.toLowerCase()),
              }),
            ),
        );
      }
    }

    await ctx.db.patch(args.spaceId, { customTags: current });
    return { tags: current };
  },
});

export const updateProfile = mutation({
  args: {
    spaceId: v.id("spaces"),
    targetUserId: v.optional(v.id("users")),
    displayName: v.string(),
    nickname: v.optional(v.string()),
    bio: v.optional(v.string()),
    birthday: v.optional(v.string()),
    favoriteColor: v.optional(v.string()),
    moodText: v.optional(v.string()),
    timezone: v.optional(v.string()),
    avatarR2Key: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    if (args.targetUserId && args.targetUserId !== userId) {
      throw new Error("Forbidden: you can only edit your own profile.");
    }
    if (args.avatarR2Key) assertSpaceObjectKey(args.spaceId, args.avatarR2Key);
    const now = Date.now();
    const cleanName = args.displayName.trim().slice(0, 60);
    if (!cleanName) throw new Error("Display name cannot be empty.");

    if (args.birthday !== undefined && args.birthday.trim() && !isValidIsoDate(args.birthday.trim())) {
      throw new Error("Birthday must be YYYY-MM-DD.");
    }
    if (
      args.favoriteColor !== undefined &&
      args.favoriteColor.trim() &&
      !/^#[0-9A-Fa-f]{6}$/.test(args.favoriteColor.trim())
    ) {
      throw new Error("Favourite colour must be a 6-digit hex colour.");
    }

    const existing = await ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    const profilePatch = {
      displayName: cleanName,
      ...(args.nickname !== undefined ? { nickname: args.nickname.trim().slice(0, 40) } : {}),
      ...(args.bio !== undefined ? { bio: args.bio.trim().slice(0, 140) } : {}),
      ...(args.birthday !== undefined ? { birthday: args.birthday.trim().slice(0, 16) } : {}),
      ...(args.favoriteColor !== undefined ? { favoriteColor: args.favoriteColor.trim().slice(0, 12) } : {}),
      ...(args.moodText !== undefined ? { moodText: args.moodText.trim().slice(0, 80) } : {}),
      ...(args.timezone ? { timezone: args.timezone.trim().slice(0, 64) } : {}),
      ...(args.avatarR2Key !== undefined ? { avatarR2Key: args.avatarR2Key } : {}),
      updatedAt: now,
    };

    const previousAvatarKey =
      args.avatarR2Key !== undefined && existing?.avatarR2Key && existing.avatarR2Key !== args.avatarR2Key
        ? existing.avatarR2Key
        : null;

    if (existing) {
      await ctx.db.patch(existing._id, profilePatch);
    } else {
      await ctx.db.insert("profiles", {
        userId,
        timezone: args.timezone?.trim() || "Asia/Kolkata",
        ...profilePatch,
        createdAt: now,
      });
    }

    if (previousAvatarKey) {
      await ctx.scheduler.runAfter(0, internal.media.deleteSpaceMediaKeys, {
        spaceId: args.spaceId,
        candidateKeys: [previousAvatarKey],
      });
    }
    return { updated: true };
  },
});

export const updateSharedSettings = mutation({
  args: {
    spaceId: v.id("spaces"),
    spaceName: v.optional(v.string()),
    coverR2Key: v.optional(v.string()),
    daysStartDate: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    if (args.coverR2Key) assertSpaceObjectKey(args.spaceId, args.coverR2Key);
    if (args.daysStartDate !== undefined && !isValidIsoDate(args.daysStartDate.trim())) {
      throw new Error("Start date must be YYYY-MM-DD.");
    }

    const editorProfile = await ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();

    const patch: Record<string, unknown> = {
      lastEditedByName: editorProfile?.displayName ?? "Partner",
      lastEditedAt: Date.now(),
    };
    if (args.spaceName !== undefined) {
      const cleanSpaceName = args.spaceName.trim().slice(0, 40);
      if (!cleanSpaceName) throw new Error("Space name cannot be empty.");
      patch.name = cleanSpaceName;
    }
    if (args.coverR2Key !== undefined) {
      patch.coverR2Key = args.coverR2Key;
    }
    if (args.daysStartDate !== undefined) {
      patch.daysStartDate = args.daysStartDate.trim();
    }

    await ctx.db.patch(args.spaceId, patch);
    return { updated: true };
  },
});

export const updatePreferences = mutation({
  args: {
    spaceId: v.id("spaces"),
    timezone: v.optional(v.string()),
    readReceiptsEnabled: v.optional(v.boolean()),
    typingIndicatorEnabled: v.optional(v.boolean()),
    keepOriginalQuality: v.optional(v.boolean()),
    dailyQuestionReminder: v.optional(v.boolean()),
    dailyQuestionHour: v.optional(v.number()),
    quietHoursStartHour: v.optional(v.number()),
    quietHoursEndHour: v.optional(v.number()),
    lockScreenGenericOnly: v.optional(v.boolean()),
    littleWindowUpdates: v.optional(v.boolean()),
    thinkingOfYouPing: v.optional(v.boolean()),
    letterUnlocks: v.optional(v.boolean()),
    importantDates: v.optional(v.boolean()),
    callsBreakQuietHours: v.optional(v.boolean()),
    goalEncouragements: v.optional(v.boolean()),
    autoRotateLittleWindow: v.optional(v.boolean()),
    appLockEnabled: v.optional(v.boolean()),
    appLockTiming: v.optional(v.union(v.literal("immediately"), v.literal("1m"), v.literal("1h"))),
    widgetShowPhotoWhenLocked: v.optional(v.boolean()),
    accentPreference: v.optional(v.union(v.literal("marigold"), v.literal("rose"))),
    themePreference: v.optional(v.union(v.literal("light"), v.literal("dark"), v.literal("auto"))),
    sharedSong: v.optional(v.string()),
    soundsEnabled: v.optional(v.boolean()),
    hapticsEnabled: v.optional(v.boolean()),
    soundVolume: v.optional(v.number()),
    weatherOverride: v.optional(
      v.union(
        v.literal("auto"),
        v.literal("morning"),
        v.literal("afternoon"),
        v.literal("evening"),
        v.literal("night"),
      ),
    ),
    seasonTheme: v.optional(
      v.union(v.literal("auto"), v.literal("monsoon"), v.literal("winter"), v.literal("spring")),
    ),
    festivalGreetingsEnabled: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const existing = await ctx.db
      .query("preferences")
      .withIndex("by_user_space", (q) => q.eq("userId", userId).eq("spaceId", args.spaceId))
      .unique();
    if (!existing) throw new Error("Preferences record not found.");

    const { spaceId: _spaceId, ...patch } = args;
    await ctx.db.patch(existing._id, { ...patch, updatedAt: Date.now() });
    return { updated: true };
  },
});

export const setMoodWeather = mutation({
  args: {
    spaceId: v.id("spaces"),
    mood: v.union(
      v.literal("sunny"),
      v.literal("calm"),
      v.literal("rain"),
      v.literal("sparkles"),
      v.literal("rose"),
    ),
    durationMinutes: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const now = Date.now();
    const mins = Math.max(5, Math.min(60, args.durationMinutes ?? 60));
    const expiresAt = now + mins * 60 * 1000;

    await ctx.db.patch(args.spaceId, {
      moodWeatherMood: args.mood,
      moodWeatherAuthorId: userId,
      moodWeatherExpiresAt: expiresAt,
    });

    const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);
    if (partnerId) {
      const profile = await ctx.db
        .query("profiles")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .unique();
      const who = profile?.displayName ?? "Your partner";
      await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
        spaceId: args.spaceId,
        recipientId: partnerId,
        category: "ping",
        genericBody: "Home weather shifted gently with a mood check-in.",
        detailedBody: `${who} set home mood weather to ${args.mood}.`,
        targetRoute: "/(tabs)",
      });
    }

    return { mood: args.mood, expiresAt };
  },
});

export const clearMoodWeather = mutation({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    await ctx.db.patch(args.spaceId, {
      moodWeatherMood: undefined,
      moodWeatherAuthorId: undefined,
      moodWeatherExpiresAt: undefined,
    });
    return { cleared: true };
  },
});

export const setPauseState = mutation({
  args: {
    spaceId: v.id("spaces"),
    paused: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    await ctx.db.patch(args.spaceId, {
      status: args.paused ? "paused" : "active",
      pausedByUserId: args.paused ? userId : undefined,
    });
    return { paused: args.paused };
  },
});

export const disconnectSpace = mutation({
  args: {
    spaceId: v.id("spaces"),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    const now = Date.now();

    await ctx.db.patch(args.spaceId, {
      status: "disconnected",
      disconnectedAt: now,
    });

    // Cancel all sealed letters cleanly on disconnect (Master Plan §04g / p. 45).
    const sealed = await ctx.db
      .query("letters")
      .withIndex("by_space_status_unlock", (q) =>
        q.eq("spaceId", args.spaceId).eq("status", "sealed"),
      )
      .take(200);
    for (const letter of sealed) {
      await ctx.db.patch(letter._id, { status: "cancelled" });
    }

    const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);
    if (partnerId) {
      await ctx.db.insert("notifications", {
        spaceId: args.spaceId,
        recipientId: partnerId,
        category: "system",
        genericTitle: "Us",
        genericBody: "Your space has been disconnected. Your export remains available.",
        targetRoute: "/settings/export",
        createdAt: now,
      });
    }

    return { disconnected: true };
  },
});

export const deleteMyMembership = mutation({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId, membership } = await requireMember(ctx, args.spaceId, {
      allowDisconnectedRead: true,
    });

    await ctx.db.patch(membership._id, { state: "left" });

    // Cancel author's sealed letters & clear push tokens.
    const myLetters = await ctx.db
      .query("letters")
      .withIndex("by_space_author", (q) => q.eq("spaceId", args.spaceId).eq("authorId", userId))
      .take(200);
    for (const letter of myLetters) {
      if (letter.status === "sealed" || letter.status === "draft") {
        await ctx.db.patch(letter._id, { status: "cancelled" });
      }
    }

    const tokens = await ctx.db
      .query("pushTokens")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(20);
    for (const token of tokens) {
      await ctx.db.delete(token._id);
    }

    return { deleted: true };
  },
});

export const setAppLockPin = mutation({
  args: {
    spaceId: v.id("spaces"),
    pin: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const clean = args.pin.replace(/\D/g, "");
    if (clean.length !== 4) {
      throw new Error("App lock PIN must be 4 digits.");
    }
    const pinHash = await sha256Hex(`${userId}:${clean}`);
    const existing = await ctx.db
      .query("preferences")
      .withIndex("by_user_space", (q) => q.eq("userId", userId).eq("spaceId", args.spaceId))
      .unique();
    if (!existing) throw new Error("Preferences record not found.");
    await ctx.db.patch(existing._id, {
      appLockEnabled: true,
      appLockPinHash: pinHash,
      updatedAt: Date.now(),
    });
    return { saved: true };
  },
});

export const verifyAppLockPin = mutation({
  args: {
    spaceId: v.id("spaces"),
    pin: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    await checkRateLimit(ctx, `applock:pin:${userId}`, 6, 5 * 60 * 1000);
    const prefs = await ctx.db
      .query("preferences")
      .withIndex("by_user_space", (q) => q.eq("userId", userId).eq("spaceId", args.spaceId))
      .unique();
    const clean = args.pin.replace(/\D/g, "");
    // Default secret date before custom PIN is set: 29 · 06 ("2906").
    if (!prefs?.appLockPinHash) {
      return { valid: clean === "2906" };
    }
    const pinHash = await sha256Hex(`${userId}:${clean}`);
    return { valid: pinHash === prefs.appLockPinHash };
  },
});

export const updateWelcomeConfig = mutation({
  args: {
    spaceId: v.id("spaces"),
    welcomeTitle: v.optional(v.string()),
    welcomeBody: v.optional(v.string()),
    welcomePhotoR2Key: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    if (args.welcomePhotoR2Key) assertSpaceObjectKey(args.spaceId, args.welcomePhotoR2Key);
    const patch: Record<string, unknown> = {};
    if (args.welcomeTitle !== undefined) {
      patch.welcomeTitle = args.welcomeTitle.trim().slice(0, 120);
    }
    if (args.welcomeBody !== undefined) {
      patch.welcomeBody = args.welcomeBody.trim().slice(0, 4000);
    }
    if (args.welcomePhotoR2Key !== undefined) {
      patch.welcomePhotoR2Key = args.welcomePhotoR2Key;
    }
    await ctx.db.patch(args.spaceId, patch);
    return { saved: true };
  },
});

export const scheduleSurprisePopup = mutation({
  args: {
    spaceId: v.id("spaces"),
    scheduledDateIso: v.string(),
    title: v.string(),
    message: v.string(),
    photoR2Key: v.optional(v.string()),
    targetRole: v.optional(v.union(v.literal("partner"), v.literal("creator"), v.literal("both"))),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const cleanDate = args.scheduledDateIso.trim();
    if (!isValidIsoDate(cleanDate)) throw new Error("Scheduled date must be YYYY-MM-DD.");
    if (args.photoR2Key) assertSpaceObjectKey(args.spaceId, args.photoR2Key);
    const cleanTitle = args.title.trim().slice(0, 120);
    const cleanMsg = args.message.trim().slice(0, 4000);
    if (!cleanTitle || !cleanMsg) throw new Error("Title and message are required.");
    const id = await ctx.db.insert("surprisePopups", {
      spaceId: args.spaceId,
      createdBy: userId,
      targetRole: args.targetRole ?? "partner",
      scheduledDateIso: cleanDate,
      title: cleanTitle,
      message: cleanMsg,
      photoR2Key: args.photoR2Key,
      shownToUserIds: [],
      createdAt: Date.now(),
    });
    return { id };
  },
});

export const listSurprisePopups = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const prefs = await ctx.db
      .query("preferences")
      .withIndex("by_user_space", (q) => q.eq("userId", userId).eq("spaceId", args.spaceId))
      .unique();
    const todayIso = formatLocalDateIso(Date.now(), prefs?.timezone || "Asia/Kolkata");
    const rows = await ctx.db
      .query("surprisePopups")
      .withIndex("by_space_date", (q) => q.eq("spaceId", args.spaceId))
      .order("desc")
      .take(30);
    // Do not leak future surprise popups authored by partner before their date arrives.
    return rows.filter((r) => r.createdBy === userId || r.scheduledDateIso <= todayIso);
  },
});

export const getPendingWelcomePopup = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId, membership } = await requireMember(ctx, args.spaceId);
    const space = await ctx.db.get(args.spaceId);
    if (!space) return null;

    const prefs = await ctx.db
      .query("preferences")
      .withIndex("by_user_space", (q) => q.eq("userId", userId).eq("spaceId", args.spaceId))
      .unique();
    const tz = prefs?.timezone || "Asia/Kolkata";
    const now = Date.now();
    const todayIso = formatLocalDateIso(now, tz);
    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();

    // 1. Scheduled surprise popup for today or earlier (not yet seen by this user).
    const scheduledRows = await ctx.db
      .query("surprisePopups")
      .withIndex("by_space_date", (q) =>
        q.eq("spaceId", args.spaceId).lte("scheduledDateIso", todayIso),
      )
      .take(20);
    const duePopup = scheduledRows.find((row) => {
      if (row.shownToUserIds.includes(userId)) return false;
      if (row.createdBy === userId && row.targetRole !== "both") return false;
      return true;
    });
    if (duePopup) {
      return {
        kind: "scheduled" as const,
        popupId: duePopup._id,
        title: duePopup.title,
        body: duePopup.message,
        photoR2Key: duePopup.photoR2Key ?? null,
      };
    }

    // 2. First-login welcome envelope for Saee (partner role).
    const seenWelcome = space.welcomeSeenByUserIds ?? [];
    if (membership.role === "partner" && !seenWelcome.includes(userId)) {
      const displayName = profile?.displayName || "Saee";
      return {
        kind: "welcome" as const,
        title: space.welcomeTitle || `Welcome home, ${displayName}`,
        body:
          space.welcomeBody ||
          "I wanted a quiet room where it is only ever the two of us — no feed, no strangers, no noise. Before you tap anything else, this world already has a place made for you.",
        photoR2Key: space.welcomePhotoR2Key ?? null,
      };
    }

    // 3. Special days (anniversary, birthday, monthly 29th, 200/365 days).
    const daysInfo = computeDaysCounter(space.daysStartDate, tz, now);
    const seenMilestones = new Set(space.milestonePopupsSeen ?? []);
    const monthDay = todayIso.slice(5, 10);
    let milestoneKey: string | null = null;
    let milestoneTitle = "";
    let milestoneBody = "";

    if (monthDay === "08-12") {
      milestoneKey = `anniversary-${todayIso.slice(0, 4)}-${userId}`;
      milestoneTitle = "Happy anniversary, my love";
      milestoneBody =
        "August 12 — every quiet morning, every long call, and everything still ahead of us belongs in this little room.";
    } else if (profile?.birthday && profile.birthday.slice(5, 10) === monthDay) {
      milestoneKey = `birthday-${todayIso.slice(0, 4)}-${userId}`;
      milestoneTitle = `Happy birthday, ${profile.displayName}`;
      milestoneBody =
        "May this year feel softer, warmer, and closer than every year before it. Here is to celebrating you quietly and completely.";
    } else if (daysInfo.milestoneLabel) {
      milestoneKey = `milestone-${todayIso}-${userId}`;
      milestoneTitle = daysInfo.milestoneLabel.replace(" ♡", "");
      milestoneBody = `${daysInfo.headline} (${daysInfo.caption}). Thank you for choosing this quiet little world together every single day.`;
    }

    if (milestoneKey && !seenMilestones.has(milestoneKey)) {
      return {
        kind: "milestone" as const,
        milestoneKey,
        title: milestoneTitle,
        body: milestoneBody,
        photoR2Key: space.coverR2Key ?? null,
      };
    }

    return null;
  },
});

export const dismissWelcomePopup = mutation({
  args: {
    spaceId: v.id("spaces"),
    kind: v.union(v.literal("welcome"), v.literal("scheduled"), v.literal("milestone")),
    popupId: v.optional(v.id("surprisePopups")),
    milestoneKey: v.optional(v.string()),
    title: v.string(),
    body: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const space = await ctx.db.get(args.spaceId);
    if (!space) throw new Error("Space not found.");
    const now = Date.now();

    if (args.kind === "welcome") {
      const seen = space.welcomeSeenByUserIds ?? [];
      if (!seen.includes(userId)) {
        await ctx.db.patch(args.spaceId, {
          welcomeSeenByUserIds: [...seen, userId],
        });
      }
    } else if (args.kind === "scheduled" && args.popupId) {
      const row = await ctx.db.get(args.popupId);
      if (row && row.spaceId === args.spaceId && !row.shownToUserIds.includes(userId)) {
        await ctx.db.patch(row._id, {
          shownToUserIds: [...row.shownToUserIds, userId],
        });
      }
    } else if (args.kind === "milestone" && args.milestoneKey) {
      const seen = space.milestonePopupsSeen ?? [];
      if (!seen.includes(args.milestoneKey)) {
        await ctx.db.patch(args.spaceId, {
          milestonePopupsSeen: [...seen, args.milestoneKey],
        });
      }
    }

    // Save the welcome/surprise letter into Letters so it stays as a keepsake forever.
    const authorId = (await getPartnerUserId(ctx, args.spaceId, userId)) ?? userId;
    await ctx.db.insert("letters", {
      spaceId: args.spaceId,
      authorId,
      recipientId: userId,
      kind: "letter",
      title: args.title.trim().slice(0, 140),
      body: args.body.trim().slice(0, 12000),
      status: "opened",
      unlockAt: now,
      openedAt: now,
      timezone: "Asia/Kolkata",
      createdAt: now,
    });

    return { savedToLetters: true };
  },
});

export const registerDeviceSession = mutation({
  args: {
    spaceId: v.optional(v.id("spaces")),
    deviceId: v.string(),
    deviceName: v.string(),
    platform: v.union(v.literal("ios"), v.literal("android"), v.literal("web")),
  },
  handler: async (ctx, args) => {
    const userId = await requireAuth(ctx);
    const now = Date.now();
    const cleanId = args.deviceId.trim().slice(0, 120);
    if (!cleanId) throw new Error("Device identifier is required.");

    const existing = await ctx.db
      .query("deviceSessions")
      .withIndex("by_user_device", (q) => q.eq("userId", userId).eq("deviceId", cleanId))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        spaceId: args.spaceId,
        deviceName: args.deviceName.trim().slice(0, 80) || "This device",
        platform: args.platform,
        lastActiveAt: now,
        revokedAt: undefined,
      });
      return { id: existing._id, isNew: false };
    }

    const id = await ctx.db.insert("deviceSessions", {
      userId,
      spaceId: args.spaceId,
      deviceId: cleanId,
      deviceName: args.deviceName.trim().slice(0, 80) || "This device",
      platform: args.platform,
      lastActiveAt: now,
    });

    if (args.spaceId) {
      await ctx.db.insert("notifications", {
        spaceId: args.spaceId,
        recipientId: userId,
        category: "security",
        genericTitle: "Us",
        genericBody: "A new device signed in to Us.",
        targetRoute: "/settings/privacy",
        createdAt: now,
      });
    }

    return { id, isNew: true };
  },
});

export const listDeviceSessions = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    const rows = await ctx.db
      .query("deviceSessions")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(20);
    return rows.filter((d) => !d.revokedAt);
  },
});

export const revokeDeviceSession = mutation({
  args: {
    spaceId: v.id("spaces"),
    sessionId: v.id("deviceSessions"),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    const row = await ctx.db.get(args.sessionId);
    if (!row || row.userId !== userId) {
      throw new Error("Device session not found.");
    }
    await ctx.db.patch(row._id, { revokedAt: Date.now() });
    return { revoked: true };
  },
});
