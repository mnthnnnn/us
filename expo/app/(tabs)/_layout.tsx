import { NativeTabs } from "expo-router/native-tabs";

import { usePlatformTabsOptions } from "@/components/native/tabsOptions";
import { useDemo } from "@/lib/demo-store";
import { tabs } from "@/lib/tabs";
import { useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";

export default function TabsLayout() {
  const platformOptions = usePlatformTabsOptions();
  const colors = useThemeColors();
  const live = useLiveUs();
  const { state } = useDemo();

  const tabBadges = live.homeSummary?.tabBadges;
  const unreadChatCount = live.isLive
    ? tabBadges?.chat ?? live.homeSummary?.unreadChatCount ?? 0
    : state.notificationFeed.some((n) => n.isNew && n.title === "Chat")
      ? 1
      : 0;
  const daysDot = live.isLive ? Boolean(tabBadges?.days) : false;
  const memoriesDot = live.isLive ? Boolean(tabBadges?.memories) : false;
  const usDot = live.isLive ? Boolean(tabBadges?.us) : false;
  const homeDot = live.isLive ? Boolean(tabBadges?.home) : false;

  return (
    <NativeTabs tintColor={colors.primary} {...platformOptions}>
      {tabs.map((tab) => {
        const badgeLabel =
          tab.name === "chat" && unreadChatCount > 0
            ? unreadChatCount > 9
              ? "9+"
              : String(unreadChatCount)
            : (tab.name === "days" && daysDot) ||
                (tab.name === "memories" && memoriesDot) ||
                (tab.name === "us" && usDot) ||
                (tab.name === "index" && homeDot)
              ? ""
              : null;
        return (
          <NativeTabs.Trigger key={tab.name} name={tab.name}>
            <NativeTabs.Trigger.Icon sf={tab.sf} md={tab.md} />
            <NativeTabs.Trigger.Label>{tab.title}</NativeTabs.Trigger.Label>
            {badgeLabel !== null ? (
              badgeLabel ? (
                <NativeTabs.Trigger.Badge>{badgeLabel}</NativeTabs.Trigger.Badge>
              ) : (
                <NativeTabs.Trigger.Badge />
              )
            ) : null}
          </NativeTabs.Trigger>
        );
      })}
    </NativeTabs>
  );
}
