import { useMutation, useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { Toggle } from "@/components/native/Toggle";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  AppBack,
  PageTitle,
  PaperDivider,
  PaperPage,
  QuietAction,
  SectionHeading,
  SoftInput,
  UsCard,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { success, tick } from "@/lib/haptics";
import { useLiveUs } from "@/lib/useLiveUs";

function LivePrivacyControls({
  spaceId,
  initialKeepOriginal,
  initialAppLockEnabled,
  initialLockTiming,
}: {
  spaceId: Id<"spaces">;
  initialKeepOriginal: boolean;
  initialAppLockEnabled: boolean;
  initialLockTiming: "immediately" | "1m" | "1h";
}) {
  const router = useRouter();
  const updatePrefs = useMutation(api.spaces.updatePreferences);
  const setAppLockPin = useMutation(api.spaces.setAppLockPin);
  const revokeDevice = useMutation(api.spaces.revokeDeviceSession);
  const sessions = useQuery(api.spaces.listDeviceSessions, { spaceId });

  const [pinDraft, setPinDraft] = useState("");
  const [pinSaved, setPinSaved] = useState(false);

  return (
    <>
      <SectionHeading title="On-device app lock" />
      <UsCard className="gap-3">
        <Toggle
          label="Require Secret Date PIN Lock"
          detail="Drag-to-merge circles or our 4-digit secret date (default 29 · 06)"
          value={initialAppLockEnabled}
          onChange={(v) => {
            tick();
            void updatePrefs({ spaceId, appLockEnabled: v }).catch(() => {});
          }}
        />
        <View className="gap-1.5">
          <Text className="text-[13px] text-muted-foreground">Lock timing</Text>
          <View className="flex-row gap-2">
            {(
              [
                { key: "immediately", label: "Immediately" },
                { key: "1m", label: "After 1 min" },
                { key: "1h", label: "After 1 hour" },
              ] as const
            ).map((opt) => {
              const active = initialLockTiming === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => {
                    tick();
                    void updatePrefs({ spaceId, appLockTiming: opt.key }).catch(() => {});
                  }}
                  className={`flex-1 items-center rounded-control py-2 ${
                    active ? "bg-primary" : "bg-muted"
                  }`}
                >
                  <Text
                    className={`text-[12px] font-medium ${
                      active ? "text-primary-foreground" : "text-foreground"
                    }`}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View className="flex-row items-center gap-2">
          <SoftInput
            keyboardType="numeric"
            maxLength={4}
            secureTextEntry
            value={pinDraft}
            onChangeText={setPinDraft}
            placeholder="Secret date (4 digits, default 2906)"
            className="flex-1"
          />
          <QuietAction
            label={pinSaved ? "Saved" : "Save date"}
            onPress={() => {
              if (pinDraft.replace(/\D/g, "").length !== 4) return;
              void setAppLockPin({ spaceId, pin: pinDraft }).then(() => {
                success();
                setPinDraft("");
                setPinSaved(true);
                setTimeout(() => setPinSaved(false), 2000);
              });
            }}
          />
        </View>
        <QuietAction label="Open merge & date lock" icon="lock" onPress={() => router.push("/lock")} />
      </UsCard>

      <SectionHeading title="Media compression" />
      <UsCard className="gap-2">
        <Toggle
          label="Keep original quality"
          detail="Off by default: photos compress crisply (~140-240 KB WebP @ <=1920px, zero visible blur) before R2 upload"
          value={initialKeepOriginal}
          onChange={(v) => {
            tick();
            void updatePrefs({ spaceId, keepOriginalQuality: v }).catch(() => {});
          }}
        />
      </UsCard>

      <SectionHeading title="Signed-in devices" />
      <UsCard className="gap-3">
        {(sessions ?? []).length === 0 ? (
          <Text className="text-[14px] text-muted-foreground">This device is active.</Text>
        ) : (
          (sessions ?? []).map((dev, index) => (
            <View key={dev._id}>
              {index > 0 ? <PaperDivider /> : null}
              <View className="flex-row items-center justify-between py-1">
                <View className="flex-1 pr-3">
                  <Text className="text-[16px] font-medium text-foreground">{dev.deviceName}</Text>
                  <Text className="text-[13px] text-muted-foreground">
                    {dev.platform} · active {new Date(dev.lastActiveAt).toLocaleDateString()}
                  </Text>
                </View>
                <QuietAction
                  label="Revoke"
                  onPress={() => {
                    success();
                    void revokeDevice({ spaceId, sessionId: dev._id }).catch(() => {});
                  }}
                />
              </View>
            </View>
          ))
        )}
      </UsCard>
    </>
  );
}

export default function PrivacySecurityScreen() {
  const router = useRouter();
  const live = useLiveUs();
  const { state, updateAppLock, revokeDevice } = useDemo();
  const [keepOriginalLocal, setKeepOriginalLocal] = useState(false);
  const [demoPinDraft, setDemoPinDraft] = useState("");
  const [demoPinSaved, setDemoPinSaved] = useState(false);

  const liveSpaceId = live.spaceId;
  const liveKeepOriginal = live.spaceData?.preferences?.keepOriginalQuality ?? false;
  const liveAppLockEnabled = live.spaceData?.preferences?.appLockEnabled ?? false;
  const liveLockTiming = live.spaceData?.preferences?.appLockTiming ?? "1m";

  return (
    <PaperPage>
      <AppBack />
      <PageTitle
        eyebrow="Privacy & security"
        title="App lock, devices & honesty"
        detail="Private by architecture: two-member boundary enforced in Convex, short-lived signed R2 URLs, and plain truth about what software can and cannot promise."
      />

      {liveSpaceId ? (
        <LivePrivacyControls
          spaceId={liveSpaceId}
          initialKeepOriginal={liveKeepOriginal}
          initialAppLockEnabled={liveAppLockEnabled}
          initialLockTiming={liveLockTiming}
        />
      ) : (
        <>
          <SectionHeading title="On-device app lock" />
          <UsCard className="gap-3">
            <Toggle
              label="Require Secret Date PIN Lock"
              detail="Drag-to-merge circles or our 4-digit secret date (default 29 · 06)"
              value={state.appLock.enabled}
              onChange={(v) => {
                tick();
                updateAppLock({ enabled: v });
              }}
            />
            <View className="flex-row items-center gap-2">
              <SoftInput
                keyboardType="numeric"
                maxLength={4}
                secureTextEntry
                value={demoPinDraft}
                onChangeText={setDemoPinDraft}
                placeholder={`Secret date (4 digits, current: ${state.appLock.pin})`}
                className="flex-1"
              />
              <QuietAction
                label={demoPinSaved ? "Saved" : "Save date"}
                onPress={() => {
                  const digits = demoPinDraft.replace(/\D/g, "");
                  if (digits.length !== 4) return;
                  success();
                  updateAppLock({ pin: digits });
                  setDemoPinDraft("");
                  setDemoPinSaved(true);
                  setTimeout(() => setDemoPinSaved(false), 2000);
                }}
              />
            </View>
            <QuietAction label="Open merge & date lock" icon="lock" onPress={() => router.push("/lock")} />
          </UsCard>

          <SectionHeading title="Media compression" />
          <UsCard className="gap-2">
            <Toggle
              label="Keep original quality"
              detail="Off by default: photos compress crisply (~150-400 KB WebP @ <=2048px, zero blur) before R2 upload"
              value={keepOriginalLocal}
              onChange={(v) => {
                tick();
                setKeepOriginalLocal(v);
              }}
            />
          </UsCard>

          <SectionHeading title="Signed-in devices" />
          <UsCard className="gap-3">
            {state.devices.map((dev, index) => (
              <View key={dev.id}>
                {index > 0 ? <PaperDivider /> : null}
                <View className="flex-row items-center justify-between py-1">
                  <View className="flex-1 pr-3">
                    <Text className="text-[16px] font-medium text-foreground">{dev.deviceName}</Text>
                    <Text className="text-[13px] text-muted-foreground">
                      {dev.platform} · {dev.lastActive}
                    </Text>
                  </View>
                  {!dev.isCurrent ? (
                    <QuietAction
                      label="Revoke"
                      onPress={() => {
                        success();
                        revokeDevice(dev.id);
                      }}
                    />
                  ) : (
                    <Text className="text-[12px] font-medium text-muted-foreground">This phone</Text>
                  )}
                </View>
              </View>
            ))}
          </UsCard>
        </>
      )}

      <SectionHeading title="Lost-device recovery" />
      <UsCard className="gap-2">
        <Text className="text-[14px] leading-6 text-muted-foreground">
          Losing a phone should never mean losing your memories. Account recovery lets you sign back in safely, verify your seat in the two-person space, and revoke the lost phone's session in one tap.
        </Text>
        <QuietAction
          label="Open account recovery"
          icon="key"
          onPress={() => router.push("/onboarding/recovery")}
        />
      </UsCard>

      <SectionHeading title="Space care & about" />
      <UsCard className="gap-3.5">
        <QuietAction
          label="Pause, disconnect, or delete"
          icon="pause.circle"
          onPress={() => router.push("/settings/leave")}
        />
        <QuietAction
          label="About US (Manthan's note)"
          icon="info.circle"
          onPress={() => router.push("/settings/about")}
        />
        <QuietAction
          label="Terms, house rules & licences"
          icon="doc.text"
          onPress={() => router.push("/settings/terms")}
        />
      </UsCard>

      <SectionHeading title="Honest privacy commitments" />
      <UsCard className="gap-3">
        <Text className="text-[14px] leading-6 text-foreground">
          <Text className="font-semibold">Encryption honesty: </Text>
          All traffic uses TLS in transit and provider encryption at rest, with `requireMember` enforced on every Convex function and private Cloudflare R2 bucket accessed only via short-lived signed URLs. Us does not claim end-to-end encryption unless truly built, tested, and independently reviewed.
        </Text>
        <PaperDivider />
        <Text className="text-[14px] leading-6 text-foreground">
          <Text className="font-semibold">Screenshot honesty: </Text>
          No app can truly prevent the other person from screenshotting what they can see. Us states this plainly and relies on mutual trust where technology ends.
        </Text>
      </UsCard>
    </PaperPage>
  );
}
