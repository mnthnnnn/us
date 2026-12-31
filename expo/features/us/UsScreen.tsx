import { useMutation, useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { useEffect, useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import Animated from "react-native-reanimated";

import { GlassAvatarRing, GlassPill } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import { usePreviewPhotoUri } from "@/features/local-preview-media";
import {
  DaysCounterCard,
  ListRow,
  PairMark,
  PaperPage,
  SectionHeading,
  UsBrandLogo,
  UsCard,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { tick } from "@/lib/haptics";
import { useEntrance } from "@/lib/motion";
import { useLiveUs } from "@/lib/useLiveUs";
import { useR2Urls } from "@/lib/useR2Urls";

export function UsScreen() {
  const router = useRouter();
  const enter = useEntrance("us");
  const live = useLiveUs();
  const isLive = live.isLive;
  const markTabViewed = useMutation(api.us.markTabViewed);
  useEffect(() => {
    if (!isLive || !live.spaceId) return;
    if (live.homeSummary?.tabBadges?.us) {
      void markTabViewed({ spaceId: live.spaceId, tab: "us" }).catch(() => {});
    }
  }, [isLive, live.homeSummary?.tabBadges?.us, live.spaceId, markTabViewed]);
  const { state, setViewer } = useDemo();

  const isSaee = !isLive && state.viewer === "saee";
  const manthanAvatar = usePreviewPhotoUri("manthan");
  const saeeAvatar = usePreviewPhotoUri("saee");
  const selfProfileLocal = state.profiles[state.viewer];
  const partnerRole = isSaee ? "manthan" : "saee";
  const partnerProfileLocal = state.profiles[partnerRole];

  const livePartnerRecord = live.spaceData?.partner ?? live.spaceData?.partnerPreset;
  const selfName = isLive ? live.selfName : selfProfileLocal.displayName;
  const partnerName = isLive ? live.partnerName : partnerProfileLocal.displayName;
  const selfColor = isLive ? live.spaceData?.profile?.favoriteColor ?? "#E86A92" : selfProfileLocal.favoriteColor;
  const partnerColor = isLive ? livePartnerRecord?.favoriteColor ?? "#F2A93B" : partnerProfileLocal.favoriteColor;
  const selfStatus = isLive
    ? live.spaceData?.profile?.moodText || live.spaceData?.profile?.bio || "Tap to edit profile"
    : selfProfileLocal.moodText || selfProfileLocal.bio;
  const partnerStatus = isLive
    ? (live.spaceData?.partner?.moodText ?? livePartnerRecord?.bio) || "Tap to view card"
    : partnerProfileLocal.moodText || partnerProfileLocal.bio;

  const resolvedSelfKey = live.spaceData?.profile?.avatarR2Key ?? live.warmSelfAvatarKey;
  const resolvedPartnerKey = livePartnerRecord?.avatarR2Key ?? live.warmPartnerAvatarKey;
  const avatarUrls = useR2Urls(
    live.spaceId,
    useMemo(() => [resolvedSelfKey, resolvedPartnerKey], [resolvedPartnerKey, resolvedSelfKey]),
  );
  const selfAvatarUrl = resolvedSelfKey ? avatarUrls[resolvedSelfKey] : undefined;
  const partnerAvatarUrl = resolvedPartnerKey ? avatarUrls[resolvedPartnerKey] : undefined;

  const headerNames = isLive
    ? `${selfName} & ${partnerName}`.toUpperCase()
    : `${state.sharedSettings.spaceName.toUpperCase()} · MANTHAN & SAEE`;

  const usCounts = useQuery(
    api.us.getUsCounts,
    isLive && live.spaceId ? { spaceId: live.spaceId } : "skip",
  );
  const counts = isLive
    ? usCounts ?? live.homeSummary?.counts
    : {
        letters: state.letters.length,
        goals: state.futureGoals.length,
        plans: state.plans.length,
        music: state.musicCards.length,
        gratitude: state.gratitudeNotes.length,
        bucket: state.bucketList.length,
      };

  const lockEnabled = isLive
    ? Boolean(live.spaceData?.preferences?.appLockEnabled)
    : state.appLock.enabled;
  const pausedNow = isLive
    ? live.spaceData?.space?.status === "paused"
    : state.quietPause;

  return (
    <PaperPage tone="dusk">
      <Animated.View entering={enter(0)} style={{ marginBottom: 20 }}>
        <View className="mb-3 flex-row items-center justify-between">
          <View className="flex-row items-center gap-2">
            <PairMark size={22} />
            <Text className="text-[12.5px] font-semibold tracking-[0.4px] text-muted-foreground">
              {headerNames}
            </Text>
          </View>
          <View className="flex-row items-center">
            <GlassAvatarRing
              size={44}
              tintColor={partnerColor}
              imageSource={
                partnerAvatarUrl
                  ? { uri: partnerAvatarUrl }
                  : partnerProfileLocal.localAvatarUri
                    ? { uri: partnerProfileLocal.localAvatarUri }
                    : isSaee
                      ? manthanAvatar.uri
                        ? { uri: manthanAvatar.uri }
                        : null
                      : saeeAvatar.uri
                        ? { uri: saeeAvatar.uri }
                        : null
              }
              fallbackInitial={partnerName.slice(0, 1)}
              active
            />
            <View style={{ marginLeft: -12 }}>
              <GlassAvatarRing
                size={44}
                tintColor={selfColor}
                imageSource={
                  selfAvatarUrl
                    ? { uri: selfAvatarUrl }
                    : selfProfileLocal.localAvatarUri
                      ? { uri: selfProfileLocal.localAvatarUri }
                      : isSaee
                        ? saeeAvatar.uri
                          ? { uri: saeeAvatar.uri }
                          : null
                        : manthanAvatar.uri
                          ? { uri: manthanAvatar.uri }
                          : null
                }
                fallbackInitial={selfName.slice(0, 1)}
                active
              />
            </View>
          </View>
        </View>
        <UsBrandLogo size="md" />
        <Text className="mt-1.5 text-[14.5px] text-muted-foreground">
          Made by Manthan. Only for us.
        </Text>
      </Animated.View>

      {/* 29 June 2026 Days Counter Card */}
      <Animated.View entering={enter(0)} style={{ marginBottom: 16 }}>
        <DaysCounterCard
          startDateIso={isLive ? live.spaceData?.space?.daysStartDate : state.sharedSettings.daysStartDate}
          timezone={isLive ? live.spaceData?.preferences?.timezone : "Asia/Kolkata"}
          onPress={() => router.push("/settings/space")}
          onPressLetter={() => router.push("/letters/compose")}
        />
      </Animated.View>

      {/* Our Diary placed right below 185 days of us */}
      <Animated.View entering={enter(0)} style={{ marginBottom: 24 }}>
        <UsCard className="px-2 py-1" style={{ borderRadius: 24, padding: 6 }}>
          <ListRow
            title="Our Diary"
            subtitle="Daily photos, notes & moments on warm paper"
            sfIcon="text.book.closed"
            onPress={() => router.push("/us/diary")}
          />
        </UsCard>
      </Animated.View>

      {/* Two Profile Cards (Own = Edit Profile, Partner = Read-Only Profile + Ping) */}
      <Animated.View entering={enter(1)} style={{ marginBottom: 24 }}>
        <SectionHeading title="The two of us" />
        <View className="flex-row gap-3.5">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Edit ${selfName}'s profile`}
            onPress={() => {
              tick();
              router.push("/settings/profile");
            }}
            className="flex-1"
          >
            <UsCard className="items-center gap-2.5 p-4" style={{ borderRadius: 28 }}>
              <GlassAvatarRing
                size={68}
                tintColor={selfColor}
                imageSource={
                  selfAvatarUrl
                    ? { uri: selfAvatarUrl }
                    : selfProfileLocal.localAvatarUri
                      ? { uri: selfProfileLocal.localAvatarUri }
                      : isSaee
                        ? saeeAvatar.uri
                          ? { uri: saeeAvatar.uri }
                          : null
                        : manthanAvatar.uri
                          ? { uri: manthanAvatar.uri }
                          : null
                }
                fallbackInitial={selfName.slice(0, 1)}
                active
              />
              <View className="items-center gap-0.5">
                <Text className="font-display text-[20px] leading-6 text-foreground" numberOfLines={1}>
                  {selfName}
                </Text>
                <Text className="text-center text-[12px] text-muted-foreground" numberOfLines={1}>
                  {selfStatus}
                </Text>
              </View>
              <View className="rounded-full bg-white/75 px-3 py-1">
                <Text className="text-[11px] font-semibold text-rose">Edit profile ›</Text>
              </View>
            </UsCard>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`View ${partnerName}'s profile`}
            onPress={() => {
              tick();
              router.push("/us/partner");
            }}
            className="flex-1"
          >
            <UsCard className="items-center gap-2.5 p-4" style={{ borderRadius: 28 }}>
              <GlassAvatarRing
                size={68}
                tintColor={partnerColor}
                imageSource={
                  partnerAvatarUrl
                    ? { uri: partnerAvatarUrl }
                    : partnerProfileLocal.localAvatarUri
                      ? { uri: partnerProfileLocal.localAvatarUri }
                      : isSaee
                        ? manthanAvatar.uri
                          ? { uri: manthanAvatar.uri }
                          : null
                        : saeeAvatar.uri
                          ? { uri: saeeAvatar.uri }
                          : null
                }
                fallbackInitial={partnerName.slice(0, 1)}
                active
              />
              <View className="items-center gap-0.5">
                <Text className="font-display text-[20px] leading-6 text-foreground" numberOfLines={1}>
                  {partnerName}
                </Text>
                <Text className="text-center text-[12px] text-muted-foreground" numberOfLines={1}>
                  {partnerStatus}
                </Text>
              </View>
              <View className="rounded-full bg-white/75 px-3 py-1">
                <Text className="text-[11px] font-semibold text-muted-foreground">View card ›</Text>
              </View>
            </UsCard>
          </Pressable>
        </View>
      </Animated.View>

      {/* Co-design perspective switcher (only shown in preview mode) */}
      {!isLive ? (
        <Animated.View entering={enter(1)}>
          <UsCard className="mb-4 p-4">
            <Text className="mb-1 text-[11px] font-semibold tracking-[1.4px] text-rose">
              PREVIEW PERSPECTIVE
            </Text>
            <Text className="mb-3 text-[14px] leading-5 text-muted-foreground">
              Preview the world from either phone before signing into your live space.
            </Text>
            <View className="flex-row gap-2">
              {(["manthan", "saee"] as const).map((role) => {
                const active = state.viewer === role;
                return (
                  <GlassPill
                    key={role}
                    active={active}
                    accent={active}
                    accessibilityState={{ selected: active }}
                    onPress={() => setViewer(role)}
                    className="flex-1 min-h-[42px]"
                  >
                    <Text
                      className={`text-[14px] capitalize ${
                        active ? "font-semibold text-foreground" : "text-muted-foreground"
                      }`}
                    >
                      {role === "saee" ? "Saee's view" : "Manthan's view"}
                    </Text>
                  </GlassPill>
                );
              })}
            </View>
          </UsCard>
        </Animated.View>
      ) : null}

      <Animated.View entering={enter(2)} style={{ marginBottom: 28 }}>
        <SectionHeading title="Together" />
        <View style={{ gap: 10 }}>
          <UsCard className="px-2 py-1" style={{ borderRadius: 24, padding: 6 }}>
            <ListRow
              title="Scrapbook & Print"
              subtitle="Monthly Polaroids & print-ready book"
              sfIcon="printer"
              onPress={() => router.push("/us/scrapbook")}
            />
          </UsCard>
          <UsCard className="px-2 py-1" style={{ borderRadius: 24, padding: 6 }}>
            <ListRow
              title="Letters"
              subtitle="Notes for now & sealed time capsules"
              rightText={counts ? `${counts.letters}` : undefined}
              sfIcon="envelope"
              onPress={() => router.push("/letters")}
            />
          </UsCard>
          <UsCard className="px-2 py-1" style={{ borderRadius: 24, padding: 6 }}>
            <ListRow
              title="Our Future"
              subtitle="Dreams, goals & bucket wishes together"
              rightText={counts ? `${counts.goals}` : undefined}
              sfIcon="star"
              onPress={() => router.push("/us/future")}
            />
          </UsCard>
          <UsCard className="px-2 py-1" style={{ borderRadius: 24, padding: 6 }}>
            <ListRow
              title="Plans & Music"
              subtitle="Upcoming dates, calendar & our songs"
              rightText={counts ? `${counts.plans + counts.music}` : undefined}
              sfIcon="calendar"
              onPress={() => router.push("/us/plans")}
            />
          </UsCard>
          <UsCard className="px-2 py-1" style={{ borderRadius: 24, padding: 6 }}>
            <ListRow
              title="Games & Gratitude"
              subtitle="Gentle two-player games & appreciation jar"
              sfIcon="gamecontroller"
              onPress={() => router.push("/us/games")}
            />
          </UsCard>
        </View>
      </Animated.View>

      <Animated.View entering={enter(3)} style={{ marginBottom: 28 }}>
        <SectionHeading title="Settings" />
        <View style={{ gap: 10 }}>
          <UsCard className="px-2 py-1" style={{ borderRadius: 24, padding: 6 }}>
            <ListRow
              title="Profile"
              subtitle="Photo, nickname, birthday, colour & theme"
              sfIcon="person"
              onPress={() => router.push("/settings/profile")}
            />
          </UsCard>
          <UsCard className="px-2 py-1" style={{ borderRadius: 24, padding: 6 }}>
            <ListRow
              title="Notifications"
              subtitle="Sounds, haptics, quiet hours & iPhone install"
              sfIcon="bell"
              onPress={() => router.push("/settings/notifications")}
            />
          </UsCard>
          <UsCard className="px-2 py-1" style={{ borderRadius: 24, padding: 6 }}>
            <ListRow
              title="Privacy"
              subtitle={lockEnabled ? "App lock is active" : "Circles lock, devices & quiet pause"}
              sfIcon="lock"
              onPress={() => router.push("/settings/privacy")}
            />
          </UsCard>
          <UsCard className="px-2 py-1" style={{ borderRadius: 24, padding: 6 }}>
            <ListRow
              title="Our Space"
              subtitle={pausedNow ? "Quiet mode on · invite, widgets & backup" : "Invite, start date, widgets & export"}
              sfIcon="heart.circle.fill"
              onPress={() => router.push("/settings/space")}
            />
          </UsCard>
        </View>
      </Animated.View>

      {!isLive ? (
        <UsCard className="mt-7 items-center gap-3 p-5">
          <PairMark size={30} />
          <Text className="text-center font-display text-[17px] text-foreground">
            Made by Manthan. Only for us.
          </Text>
          <Text className="text-center text-[13px] leading-5 text-muted-foreground">
            Sign in or accept an invite to sync photos, chat, calls, and your diary live between both phones.
          </Text>
          <View className="mt-1 w-full flex-row gap-2.5">
            <GlassPill
              active
              accent
              onPress={() => {
                tick();
                router.push("/onboarding/create-space");
              }}
              className="flex-1 min-h-[44px]"
            >
              <Text className="text-[13px] font-semibold text-foreground">Enter our space</Text>
            </GlassPill>
            <GlassPill
              onPress={() => {
                tick();
                router.push("/settings/pwa-install");
              }}
              className="flex-1 min-h-[44px]"
            >
              <Text className="text-[13px] font-semibold text-foreground">Install guide</Text>
            </GlassPill>
          </View>
        </UsCard>
      ) : null}
    </PaperPage>
  );
}
