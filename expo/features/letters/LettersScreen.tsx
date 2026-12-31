import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Path, Rect, Stop } from "react-native-svg";

import { GlassPill, GlassSheet, SkeletonShimmer, SpringPressable } from "@/components/ui/LiquidGlass";
import { type LetterItem } from "@/features/sample-data";
import {
  EmptyInvitation,
  PairMark,
  PaperPage,
  PrimaryAction,
  UsCard,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { useEntrance } from "@/lib/motion";
import { symbolProps } from "@/lib/symbols";
import { tabularNums, useAppColorScheme, useThemeColors } from "@/lib/theme";
import { useLiveMedia, useLiveUs } from "@/lib/useLiveUs";

type LetterBucket = "all" | "ready" | "sealed" | "opened" | "draft";

const BUCKETS: { key: LetterBucket; label: string }[] = [
  { key: "all", label: "All" },
  { key: "ready", label: "Ready" },
  { key: "sealed", label: "Sealed" },
  { key: "opened", label: "Opened" },
  { key: "draft", label: "Drafts" },
];

function WaxEnvelopeIcon({ size = 48, sealed = true }: { size?: number; sealed?: boolean }) {
  const height = Math.round(size * 0.72);
  return (
    <Svg width={size} height={height} viewBox="0 0 64 46">
      <Defs>
        <SvgGradient id="envCream" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0%" stopColor="#FFF8F0" />
          <Stop offset="100%" stopColor="#F5E3D8" />
        </SvgGradient>
        <SvgGradient id="waxRose" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0%" stopColor="#D6627D" />
          <Stop offset="100%" stopColor="#B8425E" />
        </SvgGradient>
      </Defs>
      <Rect
        x="2"
        y="2"
        width="60"
        height="42"
        rx="7"
        fill="url(#envCream)"
        stroke="#E4C8BE"
        strokeWidth="1.5"
      />
      <Path
        d={sealed ? "M3 5 L32 25 L61 5" : "M3 16 L32 34 L61 16"}
        fill="none"
        stroke="#DFB8B0"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M3 41 L23 23 M61 41 L41 23"
        stroke="#EAD2C8"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      {sealed ? (
        <>
          <Circle cx="32" cy="24" r="8.5" fill="url(#waxRose)" stroke="#F6C8D2" strokeWidth="1" />
          <Circle cx="32" cy="24" r="5" fill="none" stroke="rgba(255,248,240,0.45)" strokeWidth="0.9" />
        </>
      ) : (
        <Circle cx="32" cy="28" r="5" fill="#F2A93B" opacity={0.85} />
      )}
    </Svg>
  );
}

function getCountdownParts(unlockAt: number) {
  const diff = Math.max(0, unlockAt - Date.now());
  const days = Math.floor(diff / (24 * 60 * 60 * 1000));
  const hours = Math.floor((diff % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
  const mins = Math.floor((diff % (60 * 60 * 1000)) / (60 * 1000));
  const secs = Math.floor((diff % (60 * 1000)) / 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return { days: pad(days), hours: pad(hours), mins: pad(mins), secs: pad(secs) };
}

function kindLabel(kind: LetterItem["kind"]): string {
  if (kind === "secret_drop") return "Secret drop";
  if (kind === "time_capsule") return "Time capsule";
  return "Letter";
}

function softCountdown(unlockAt: number): string {
  const diff = unlockAt - Date.now();
  if (diff <= 0) return "Ready for you now";
  const hours = Math.ceil(diff / (60 * 60 * 1000));
  if (hours < 24) return `Opens in about ${hours} ${hours === 1 ? "hour" : "hours"}`;
  const days = Math.ceil(diff / (24 * 60 * 60 * 1000));
  return `Opens in ${days} ${days === 1 ? "day" : "days"}`;
}

export function LettersScreen({ embedded = false }: { embedded?: boolean }) {
  const router = useRouter();
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const enter = useEntrance("letters");
  const live = useLiveUs();
  const liveMedia = useLiveMedia();
  const isLive = live.isLive;
  const { state } = useDemo();

  const [bucket, setBucket] = useState<LetterBucket>("all");

  const items = useMemo(() => {
    if (isLive) {
      const now = Date.now();
      const mapped = liveMedia.letters.map((l) => {
        const isSealedFlag = "sealed" in l ? Boolean(l.sealed) : false;
        const readyToUnseal = l.status === "sealed" && l.unlockAt <= now;
        const uiStatus: LetterBucket = readyToUnseal ? "ready" : (l.status as LetterBucket);
        return {
          id: l._id as string,
          kind: l.kind,
          from: l.authorId === live.userId ? live.selfName : live.partnerName,
          title: isSealedFlag ? "Sealed envelope" : ("title" in l ? l.title : undefined) ?? "Letter",
          body: isSealedFlag ? "" : ("body" in l ? l.body : undefined) ?? "",
          unlockAt: l.unlockAt,
          unlockLabel: softCountdown(l.unlockAt),
          timezoneLabel: l.timezone,
          status: uiStatus,
          sealedOnServer: isSealedFlag,
        };
      });
      if (bucket === "all") return mapped;
      return mapped.filter((l) => l.status === bucket);
    }

    const filtered =
      bucket === "all" ? state.letters : state.letters.filter((l) => l.status === bucket);
    return filtered.map((l, idx) => ({
      ...l,
      unlockAt:
        l.status === "sealed"
          ? Date.now() + (idx + 1) * 4 * 24 * 60 * 60 * 1000 + 12 * 60 * 60 * 1000
          : Date.now(),
      sealedOnServer: l.status === "sealed",
    }));
  }, [
    bucket,
    isLive,
    live.partnerName,
    live.selfName,
    live.userId,
    liveMedia.letters,
    state.letters,
  ]);

  const featuredSealed =
    items.find((i) => i.status === "sealed" || i.sealedOnServer) ?? items[0];
  const countdown = featuredSealed ? getCountdownParts(featuredSealed.unlockAt) : null;
  const featuredOpened = items.find((i) => i.status === "opened");

  const body = (
    <>
      <Animated.View entering={enter(0)} style={{ marginBottom: 20 }}>
        <View className="flex-row items-start justify-between">
          <View className="flex-1 pr-3">
            <Text className="font-display text-[34px] leading-[40px] tracking-[-0.6px] text-foreground">
              Letters
            </Text>
            <Text className="mt-1 text-[14.5px] leading-5 text-muted-foreground">
              Words we keep for each other ♡
            </Text>
          </View>
          <View
            className="h-11 w-11 items-center justify-center rounded-full"
            style={{
              backgroundColor: dark ? "rgba(44, 23, 58, 0.85)" : "rgba(255,255,255,0.72)",
              borderWidth: 1,
              borderColor: dark ? "rgba(255,224,236,0.16)" : "rgba(255,255,255,0.92)",
            }}
          >
            <SymbolView {...symbolProps("heart.fill")} size={17} tintColor="#E86A92" />
          </View>
        </View>
      </Animated.View>

      {/* Hero Sealed Capsule / Envelope Countdown Card (Blush Ivory Board 03) */}
      {featuredSealed ? (
        <Animated.View entering={enter(1)} style={{ marginBottom: 22 }}>
          <SpringPressable
            pressScale={0.975}
            onPress={() => router.push(`/letters/${featuredSealed.id}`)}
          >
            <GlassSheet variant="accent" hero className="gap-3.5">
              <View className="flex-row items-center gap-4">
                <View
                  className="items-center justify-center rounded-2xl p-2.5"
                  style={{
                    backgroundColor: dark ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.68)",
                  }}
                >
                  <WaxEnvelopeIcon
                    size={72}
                    sealed={featuredSealed.status === "sealed" || featuredSealed.sealedOnServer}
                  />
                </View>
                <View className="flex-1 gap-2">
                  <Text className="font-display text-[22px] leading-7 text-foreground">
                    {featuredSealed.status === "sealed" || featuredSealed.sealedOnServer
                      ? "Sealed for you"
                      : featuredSealed.title}
                  </Text>
                  <Text className="text-[12.5px] text-muted-foreground">
                    {featuredSealed.status === "ready"
                      ? "Ready to open together ♡"
                      : featuredSealed.unlockLabel}
                  </Text>
                  {countdown && (featuredSealed.status === "sealed" || featuredSealed.sealedOnServer) ? (
                    <View className="flex-row gap-1.5 pt-0.5">
                      {[
                        { v: countdown.days, u: "DAYS" },
                        { v: countdown.hours, u: "HRS" },
                        { v: countdown.mins, u: "MIN" },
                        { v: countdown.secs, u: "SEC" },
                      ].map((slot) => (
                        <View
                          key={slot.u}
                          className="min-w-[38px] items-center rounded-xl px-1.5 py-1.5"
                          style={{
                            backgroundColor: dark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.82)",
                            borderWidth: 1,
                            borderColor: dark ? "rgba(255,224,236,0.16)" : "rgba(255,255,255,0.95)",
                          }}
                        >
                          <Text className="text-[14px] font-semibold text-foreground" style={tabularNums}>
                            {slot.v}
                          </Text>
                          <Text className="text-[8.5px] font-semibold tracking-[0.8px] text-muted-foreground">
                            {slot.u}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>
              </View>
            </GlassSheet>
          </SpringPressable>
        </Animated.View>
      ) : null}

      <Animated.View entering={enter(2)} style={{ marginBottom: 18 }}>
        <View className="flex-row flex-wrap gap-2">
          {BUCKETS.map((b) => {
            const active = bucket === b.key;
            return (
              <GlassPill
                key={b.key}
                active={active}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => setBucket(b.key)}
                style={active ? { borderColor: "#E86A92" } : undefined}
                className="min-h-[38px] px-3.5 py-1.5"
              >
                {active ? (
                  <LinearGradient
                    colors={["#E86A92", "#FF9E7A"]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                ) : null}
                <Text
                  className={`text-[12.5px] ${
                    active ? "font-semibold text-[#FFF8F0]" : "font-medium text-muted-foreground"
                  }`}
                >
                  {b.label}
                </Text>
              </GlassPill>
            );
          })}
        </View>
      </Animated.View>

      {items.length === 0 ? (
        isLive && liveMedia.lettersStatus === "LoadingFirstPage" ? (
          <View className="gap-3">
            <SkeletonShimmer height={100} borderRadius={22} />
            <SkeletonShimmer height={100} borderRadius={22} />
          </View>
        ) : (
          <EmptyInvitation
            title="No letters on this shelf yet"
            message="Write a note for tonight, a secret drop for a heavy day, or a time capsule for next year."
            actionLabel="Write a letter"
            onAction={() => router.push("/letters/compose")}
          />
        )
      ) : (
        <View className="gap-3.5">
          <View className="flex-row items-center justify-between pt-1">
            <Text className="font-display text-[20px] text-foreground">From you & to you</Text>
            <View className="rounded-full bg-[#FFD9E2]/65 px-2.5 py-0.5">
              <Text className="text-[11px] font-semibold text-foreground" style={tabularNums}>
                {items.length} {items.length === 1 ? "note" : "notes"}
              </Text>
            </View>
          </View>

          {items.map((item) => {
            const isSealed = item.status === "sealed" || item.sealedOnServer;
            const isReady = item.status === "ready";
            return (
              <SpringPressable
                key={item.id}
                pressScale={0.975}
                onPress={() => router.push(`/letters/${item.id}`)}
              >
                <UsCard variant={isReady ? "accent" : "default"} className="p-3.5">
                  <View className="flex-row items-center gap-3.5">
                    <View
                      className="items-center justify-center rounded-2xl p-1.5"
                      style={{
                        backgroundColor: dark ? "rgba(255,255,255,0.08)" : "rgba(250,240,228,0.85)",
                      }}
                    >
                      <WaxEnvelopeIcon size={54} sealed={isSealed || isReady} />
                    </View>
                    <View className="flex-1 gap-0.5">
                      <View className="flex-row items-center justify-between gap-2">
                        <Text className="flex-1 font-display text-[19px] leading-6 text-foreground" numberOfLines={1}>
                          {isSealed ? `Sealed from ${item.from}` : item.title}
                        </Text>
                        {isSealed ? (
                          <SymbolView {...symbolProps("lock.fill")} size={13} tintColor={colors.mutedForeground} />
                        ) : isReady ? (
                          <PairMark size={22} />
                        ) : (
                          <SymbolView {...symbolProps("heart")} size={14} tintColor="#E86A92" />
                        )}
                      </View>
                      <Text className="text-[13px] text-muted-foreground" numberOfLines={1}>
                        {isSealed
                          ? "Sealed on the server until unlock — zero preview."
                          : isReady
                            ? "Tap to break the wax seal & unfold on paper."
                            : item.body}
                      </Text>
                      <Text className="mt-0.5 text-[11.5px] font-medium text-muted-foreground" style={tabularNums}>
                        {kindLabel(item.kind)} · {item.unlockLabel}
                      </Text>
                    </View>
                  </View>
                </UsCard>
              </SpringPressable>
            );
          })}

          {/* Warm Paper Letter Preview Card (Board 03 bottom-right stationery feel) */}
          {featuredOpened ? (
            <SpringPressable pressScale={0.975} onPress={() => router.push(`/letters/${featuredOpened.id}`)}>
              <GlassSheet
                className="mt-1 gap-2.5 px-5 py-5"
                style={{
                  backgroundColor: dark ? "rgba(52, 26, 66, 0.88)" : "rgba(255, 250, 242, 0.90)",
                  borderColor: dark ? "rgba(255, 224, 236, 0.16)" : "rgba(232, 200, 186, 0.70)",
                }}
              >
                <Text className="font-display-italic text-[17px] text-foreground">
                  My dearest,
                </Text>
                <Text
                  numberOfLines={3}
                  className="text-[14.5px] leading-[22px] text-foreground/85"
                >
                  {featuredOpened.body}
                </Text>
                <View className="flex-row items-center justify-between pt-1">
                  <Text className="text-[12.5px] font-medium text-muted-foreground">Read full letter ›</Text>
                  <Text className="font-display-italic text-[15px] text-muted-foreground">
                    — always, {featuredOpened.from}
                  </Text>
                </View>
              </GlassSheet>
            </SpringPressable>
          ) : null}

          <View className="pt-2">
            <PrimaryAction
              label="Write a letter"
              onPress={() => router.push("/letters/compose")}
            />
            <Text className="mt-2.5 text-center text-[12px] text-muted-foreground">
              Sealed with love · Only for us
            </Text>
          </View>
        </View>
      )}
    </>
  );

  return embedded ? body : <PaperPage tone="warm">{body}</PaperPage>;
}
