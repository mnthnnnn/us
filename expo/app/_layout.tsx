// Gesture handler must load before navigation modules (Expo Router requirement).
import { GestureHandlerRootView } from "react-native-gesture-handler";
import "../global.css";
import {
  Fraunces_400Regular,
  Fraunces_500Medium,
  Fraunces_500Medium_Italic,
  Fraunces_600SemiBold,
  useFonts,
} from "@expo-google-fonts/fraunces";
import Constants from "expo-constants";
import { Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { colorScheme, cssInterop } from "nativewind";
import { useEffect, useLayoutEffect } from "react";
import { Platform } from "react-native";
import Animated from "react-native-reanimated";
import { SafeAreaProvider } from "react-native-safe-area-context";

cssInterop(Animated.View, { className: "style" });
cssInterop(Animated.Text, { className: "style" });

import { LovablePreviewErrorReporter } from "../components/lovable-preview-error-reporter";
import { isEmbeddedWeb, LovablePreviewSafeArea } from "../components/lovable-preview-safe-area";
import { LovablePreviewTextSelection } from "../components/lovable-preview-text-selection";
import { LovableSimulatorGuard } from "../components/lovable-simulator-guard";
import { platformStackOptions } from "../components/native/stackOptions";
import { OSBridge } from "../components/os/OSBridge";
import { AppLockGuard } from "../components/security/AppLockGuard";
import { CallWatcherBridge } from "../components/calls/CallWatcherBridge";
import { HeartbeatWatcherBridge } from "../components/heartbeats/HeartbeatWatcherBridge";
import { ExpandHost } from "../components/ui/ExpandCard";
import { IncomingAlertBannerHost } from "../components/ui/IncomingAlertBanner";
import { PwaShellBridge } from "../components/pwa/PwaShellBridge";
import { ToastHost } from "../components/ui/Toast";
import { UsConvexProvider } from "../lib/convex";
import { DemoProvider, useDemo } from "../lib/demo-store";
import { useLiveUs } from "../lib/useLiveUs";
import { ReduceMotionSync, useEntranceReady } from "../lib/motion";
import { navigationThemes, useAppColorScheme } from "../lib/theme";
import { getWarmItemSync, hydrateWarmStorage, setWarmItem } from "../lib/warmStorage";

const THEME_PREF_KEY = "us.themePref.v1";

// Only Quick view has a document; the phone's type check has no DOM types.
declare const document: {
  documentElement: { classList: { toggle(token: string, force?: boolean): void } };
};

const userInterfaceStyle = Constants.expoConfig?.userInterfaceStyle ?? "light";

// A screen opened directly by a reload gets the home screen under it, so back works.
// Resolved from existing routes: an anchor naming a missing route throws on launch.
const homeRoutes =
  __DEV__ && isEmbeddedWeb
    ? require.context("./", true, /^\.\/(?:(?:\([^/]+\)\/)?index|\([^/]+\)\/_layout)\.[jt]sx?$/)
    : null;

/** Returns the route name of the app's home screen, or undefined when there is no single one. */
function findHomeRoute(routeFiles: string[]): string | undefined {
  const groups = routeFiles
    .filter((file) => /\/index\.[jt]sx?$/.test(file))
    .map((file) => /^\.\/(\([^/]+\))\//.exec(file)?.[1]);
  if (groups.includes(undefined)) return "index";
  if (groups.length !== 1) return undefined;
  // A group without its own _layout names its home route "(group)/index".
  const group = groups[0];
  // Expo Router splits an array group such as "(home,search)" into routes named per member.
  if (group?.includes(",")) return undefined;
  return routeFiles.some((file) => file.startsWith(`./${group}/_layout.`)) ? group : `${group}/index`;
}

export const unstable_settings = {
  get anchor() {
    return homeRoutes ? findHomeRoute(homeRoutes.keys()) : undefined;
  },
};

function ThemePreferenceSync() {
  const { state } = useDemo();
  const live = useLiveUs();
  const pref = live.isLive
    ? live.spaceData?.preferences?.themePreference
    : state.themePreference;

  useEffect(() => {
    hydrateWarmStorage([THEME_PREF_KEY], () => {
      const cached = getWarmItemSync(THEME_PREF_KEY);
      if (cached === "light" || cached === "dark" || cached === "auto") {
        colorScheme.set(cached === "auto" ? "system" : cached);
      }
    });
  }, []);

  useEffect(() => {
    if (!pref) {
      const cached = getWarmItemSync(THEME_PREF_KEY);
      if (cached === "light" || cached === "dark" || cached === "auto") {
        colorScheme.set(cached === "auto" ? "system" : cached);
      }
      return;
    }
    setWarmItem(THEME_PREF_KEY, pref);
    colorScheme.set(pref === "auto" ? "system" : pref);
  }, [pref]);

  return null;
}

export default function RootLayout() {
  const scheme = useAppColorScheme();
  const entranceReady = useEntranceReady();
  const [fontsLoaded, fontError] = useFonts({
    Fraunces_400Regular,
    Fraunces_500Medium,
    Fraunces_500Medium_Italic,
    Fraunces_600SemiBold,
  });

  useLayoutEffect(() => {
    // Native applies app.json's userInterfaceStyle itself; on web nothing reads it, so seed NativeWind's store.
    if (Platform.OS !== "web") return;
    const cached = getWarmItemSync(THEME_PREF_KEY);
    if (cached === "light" || cached === "dark" || cached === "auto") {
      colorScheme.set(cached === "auto" ? "system" : cached);
      return;
    }
    colorScheme.set(userInterfaceStyle === "automatic" ? "system" : userInterfaceStyle);
  }, []);

  useLayoutEffect(() => {
    // NativeWind's web store follows the OS while unpinned but only toggles <html>'s `dark` class from set().
    if (Platform.OS !== "web") return;
    document.documentElement.classList.toggle("dark", scheme === "dark");
  }, [scheme]);

  // A few milliseconds on Android and web, while storage and fonts settle.
  if (!entranceReady || (!fontsLoaded && !fontError)) return null;

  return (
    // Native gesture components need this root, and Expo Router does not provide it.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <LovablePreviewErrorReporter>
          <LovablePreviewSafeArea>
            <LovableSimulatorGuard>
              <ThemeProvider value={navigationThemes[scheme]}>
                <UsConvexProvider>
                  <DemoProvider>
                    <ThemePreferenceSync />
                    <LovablePreviewTextSelection />
                    <ReduceMotionSync />
                    <OSBridge />
                    <PwaShellBridge />
                    <HeartbeatWatcherBridge />
                    <AppLockGuard />
                    <StatusBar style="auto" />
                    <ExpandHost>
                      <Stack
                        screenOptions={{
                          headerShown: false,
                          ...platformStackOptions,
                        }}
                      />
                    </ExpandHost>
                    <ToastHost />
                    <IncomingAlertBannerHost />
                    <CallWatcherBridge />
                  </DemoProvider>
                </UsConvexProvider>
              </ThemeProvider>
            </LovableSimulatorGuard>
          </LovablePreviewSafeArea>
        </LovablePreviewErrorReporter>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
