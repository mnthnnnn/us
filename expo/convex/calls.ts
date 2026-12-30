import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalQuery, mutation, query } from "./_generated/server";
import { readConvexEnv } from "./lib/r2";
import { getPartnerUserId, requireMember } from "./lib/security";

export const listCallHistory = query({
  args: {
    spaceId: v.id("spaces"),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    return ctx.db
      .query("calls")
      .withIndex("by_space_started", (q) => q.eq("spaceId", args.spaceId))
      .order("desc")
      .paginate(args.paginationOpts);
  },
});

export const getCall = query({
  args: {
    spaceId: v.id("spaces"),
    callId: v.id("calls"),
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const call = await ctx.db.get(args.callId);
    if (!call || call.spaceId !== args.spaceId) return null;
    return call;
  },
});

export const getActiveCall = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const recent = await ctx.db
      .query("calls")
      .withIndex("by_space_started", (q) => q.eq("spaceId", args.spaceId))
      .order("desc")
      .first();
    if (!recent) return null;
    if (["ended", "missed", "declined", "failed"].includes(recent.status)) return null;
    // Automatically treat calls older than 10 minutes without completion as stale
    if (recent.status === "ringing" && Date.now() - recent.startedAt > 120_000) return null;
    return recent;
  },
});

export const verifyMemberForCall = internalQuery({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    return { userId };
  },
});

export type IceServerConfig = {
  urls: string | string[];
  username?: string;
  credential?: string;
};

/**
 * Fetches ephemeral free-tier TURN + STUN ICE servers strictly on-demand via Convex action.
 * Supports Cloudflare Calls TURN (`TURN_KEY_ID` + `TURN_KEY_API_TOKEN`) or Metered/OpenRelay
 * (`TURN_URL` + `TURN_USERNAME` + `TURN_CREDENTIAL`), falling back cleanly to public STUN.
 * Credentials are never hardcoded or committed in client code.
 */
export const getIceServers = action({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args): Promise<{ iceServers: IceServerConfig[]; hasTurnRelay: boolean }> => {
    await ctx.runQuery(internal.calls.verifyMemberForCall, { spaceId: args.spaceId });

    const baseStun: IceServerConfig[] = [
      { urls: "stun:stun.cloudflare.com:3478" },
      { urls: "stun:stun.l.google.com:19302" },
    ];

    const cfTurnKeyId = readConvexEnv("TURN_KEY_ID")?.trim();
    const cfTurnToken = readConvexEnv("TURN_KEY_API_TOKEN")?.trim();
    if (cfTurnKeyId && cfTurnToken) {
      try {
        const res = await fetch(
          `https://rtc.live.cloudflare.com/v1/turn/keys/${cfTurnKeyId}/credentials/generate-ice-servers`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${cfTurnToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ ttl: 3600 }),
          },
        );
        if (res.ok) {
          const data = (await res.json()) as { iceServers?: IceServerConfig[] };
          if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
            return { iceServers: data.iceServers, hasTurnRelay: true };
          }
        }
      } catch {
        // Fall through gracefully to env TURN or STUN
      }
    }

    const turnUrl = readConvexEnv("TURN_URL")?.trim();
    const turnUser = readConvexEnv("TURN_USERNAME")?.trim();
    const turnCred = readConvexEnv("TURN_CREDENTIAL")?.trim();
    if (turnUrl && turnUser && turnCred) {
      return {
        iceServers: [
          ...baseStun,
          { urls: turnUrl, username: turnUser, credential: turnCred },
        ],
        hasTurnRelay: true,
      };
    }

    return { iceServers: baseStun, hasTurnRelay: false };
  },
});

export const startCall = mutation({
  args: {
    spaceId: v.id("spaces"),
    kind: v.union(v.literal("audio"), v.literal("video")),
    offerSdp: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);
    if (!partnerId) throw new Error("Your partner has not joined this space yet.");

    const now = Date.now();
    const callId = await ctx.db.insert("calls", {
      spaceId: args.spaceId,
      callerId: userId,
      calleeId: partnerId,
      kind: args.kind,
      status: "ringing",
      offerSdp: args.offerSdp,
      iceCandidates: [],
      startedAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
      spaceId: args.spaceId,
      recipientId: partnerId,
      category: "call",
      genericBody: "Incoming call in Us.",
      targetRoute: `/calls/incoming?mode=${args.kind}&callId=${callId}`,
      isCall: true,
    });

    return { callId };
  },
});

export const sendSignal = mutation({
  args: {
    spaceId: v.id("spaces"),
    callId: v.id("calls"),
    offerSdp: v.optional(v.string()),
    answerSdp: v.optional(v.string()),
    iceCandidate: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const call = await ctx.db.get(args.callId);
    if (!call || call.spaceId !== args.spaceId) throw new Error("Call not found.");

    const nextCandidates = args.iceCandidate
      ? [
          ...(call.iceCandidates ?? []).slice(-60),
          { fromUserId: userId, candidate: args.iceCandidate, createdAt: Date.now() },
        ]
      : call.iceCandidates;

    await ctx.db.patch(call._id, {
      ...(args.offerSdp ? { offerSdp: args.offerSdp } : {}),
      ...(args.answerSdp ? { answerSdp: args.answerSdp, status: "connecting" as const } : {}),
      iceCandidates: nextCandidates,
    });
    return { ok: true };
  },
});

export const updateCallState = mutation({
  args: {
    spaceId: v.id("spaces"),
    callId: v.id("calls"),
    status: v.union(
      v.literal("connecting"),
      v.literal("connected"),
      v.literal("ended"),
      v.literal("missed"),
      v.literal("declined"),
      v.literal("failed"),
    ),
    durationSec: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const call = await ctx.db.get(args.callId);
    if (!call || call.spaceId !== args.spaceId) throw new Error("Call not found.");

    const wasTerminal = ["ended", "missed", "declined", "failed"].includes(call.status);
    const isTerminal = ["ended", "missed", "declined", "failed"].includes(args.status);
    const now = Date.now();
    const durationSec = args.durationSec ?? 0;

    await ctx.db.patch(call._id, {
      status: args.status,
      ...(isTerminal ? { endedAt: now, durationSec } : {}),
    });

    if (isTerminal && !wasTerminal) {
      const kindLabel = call.kind === "video" ? "Video call" : "Audio call";
      const summary =
        args.status === "ended"
          ? `${kindLabel} · ${Math.floor(durationSec / 60)}m ${durationSec % 60}s`
          : args.status === "missed"
            ? `Missed ${kindLabel.toLowerCase()}`
            : args.status === "declined"
              ? `${kindLabel} declined`
              : `${kindLabel} ended`;

      await ctx.db.insert("messages", {
        spaceId: args.spaceId,
        authorId: userId,
        clientId: `call-evt-${call._id}`,
        type: "call_event",
        body: summary,
        pinned: false,
        deliveredAt: now,
        createdAt: now,
      });
    }

    return { updated: true };
  },
});
