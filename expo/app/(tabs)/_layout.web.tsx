import { ActivityIndicator, View } from "react-native";
import { Tabs } from "expo-router/js-tabs";
import { SymbolView } from "expo-symbols";

import { EnterOurSpaceGate } from "@/components/auth/EnterOurSpaceGate";
import { FloatingTabBar } from "@/components/floating-tab-bar";
import { DuskBackdrop } from "@/components/ui/LiquidGlass";
import { PairMark } from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { tabs } from "@/lib/tabs";
import { useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";

export default function WebTabsLayout() {
  const colors = useThemeColors();
  const live = useLiveUs();
  const { state } = useDemo();

  if (live.isLoadingAuth) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <DuskBackdrop tone="dusk" />
        <PairMark size={64} />
        <ActivityIndicator color={colors.rose} style={{ marginTop: 14 }} />
      </View>
    );
  }

  if (!live.isLive) {
    return <EnterOurSpaceGate />;
  }

  const tabBadges = live.homeSummary?.tabBadges;
  const unreadChatCount = live.isLive
    ? tabBadges?.chat ?? live.homeSummary?.unreadChatCount ?? 0
    : state.notificationFeed.some((n) => n.isNew && n.title === "Chat")
      ? 1
      : 0;
  const daysBadge = live.isLive
    ? Boolean(tabBadges?.days)
    : state.notificationFeed.some((n) => n.isNew && n.route?.includes("days"));
  const memoriesBadge = live.isLive
    ? Boolean(tabBadges?.memories)
    : state.notificationFeed.some((n) => n.isNew && n.route?.includes("memories"));
  const usBadge = live.isLive
    ? Boolean(tabBadges?.us)
    : state.notificationFeed.some((n) => n.isNew && (n.route?.includes("us") || n.route?.includes("letters")));
  const homeBadge = live.isLive ? Boolean(tabBadges?.home) : false;

  const badgeForTab = (tabName: string): string | number | undefined => {
    if (tabName === "chat" && unreadChatCount > 0) return unreadChatCount;
    if (tabName === "days" && daysBadge) return "dot";
    if (tabName === "memories" && memoriesBadge) return "dot";
    if (tabName === "us" && usBadge) return "dot";
    if (tabName === "index" && homeBadge) return "dot";
    return undefined;
  };

  return (
    <Tabs
      screenOptions={{ headerShown: false, animation: "shift" }}
      tabBar={(props) => <FloatingTabBar {...props} />}
    >
      {tabs.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarActiveTintColor: colors.rose,
            tabBarBadge: badgeForTab(tab.name),
            tabBarIcon: ({ focused, color, size }) => (
              <SymbolView
                name={{
                  ios: focused ? tab.sfActive : tab.sf,
                  android: tab.md,
                  web: tab.md,
                }}
                tintColor={color}
                size={size}
              />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
