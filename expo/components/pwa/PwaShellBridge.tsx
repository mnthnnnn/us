import { useMutation, useQuery } from "convex/react";
import { usePathname, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { showIncomingTopAlert } from "@/components/ui/IncomingAlertBanner";
import { GlassSheet, setAtmosphereRuntime, type MoodWeatherKind } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import { getLocalHour } from "@/convex/lib/security";
import { heartbeatHaptic, setHapticPreferences, tick } from "@/lib/haptics";
import { armWebAudio, setSoundPreferences } from "@/lib/sound";
import { useLiveUs } from "@/lib/useLiveUs";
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
  const insets = useSafeAreaInsets();
  const live = useLiveUs();
  const [waitingWorker, setWaitingWorker] = useState<{ postMessage: (msg: unknown) => void } | null>(
    null,
  );
  const [dismissed, setDismissed] = useState(false);

  const msgSeededSpaceRef = useRef<string | null>(null);
  const lastAlertedMsgIdRef = useRef<string | null>(null);
  const notifSeededSpaceRef = useRef<string | null>(null);
  const lastAlertedNotifIdRef = useRef<string | null>(null);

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

  const latestIncomingMessage = live.homeSummary?.latestIncomingMessage;
  const latestUnreadNotification = live.homeSummary?.latestUnreadNotification;
  const directBadgeCount = live.homeSummary?.directBadgeCount;

  useEffect(() => {
    if (!live.isLive || !live.spaceId || !live.userId || live.homeSummary === undefined) return;
    if (msgSeededSpaceRef.current !== live.spaceId) {
      msgSeededSpaceRef.current = live.spaceId;
      const cutoff = Date.now() - 2500;
      if (
        latestIncomingMessage &&
        (latestIncomingMessage.createdAt < cutoff ||
          latestIncomingMessage.authorId === live.userId ||
          Boolean(latestIncomingMessage.seenAt))
      ) {
        lastAlertedMsgIdRef.current = latestIncomingMessage._id;
        return;
      }
    }

    if (!latestIncomingMessage || lastAlertedMsgIdRef.current === latestIncomingMessage._id) return;
    lastAlertedMsgIdRef.current = latestIncomingMessage._id;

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

    if (
      latestIncomingMessage.authorId !== live.userId &&
      !latestIncomingMessage.seenAt &&
      !inChat &&
      !inQuiet
    ) {
      tick();
      const preview =
        latestIncomingMessage.type === "photo"
          ? "Sent a photo"
          : latestIncomingMessage.type === "voice"
            ? "Sent a voice note"
            : latestIncomingMessage.body || "Sent a message";
      showIncomingTopAlert({
        title: `${live.partnerName} sent a message`,
        body: preview,
        route: "/(tabs)/chat",
        kind: "message",
      });
    }
  }, [
    latestIncomingMessage,
    live.homeSummary,
    live.isLive,
    live.partnerName,
    live.spaceData?.preferences,
    live.spaceId,
    live.userId,
    pathname,
  ]);

  useEffect(() => {
    if (!live.isLive || !live.spaceId || !live.userId || live.homeSummary === undefined) return;
    if (notifSeededSpaceRef.current !== live.spaceId) {
      notifSeededSpaceRef.current = live.spaceId;
      const cutoff = Date.now() - 2500;
      if (latestUnreadNotification && latestUnreadNotification.createdAt < cutoff) {
        lastAlertedNotifIdRef.current = latestUnreadNotification._id;
        return;
      }
    }

    if (!latestUnreadNotification || lastAlertedNotifIdRef.current === latestUnreadNotification._id) return;
    lastAlertedNotifIdRef.current = latestUnreadNotification._id;

    const prefs = live.spaceData?.preferences;
    let inQuiet = false;
    if (prefs && prefs.quietHoursStartHour !== prefs.quietHoursEndHour) {
      const h = getLocalHour(Date.now(), prefs.timezone || "Asia/Kolkata");
      inQuiet =
        prefs.quietHoursStartHour > prefs.quietHoursEndHour
          ? h >= prefs.quietHoursStartHour || h < prefs.quietHoursEndHour
          : h >= prefs.quietHoursStartHour && h < prefs.quietHoursEndHour;
    }
    if (inQuiet && latestUnreadNotification.category !== "security") return;

    if (latestUnreadNotification.category === "ping") heartbeatHaptic();
    else tick();
    showIncomingTopAlert({
      title: `Us · ${latestUnreadNotification.category.replace(/_/g, " ")}`,
      body: latestUnreadNotification.genericBody,
      route: latestUnreadNotification.targetRoute,
      kind: latestUnreadNotification.category === "ping" ? "ping" : "general",
    });
  }, [
    latestUnreadNotification,
    live.homeSummary,
    live.isLive,
    live.spaceData?.preferences,
    live.spaceId,
    live.userId,
  ]);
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
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", left: 16, right: 16, bottom: Math.max(98, 92 + insets.bottom), zIndex: 50, alignItems: "center" }}
    >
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
