import { useMutation, useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Platform, Text, View } from "react-native";

import { Toggle } from "@/components/native/Toggle";
import { showIncomingTopAlert } from "@/components/ui/IncomingAlertBanner";
import { GlassPill } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import {
  AppBack,
  PageTitle,
  PaperDivider,
  PaperPage,
  PrimaryAction,
  QuietAction,
  SectionHeading,
  UsCard,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { heartbeatHaptic, setHapticPreferences, success, tick } from "@/lib/haptics";
import { registerForExpoPushToken } from "@/lib/push";
import { playSoundCue, setSoundPreferences, type UsSoundCue } from "@/lib/sound";
import { useLiveUs } from "@/lib/useLiveUs";
import { subscribeToWebPushFromUserTap } from "@/lib/webPush";

export default function NotificationsSettingsScreen() {
  const router = useRouter();
  const live = useLiveUs();
  const isLive = live.isLive;
  const updatePrefs = useMutation(api.spaces.updatePreferences);
  const saveWebSub = useMutation(api.notifications.saveWebPushSubscription);
  const registerPushToken = useMutation(api.notifications.registerPushToken);
  const vapidPublicKey = useQuery(
    api.notifications.getVapidPublicKey,
    live.isAuthenticated ? {} : "skip",
  );
  const { state, updateNotifications } = useDemo();
  const [pushBusy, setPushBusy] = useState(false);
  const [pushStatus, setPushStatus] = useState<string | null>(null);
  const [pushError, setPushError] = useState<string | null>(null);

  const handleEnablePush = async () => {
    setPushError(null);
    setPushStatus(null);
    setPushBusy(true);
    try {
      if (Platform.OS === "web") {
        if (!vapidPublicKey) {
          throw new Error("Sign into your Us account first so push keys load from Convex.");
        }
        const sub = await subscribeToWebPushFromUserTap(vapidPublicKey);
        await saveWebSub({
          spaceId: live.spaceId,
          endpoint: sub.endpoint,
          p256dh: sub.p256dh,
          auth: sub.auth,
          userAgent: sub.userAgent,
        });
      } else {
        const res = await registerForExpoPushToken();
        if (!res) throw new Error("Push permission was denied on this phone.");
        await registerPushToken({
          spaceId: live.spaceId,
          token: res.token,
          platform: res.platform,
        });
      }
      success();
      setPushStatus("Push notifications active for this device ✓");
    } catch (e) {
      setPushError(e instanceof Error ? e.message : "Could not enable push notifications.");
    } finally {
      setPushBusy(false);
    }
  };

  const livePrefs = live.spaceData?.preferences;
  const quietHoursEnabled = isLive && livePrefs
    ? livePrefs.quietHoursStartHour !== livePrefs.quietHoursEndHour
    : true;
  const n = isLive && livePrefs
    ? {
        lockScreenGenericOnly: livePrefs.lockScreenGenericOnly,
        dailyQuestionReminder: livePrefs.dailyQuestionReminder,
        littleWindowUpdates: livePrefs.littleWindowUpdates,
        thinkingOfYouPing: livePrefs.thinkingOfYouPing,
        letterUnlocks: livePrefs.letterUnlocks,
        importantDates: livePrefs.importantDates,
        callsBreakQuietHours: livePrefs.callsBreakQuietHours,
        goalEncouragements: livePrefs.goalEncouragements,
        quietHoursLabel: quietHoursEnabled
          ? `${livePrefs.quietHoursStartHour}:00 – ${livePrefs.quietHoursEndHour}:00 (${livePrefs.timezone})`
          : "Off (active 24h)",
      }
    : {
        ...state.notifications,
        goalEncouragements: false,
        quietHoursLabel: `${state.notifications.quietHoursStart} – ${state.notifications.quietHoursEnd}`,
      };

  const patchPref = (patch: Record<string, boolean>) => {
    tick();
    if (isLive && live.spaceId) {
      void updatePrefs({ spaceId: live.spaceId, ...patch }).catch(() => {});
    } else {
      updateNotifications(patch);
    }
  };

  return (
    <PaperPage>
      <AppBack />
      <PageTitle
        eyebrow="Notification budget"
        title="Rare, gentle, easy to silence"
        detail="Attention is the scarcest thing the app spends. At most one gentle daily-question reminder — never a re-nudge."
      />

      <SectionHeading title="This device push status" />
      <UsCard className="mb-5 gap-3 p-5">
        <Text className="text-[14px] leading-5 text-muted-foreground">
          Tap once to register this phone or browser with Convex for lock-screen Web Push / Expo Push alerts.
        </Text>
        {pushStatus ? <Text className="text-[13px] font-semibold text-rose">{pushStatus}</Text> : null}
        {pushError ? <Text className="text-[13px] text-destructive">{pushError}</Text> : null}
        <PrimaryAction
          label={pushBusy ? "Activating..." : "Enable push notifications"}
          disabled={pushBusy}
          onPress={() => void handleEnablePush()}
        />
        <QuietAction
          label="Test alert popup & chime"
          icon="bell"
          onPress={() => {
            showIncomingTopAlert({
              title: "New message in Us",
              body: "Notification popup & chime sound are active ✓",
              route: "/(tabs)/chat",
              kind: "message",
            });
          }}
        />
      </UsCard>

      <SectionHeading title="Lock-screen preview" />
      <UsCard className="mb-5 gap-2">
        <Text className="text-[12px] font-semibold tracking-[1.2px] text-muted-foreground">
          GENERIC PAYLOAD BY DEFAULT
        </Text>
        <View className="rounded-control bg-muted px-4 py-3">
          <Text className="text-[14px] font-semibold text-foreground">Us</Text>
          <Text className="text-[14px] text-muted-foreground">
            {n.lockScreenGenericOnly
              ? "Something new in Us."
              : "Your partner answered today's question — open when you're ready."}
          </Text>
        </View>
        <View className="pt-2">
          <Toggle
            label="Generic lock-screen text only"
            detail="Never show letter, answer, or moment content on lock screens"
            value={n.lockScreenGenericOnly}
            onChange={(v) => patchPref({ lockScreenGenericOnly: v })}
          />
        </View>
      </UsCard>

      <SectionHeading title="Categories" />
      <UsCard className="gap-2">
        <Toggle
          label="Daily question (1 gentle reminder)"
          detail="Never re-nudges if you skip a day"
          value={n.dailyQuestionReminder}
          onChange={(v) => patchPref({ dailyQuestionReminder: v })}
        />
        <PaperDivider />
        <Toggle
          label="Little Window updates"
          detail="When a new small moment arrives"
          value={n.littleWindowUpdates}
          onChange={(v) => patchPref({ littleWindowUpdates: v })}
        />
        <PaperDivider />
        <Toggle
          label="Thinking-of-you ping"
          detail="Gently rate-limited warm signal"
          value={n.thinkingOfYouPing}
          onChange={(v) => patchPref({ thinkingOfYouPing: v })}
        />
        <PaperDivider />
        <Toggle
          label="Letter & capsule unlocks"
          detail="Only once the server unlock time arrives"
          value={n.letterUnlocks}
          onChange={(v) => patchPref({ letterUnlocks: v })}
        />
        <PaperDivider />
        <Toggle
          label="Important dates"
          detail="Soft opt-in reminders for your anniversary & birthdays"
          value={n.importantDates}
          onChange={(v) => patchPref({ importantDates: v })}
        />
        <PaperDivider />
        <Toggle
          label="Goal encouragements"
          detail="Notes of warmth on Our Future"
          value={n.goalEncouragements}
          onChange={(v) => patchPref({ goalEncouragements: v })}
        />
        <PaperDivider />
        <Toggle
          label="Calls break quiet hours"
          detail="Let incoming calls ring even overnight"
          value={n.callsBreakQuietHours}
          onChange={(v) => patchPref({ callsBreakQuietHours: v })}
        />
      </UsCard>

      <SectionHeading title="Custom Sounds & Heartbeat Haptics" />
      <UsCard className="mb-5 gap-3 p-5">
        <Toggle
          label="Soft sounds"
          detail="Heartbeat ping, glass pop, petal chime, seal crack & warm marimba call"
          value={isLive ? livePrefs?.soundsEnabled ?? true : true}
          onChange={(v) => {
            setSoundPreferences({ enabled: v });
            if (isLive && live.spaceId) {
              void updatePrefs({ spaceId: live.spaceId, soundsEnabled: v }).catch(() => {});
            }
          }}
        />
        <PaperDivider />
        <Toggle
          label="Heartbeat & soft haptics"
          detail="Double-thump ping, heart burst, tab tick & soft error pulse"
          value={isLive ? livePrefs?.hapticsEnabled ?? true : true}
          onChange={(v) => {
            setHapticPreferences({ enabled: v });
            if (isLive && live.spaceId) {
              void updatePrefs({ spaceId: live.spaceId, hapticsEnabled: v }).catch(() => {});
            }
          }}
        />
        <PaperDivider />
        <Text className="text-[12px] font-semibold tracking-[0.8px] text-muted-foreground">
          SOUND VOLUME
        </Text>
        <View className="flex-row gap-2">
          {[
            { label: "Soft", val: 0.4 },
            { label: "Balanced", val: 0.78 },
            { label: "Clear", val: 1.0 },
          ].map((opt) => {
            const cur = isLive ? livePrefs?.soundVolume ?? 0.78 : 0.78;
            const active = Math.abs(cur - opt.val) < 0.15;
            return (
              <GlassPill
                key={opt.label}
                active={active}
                accent={active}
                onPress={() => {
                  setSoundPreferences({ volume: opt.val });
                  playSoundCue("petal", true);
                  if (isLive && live.spaceId) {
                    void updatePrefs({ spaceId: live.spaceId, soundVolume: opt.val }).catch(() => {});
                  }
                }}
                className="flex-1 min-h-[38px]"
              >
                <Text className="text-[12.5px] font-semibold text-foreground">{opt.label}</Text>
              </GlassPill>
            );
          })}
        </View>
        <Text className="mt-1 text-[12px] font-semibold tracking-[0.8px] text-muted-foreground">
          PREVIEW EACH CUSTOM CUE
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {(
            [
              ["ping", "Heartbeat ping"],
              ["message", "Glass pop"],
              ["petal", "Petal heart"],
              ["seal", "Wax seal"],
              ["pageTurn", "Page turn"],
              ["reveal", "Reveal sweep"],
              ["call", "Call marimba"],
              ["success", "Saved tick"],
            ] as [UsSoundCue, string][]
          ).map(([cue, label]) => (
            <GlassPill
              key={cue}
              onPress={() => {
                if (cue === "ping") heartbeatHaptic();
                else tick();
                playSoundCue(cue, true);
              }}
              className="min-h-[34px] px-3 py-1"
            >
              <Text className="text-[12px] font-medium text-foreground">{label}</Text>
            </GlassPill>
          ))}
        </View>
      </UsCard>

      <SectionHeading title="Quiet hours (overnight silence)" />
      <UsCard className="mb-5 gap-2 p-5">
        <Toggle
          label="Overnight quiet hours"
          detail={n.quietHoursLabel}
          value={quietHoursEnabled}
          onChange={(enabled) => {
            tick();
            if (isLive && live.spaceId) {
              void updatePrefs({
                spaceId: live.spaceId,
                quietHoursStartHour: enabled ? 22 : 0,
                quietHoursEndHour: enabled ? 8 : 0,
              }).catch(() => {});
            }
          }}
        />
        <Text className="mt-1 text-[13px] leading-5 text-muted-foreground">
          Notifications pause automatically during quiet hours unless Calls break quiet hours is on.
        </Text>
      </UsCard>

      {Platform.OS === "web" ? (
        <UsCard className="gap-2">
          <Text className="text-[12px] font-semibold tracking-[1.2px] text-muted-foreground">
            IPHONE HOME SCREEN & WEB PUSH
          </Text>
          <Text className="text-[14px] leading-5 text-muted-foreground">
            Install US on your iPhone Home Screen and tap to grant Web Push permission cleanly.
          </Text>
          <QuietAction
            label="Open iPhone PWA & Web Push guide"
            icon="iphone"
            onPress={() => router.push("/settings/pwa-install")}
          />
        </UsCard>
      ) : null}
    </PaperPage>
  );
}
