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

export const BASE_STUN_SERVERS: IceServerConfig[] = [
  { urls: "stun:stun.cloudflare.com:3478" },
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

export function mergeStunAndTurnServers(turnServers: IceServerConfig[]): IceServerConfig[] {
  const merged: IceServerConfig[] = [...BASE_STUN_SERVERS];
  const seen = new Set<string>(
    BASE_STUN_SERVERS.map((s) => `${Array.isArray(s.urls) ? s.urls.join(",") : s.urls}`),
  );
  for (const s of turnServers) {
    const urlsKey = `${Array.isArray(s.urls) ? s.urls.join(",") : s.urls}:${s.username ?? ""}`;
    if (!s.urls || seen.has(urlsKey)) continue;
    seen.add(urlsKey);
    merged.push(s);
  }
  return merged;
}

export async function resolveIceServers(
  getEnv: (name: string) => string | undefined = readConvexEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<{ iceServers: IceServerConfig[]; hasTurnRelay: boolean; provider: string }> {
  const collectedTurn: IceServerConfig[] = [];
  const activeProviders: string[] = [];

  // 1) Cloudflare Realtime TURN (1,000 GB/month free tier, ephemeral per-call credentials)
  const cfTurnKeyId = getEnv("TURN_KEY_ID")?.trim();
  const cfTurnToken = getEnv("TURN_KEY_API_TOKEN")?.trim();
  if (cfTurnKeyId && cfTurnToken) {
    try {
      const res = await fetchImpl(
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
        const data = (await res.json()) as {
          iceServers?: IceServerConfig | IceServerConfig[];
        };
        const list = Array.isArray(data.iceServers)
          ? data.iceServers
          : data.iceServers
            ? [data.iceServers]
            : [];
        if (list.length > 0) {
          collectedTurn.push(...list);
          activeProviders.push("cloudflare-turn");
        }
      }
    } catch {
      // Fall through cleanly to secondary TURN / STUN
    }
  }

  // 2) Metered Free TURN API (no-card free monthly TURN pool)
  const meteredDomain = getEnv("METERED_DOMAIN")?.trim();
  const meteredApiKey = getEnv("METERED_API_KEY")?.trim();
  if (meteredDomain && meteredApiKey) {
    try {
      const res = await fetchImpl(
        `https://${meteredDomain.replace(/^https?:\/\//, "").replace(/\/+$/, "")}/api/v1/turn/credentials?apiKey=${encodeURIComponent(meteredApiKey)}`,
      );
      if (res.ok) {
        const list = (await res.json()) as IceServerConfig[];
        if (Array.isArray(list) && list.length > 0) {
          collectedTurn.push(...list);
          activeProviders.push("metered-turn");
        }
      }
    } catch {
      // Fall through cleanly
    }
  }

  // 3) Static / multi-transport TURN URLs (UDP 3478 + TCP 80/443 + TLS turns:443)
  const rawTurnUrls = (getEnv("TURN_URLS") || getEnv("TURN_URL"))?.trim();
  const turnUser = getEnv("TURN_USERNAME")?.trim();
  const turnCred = getEnv("TURN_CREDENTIAL")?.trim();
  if (rawTurnUrls && turnUser && turnCred) {
    const urls = rawTurnUrls
      .split(",")
      .map((u) => u.trim())
      .filter(Boolean);
    if (urls.length > 0) {
      collectedTurn.push({
        urls: urls.length === 1 ? urls[0] : urls,
        username: turnUser,
        credential: turnCred,
      });
      activeProviders.push("custom-turn");
    }
  }

  const hasTurnRelay = collectedTurn.length > 0;
  return {
    iceServers: mergeStunAndTurnServers(collectedTurn),
    hasTurnRelay,
    provider: hasTurnRelay ? `stun+${activeProviders.join("+")}` : "stun-only",
  };
}

export const getCallNetworkStatus = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const hasCloudflareTurn = Boolean(readConvexEnv("TURN_KEY_ID")?.trim() && readConvexEnv("TURN_KEY_API_TOKEN")?.trim());
    const hasMeteredTurn = Boolean(readConvexEnv("METERED_DOMAIN")?.trim() && readConvexEnv("METERED_API_KEY")?.trim());
    const hasCustomTurn = Boolean((readConvexEnv("TURN_URLS") || readConvexEnv("TURN_URL"))?.trim() && readConvexEnv("TURN_USERNAME")?.trim() && readConvexEnv("TURN_CREDENTIAL")?.trim());
    const hasTurnRelay = hasCloudflareTurn || hasMeteredTurn || hasCustomTurn;
    return {
      hasTurnRelay,
      provider: hasCloudflareTurn
        ? "STUN + Cloudflare TURN"
        : hasMeteredTurn
          ? "STUN + Metered TURN"
          : hasCustomTurn
            ? "STUN + Custom TURN"
            : "STUN Direct",
    };
  },
});

/**
 * Fetches combined STUN + ephemeral TURN ICE servers strictly on-demand via Convex action.
 * Credentials are never hardcoded or committed in client code.
 */
export const getIceServers = action({
  args: { spaceId: v.id("spaces") },
  handler: async (
    ctx,
    args,
  ): Promise<{ iceServers: IceServerConfig[]; hasTurnRelay: boolean; provider: string }> => {
    await ctx.runQuery(internal.calls.verifyMemberForCall, { spaceId: args.spaceId });
    return resolveIceServers();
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
    // End any dangling ringing calls in this space before placing a fresh call so partner never sees stale rings.
    const recentCalls = await ctx.db
      .query("calls")
      .withIndex("by_space_started", (q) => q.eq("spaceId", args.spaceId))
      .order("desc")
      .take(5);
    await Promise.all(
      recentCalls
        .filter((c) => c.status === "ringing")
        .map((c) => ctx.db.patch(c._id, { status: "missed", endedAt: now })),
    );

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
      callId,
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
    iceCandidatesBatch: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const call = await ctx.db.get(args.callId);
    if (!call || call.spaceId !== args.spaceId) throw new Error("Call not found.");
    if (["ended", "missed", "declined", "failed"].includes(call.status)) {
      return { ok: false, ended: true };
    }

    const incomingCands = [
      ...(args.iceCandidate ? [args.iceCandidate] : []),
      ...(args.iceCandidatesBatch ?? []),
    ];
    const now = Date.now();
    const nextCandidates =
      incomingCands.length > 0
        ? [
            ...(call.iceCandidates ?? []),
            ...incomingCands.map((candidate) => ({
              fromUserId: userId,
              candidate,
              createdAt: now,
            })),
          ].slice(-70)
        : call.iceCandidates;

    await ctx.db.patch(call._id, {
      ...(args.offerSdp ? { offerSdp: args.offerSdp } : {}),
      ...(args.answerSdp && call.status === "ringing"
        ? { answerSdp: args.answerSdp, status: "connecting" as const }
        : args.answerSdp
          ? { answerSdp: args.answerSdp }
          : {}),
      iceCandidates: nextCandidates,
    });
    return { ok: true, ended: false };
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
    // Never allow a late Accept/Connecting update to revive a call that the caller already cut/cancelled.
    if (wasTerminal) {
      return { updated: false, alreadyEnded: true, status: call.status };
    }

    const isTerminal = ["ended", "missed", "declined", "failed"].includes(args.status);
    const now = Date.now();
    const durationSec = args.durationSec ?? 0;

    await ctx.db.patch(call._id, {
      status: args.status,
      ...(isTerminal ? { endedAt: now, durationSec } : {}),
    });

    if (isTerminal) {
      // Clear pending incoming-call notifications on both members once a call ends or is cut.
      const [callerNotifs, calleeNotifs] = await Promise.all([
        ctx.db
          .query("notifications")
          .withIndex("by_recipient_created", (q) => q.eq("recipientId", call.callerId))
          .order("desc")
          .take(20),
        ctx.db
          .query("notifications")
          .withIndex("by_recipient_created", (q) => q.eq("recipientId", call.calleeId))
          .order("desc")
          .take(20),
      ]);
      const staleCallNotifs = [...callerNotifs, ...calleeNotifs].filter(
        (n) => n.spaceId === args.spaceId && n.category === "call" && !n.readAt,
      );
      if (staleCallNotifs.length > 0) {
        await Promise.all(staleCallNotifs.map((n) => ctx.db.delete(n._id)));
      }
    }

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

    return { updated: true, alreadyEnded: false, status: args.status };
  },
});
