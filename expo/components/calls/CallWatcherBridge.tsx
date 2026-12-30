import { useQuery } from "convex/react";
import * as Notifications from "expo-notifications";
import { usePathname, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";

import { showIncomingTopAlert } from "@/components/ui/IncomingAlertBanner";
import { api } from "@/convex/_generated/api";
import { playNotificationChime } from "@/lib/sound";
import { useLiveUs } from "@/lib/useLiveUs";

/**
 * Listens for live incoming calls in Convex (both PWA & Native), registers Android's
 * high-priority `incoming-calls` notification channel, and routes notification taps cleanly.
 */
export function CallWatcherBridge() {
  const router = useRouter();
  const pathname = usePathname();
  const live = useLiveUs();
  const lastHandledCallId = useRef<string | null>(null);

  const activeCall = useQuery(
    api.calls.getActiveCall,
    live.isLive && live.spaceId ? { spaceId: live.spaceId } : "skip",
  );

  useEffect(() => {
    if (Platform.OS === "android") {
      void Notifications.setNotificationChannelAsync("incoming-calls", {
        name: "Incoming calls",
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 350, 250, 350],
        lightColor: "#F6C177",
        sound: "default",
      }).catch(() => {});
    }

    if (Platform.OS !== "web") {
      const sub = Notifications.addNotificationResponseReceivedListener((response) => {
        const route = response.notification.request.content.data?.route;
        if (typeof route === "string" && route.startsWith("/")) {
          router.push(route as never);
        }
      });
      return () => sub.remove();
    }
  }, [router]);

  useEffect(() => {
    if (!live.isLive || !activeCall) return;
    if (activeCall.status !== "ringing") return;
    if (activeCall.calleeId !== live.userId) return;
    if (pathname.startsWith("/calls/")) return;
    if (lastHandledCallId.current === activeCall._id) return;

    lastHandledCallId.current = activeCall._id;
    playNotificationChime("call");
    showIncomingTopAlert({
      title: `Incoming ${activeCall.kind} call`,
      body: `${live.partnerName} is calling you right now`,
      route: `/calls/incoming?mode=${activeCall.kind}&callId=${activeCall._id}`,
      kind: "call",
      playSound: false,
    });
    router.push(`/calls/incoming?mode=${activeCall.kind}&callId=${activeCall._id}`);
  }, [activeCall, live.isLive, live.partnerName, live.userId, pathname, router]);

  return null;
}
