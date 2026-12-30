import { useQuery } from "convex/react";
import { usePathname } from "expo-router";
import { useEffect, useRef } from "react";

import { showIncomingTopAlert } from "@/components/ui/IncomingAlertBanner";
import { api } from "@/convex/_generated/api";
import { heartbeatLubDubHaptic } from "@/lib/haptics";
import { playHeartbeatLubDub } from "@/lib/sound";
import { useLiveUs } from "@/lib/useLiveUs";

/**
 * Listens globally to partner live holds in `api.heartbeats.getState` so that the moment
 * the partner touches & holds their heart on any screen, this device pulses a gentle ~72 BPM
 * lub-dub haptic & sound loop (honoring mute, quiet hours, volume) and stops the instant they release.
 */
export function HeartbeatWatcherBridge() {
  const live = useLiveUs();
  const pathname = usePathname();
  const state = useQuery(
    api.heartbeats.getState,
    live.isLive && live.spaceId ? { spaceId: live.spaceId } : "skip",
  );

  const wasHoldingRef = useRef(false);
  const startedAtRef = useRef<number>(Date.now());
  const loopRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const partnerHolding = Boolean(live.isLive && state?.partnerHolding && !state?.myPaused);

    if (partnerHolding && !wasHoldingRef.current) {
      wasHoldingRef.current = true;
      startedAtRef.current = state?.partnerStartedAt ?? Date.now();

      const firePulse = () => {
        const heldSec = Math.max(0, (Date.now() - startedAtRef.current) / 1000);
        const intensity = Math.min(0.96, 0.4 + (heldSec / 12) * 0.56);
        heartbeatLubDubHaptic(intensity);
        playHeartbeatLubDub(intensity);
      };

      firePulse();
      loopRef.current = setInterval(firePulse, 833);

      if (!pathname.startsWith("/(tabs)/days") && pathname !== "/days") {
        showIncomingTopAlert({
          title: `${live.partnerName}'s heartbeat`,
          body: `${live.partnerName} is holding your heart — tap to feel it`,
          route: "/(tabs)/days",
          kind: "ping",
          playSound: false,
        });
      }
    } else if (!partnerHolding && wasHoldingRef.current) {
      wasHoldingRef.current = false;
      if (loopRef.current) {
        clearInterval(loopRef.current);
        loopRef.current = null;
      }
    }
  }, [live.isLive, live.partnerName, pathname, state?.myPaused, state?.partnerHolding, state?.partnerStartedAt]);

  useEffect(() => {
    return () => {
      if (loopRef.current) {
        clearInterval(loopRef.current);
        loopRef.current = null;
      }
    };
  }, []);

  return null;
}
