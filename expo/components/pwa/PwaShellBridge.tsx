import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { usePathname, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";

import { showIncomingTopAlert } from "@/components/ui/IncomingAlertBanner";
import { GlassSheet, setAtmosphereRuntime, type MoodWeatherKind } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import { getLocalHour } from "@/convex/lib/security";
import { heartbeatHaptic, setHapticPreferences, tick } from "@/lib/haptics";
import { armWebAudio, setSoundPreferences } from "@/lib/sound";
import { useLiveChat, useLiveUs } from "@/lib/useLiveUs";
import {
  subscribeToWebPushFromUserTap,
  syncDirectAppBadge,
  type PwaRegistration,
} from "@/lib/webPush";

type SwEnv = {
  navigator?: {
    serviceWorker?: {
      register: (url: string) => Promise<PwaRegistration>;
      addEventListener: (ev: string, cb: (e: { data?: unknown }) => void) => void;
      removeEventListener: (ev: string, cb: (e: { data?: unknown }) => void) => void;
    };
  };
  location?: { reload: () => void };
};

export function PwaShellBridge() {
  const router = useRouter();
  const pathname = usePathname();
  const live = useLiveUs();
  const liveChat = useLiveChat();
  const [waitingWorker, setWaitingWorker] = useState<{ postMessage: (msg: unknown) => void } | null>(
    null,
  );
  const [dismissed, setDismissed] = useState(false);

  const msgSeededSpaceRef = useRef<string | null>(null);
  const knownMsgIdsRef = useRef<Set<string>>(new Set());
  const notifSeededSpaceRef = useRef<string | null>(null);
  const knownNotifIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    return armWebAudio();
  }, []);

  useEffect(() => {
    const prefs = live.spaceData?.preferences;
    const space = live.spaceData?.space;
    if (live.isLive && prefs) {
      const localHour = getLocalHour(Date.now(), prefs.timezone || "Asia/Kolkata");
      const inQuiet =
        prefs.quietHoursStartHour > prefs.quietHoursEndHour
          ? localHour >= prefs.quietHoursStartHour || localHour < prefs.quietHoursEndHour
          : localHour >= prefs.quietHoursStartHour && localHour < prefs.quietHoursEndHour;
      setSoundPreferences({
        enabled: prefs.soundsEnabled ?? true,
        volume: prefs.soundVolume ?? 0.78,
        inQuietHours: inQuiet,
        callsBreakQuietHours: prefs.callsBreakQuietHours ?? true,
      });
      setHapticPreferences({
        enabled: prefs.hapticsEnabled ?? true,
        inQuietHours: inQuiet,
      });
      const activeMood: MoodWeatherKind | null =
        space?.moodWeatherMood && space.moodWeatherExpiresAt && space.moodWeatherExpiresAt > Date.now()
          ? space.moodWeatherMood
          : null;
      setAtmosphereRuntime({
        weatherOverride: prefs.weatherOverride ?? "auto",
        seasonTheme: prefs.seasonTheme ?? "auto",
        moodWeather: activeMood,
      });

      if (activeMood && space?.moodWeatherExpiresAt) {
        const msLeft = Math.max(50, space.moodWeatherExpiresAt - Date.now() + 200);
        const revertTimer = setTimeout(() => {
          setAtmosphereRuntime({ moodWeather: null });
        }, Math.min(msLeft, 2_147_483_000));
        return () => clearTimeout(revertTimer);
      }
    }
  }, [live.isLive, live.spaceData?.preferences, live.spaceData?.space]);

  const recentNotifications = usePaginatedQuery(
    api.notifications.listNotifications,
    live.isLive && live.spaceId ? { spaceId: live.spaceId } : "skip",
    { initialNumItems: 10 },
  );

  useEffect(() => {
    if (!live.isLive || !live.spaceId || !live.userId) return;
    if (liveChat.chatStatus === "LoadingFirstPage") return;

    if (msgSeededSpaceRef.current !== live.spaceId) {
      msgSeededSpaceRef.current = live.spaceId;
      // Seed historical messages so cold-start doesn't replay old inbox items,
      // while keeping brand-new messages created right around/after mount eligible for top alert.
      const cutoff = Date.now() - 2500;
      knownMsgIdsRef.current = new Set(
        liveChat.chatMessages
          .filter((m) => m.createdAt < cutoff || m.authorId === live.userId || Boolean(m.seenAt))
          .map((m) => m._id),
      );
      if (liveChat.chatMessages.every((m) => knownMsgIdsRef.current.has(m._id))) {
        return;
      }
    }

    const inChat = pathname === "/chat" || pathname === "/(tabs)/chat";
    const prefs = live.spaceData?.preferences;
    let inQuiet = false;
    if (prefs && prefs.quietHoursStartHour !== prefs.quietHoursEndHour) {
      const h = getLocalHour(Date.now(), prefs.timezone || "Asia/Kolkata");
      inQuiet =
        prefs.quietHoursStartHour > prefs.quietHoursEndHour
          ? h >= prefs.quietHoursStartHour || h < prefs.quietHoursEndHour
          : h >= prefs.quietHoursStartHour && h < prefs.quietHoursEndHour;
    }

    for (const msg of liveChat.chatMessages) {
      if (knownMsgIdsRef.current.has(msg._id)) continue;
      knownMsgIdsRef.current.add(msg._id);
      if (msg.authorId !== live.userId && !msg.seenAt && !inChat && !inQuiet) {
        tick();
        const preview =
          msg.type === "photo"
            ? "Sent a photo"
            : msg.type === "voice"
              ? "Sent a voice note"
              : msg.body || "Sent a message";
        showIncomingTopAlert({
          title: `${live.partnerName} sent a message`,
          body: preview,
          route: "/(tabs)/chat",
          kind: "message",
        });
      }
    }
  }, [liveChat.chatMessages, liveChat.chatStatus, live.isLive, live.partnerName, live.spaceData?.preferences, live.spaceId, live.userId, pathname]);

  useEffect(() => {
    if (!live.isLive || !live.spaceId || !live.userId) return;
    if (recentNotifications.status === "LoadingFirstPage") return;

    if (notifSeededSpaceRef.current !== live.spaceId) {
      notifSeededSpaceRef.current = live.spaceId;
      const cutoff = Date.now() - 2500;
      knownNotifIdsRef.current = new Set(
        recentNotifications.results
          .filter((n) => n.createdAt < cutoff || Boolean(n.readAt))
          .map((n) => n._id),
      );
      if (recentNotifications.results.every((n) => knownNotifIdsRef.current.has(n._id))) {
        return;
      }
    }

    const prefs = live.spaceData?.preferences;
    let inQuiet = false;
    if (prefs && prefs.quietHoursStartHour !== prefs.quietHoursEndHour) {
      const h = getLocalHour(Date.now(), prefs.timezone || "Asia/Kolkata");
      inQuiet =
        prefs.quietHoursStartHour > prefs.quietHoursEndHour
          ? h >= prefs.quietHoursStartHour || h < prefs.quietHoursEndHour
          : h >= prefs.quietHoursStartHour && h < prefs.quietHoursEndHour;
    }

    for (const n of recentNotifications.results) {
      if (knownNotifIdsRef.current.has(n._id)) continue;
      knownNotifIdsRef.current.add(n._id);
      if (n.readAt) continue;
      if (n.category === "message" || n.category === "call") continue;
      if (inQuiet && n.category !== "security") continue;
      if (n.category === "ping") heartbeatHaptic();
      else tick();
      showIncomingTopAlert({
        title: `Us · ${n.category.replace(/_/g, " ")}`,
        body: n.genericBody,
        route: n.targetRoute,
        kind: n.category === "ping" ? "ping" : "general",
      });
    }
  }, [live.isLive, live.spaceData?.preferences, live.spaceId, live.userId, pathname, recentNotifications.results, recentNotifications.status]);

  const directBadgeCount = useQuery(
    api.notifications.getDirectBadgeCount,
    live.isLive && live.spaceId ? { spaceId: live.spaceId } : "skip",
  );
  const vapidPublicKey = useQuery(
    api.notifications.getVapidPublicKey,
    live.isAuthenticated ? {} : "skip",
  );
  const saveWebSub = useMutation(api.notifications.saveWebPushSubscription);

  useEffect(() => {
    if (Platform.OS !== "web" || directBadgeCount === undefined) return;
    void syncDirectAppBadge(directBadgeCount);
  }, [directBadgeCount]);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const g = globalThis as unknown as SwEnv;
    const sw = g.navigator?.serviceWorker;
    if (!sw) return;

    let mounted = true;
    sw.register("/sw.js")
      .then((reg) => {
        if (!mounted) return;
        const hasController = Boolean((sw as { controller?: unknown }).controller);
        if (hasController && reg.waiting) setWaitingWorker(reg.waiting);
        reg.addEventListener("updatefound", () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (hasController && worker.state === "installed" && reg.waiting && mounted) {
              setWaitingWorker(reg.waiting);
            }
          });
        });
      })
      .catch(() => {});

    const onMessage = (event: { data?: unknown }) => {
      const data = event.data as { type?: string; route?: string } | undefined;
      if (!data) return;
      if (data.type === "US_NAVIGATE" && data.route) {
        router.push(data.route as never);
      } else if (data.type === "US_PUSH_ROTATION_NEEDED" && vapidPublicKey && live.isAuthenticated) {
        void subscribeToWebPushFromUserTap(vapidPublicKey)
          .then((sub) => saveWebSub({ spaceId: live.spaceId, ...sub }))
          .catch(() => {});
      }
    };

    sw.addEventListener("message", onMessage);
    return () => {
      mounted = false;
      sw.removeEventListener("message", onMessage);
    };
  }, [live.isAuthenticated, live.spaceId, router, saveWebSub, vapidPublicKey]);

  if (Platform.OS !== "web" || !waitingWorker || dismissed) return null;

  return (
    <View pointerEvents="box-none" className="absolute left-4 right-4 top-3 z-50 items-center">
      <GlassSheet
        variant="elevated"
        className="w-full max-w-[440px] flex-row items-center justify-between px-4 py-2.5"
        style={{ borderRadius: 22 }}
      >
        <Text className="flex-1 pr-3 text-[13px] font-medium text-foreground">
          A gentle update for US is ready.
        </Text>
        <View className="flex-row items-center gap-2">
          <Pressable
            onPress={() => setDismissed(true)}
            className="rounded-full px-2.5 py-1.5"
          >
            <Text className="text-[12px] text-muted-foreground">Later</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              waitingWorker.postMessage({ type: "SKIP_WAITING" });
              const g = globalThis as unknown as SwEnv;
              setTimeout(() => g.location?.reload(), 200);
            }}
            className="rounded-full bg-primary px-3.5 py-1.5"
          >
            <Text className="text-[12px] font-semibold text-primary-foreground">Refresh</Text>
          </Pressable>
        </View>
      </GlassSheet>
    </View>
  );
}
