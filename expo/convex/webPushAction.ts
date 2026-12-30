"use node";

import { v } from "convex/values";
import * as webpush from "web-push";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";

export const sendWebPush = internalAction({
  args: {
    subscriptions: v.array(
      v.object({
        endpoint: v.string(),
        p256dh: v.string(),
        auth: v.string(),
      }),
    ),
    title: v.string(),
    body: v.string(),
    route: v.string(),
    badgeCount: v.optional(v.number()),
    isCall: v.optional(v.boolean()),
    tag: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
    const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
    const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:manthan@us.app";

    if (!publicKey || !privateKey || args.subscriptions.length === 0) {
      return { sent: 0 };
    }

    webpush.setVapidDetails(subject, publicKey, privateKey);

    const payload = JSON.stringify({
      title: args.title,
      body: args.body,
      route: args.route,
      badgeCount: args.badgeCount ?? 0,
      isCall: Boolean(args.isCall),
      tag: args.tag,
    });

    let sent = 0;
    for (const sub of args.subscriptions) {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload,
          { TTL: args.isCall ? 60 : 86400, urgency: args.isCall ? "high" : "normal" },
        );
        sent += 1;
      } catch (err: unknown) {
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          await ctx.runMutation(internal.notifications.removeExpiredWebPushEndpoint, {
            endpoint: sub.endpoint,
          });
        }
      }
    }

    return { sent };
  },
});
