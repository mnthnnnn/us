import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false, // Never show unread count badges per Master Plan §06.
  }),
});

/**
 * Requests permission cleanly in context and returns an Expo Push Token when available.
 * Returns null gracefully on web or simulators without push capability.
 */
export async function registerForExpoPushToken(): Promise<{
  token: string;
  platform: "ios" | "android" | "web";
} | null> {
  if (Platform.OS === "web") return null;

  try {
    const existing = await Notifications.getPermissionsAsync();
    let finalStatus = existing.status;
    if (finalStatus !== "granted") {
      const requested = await Notifications.requestPermissionsAsync();
      finalStatus = requested.status;
    }
    if (finalStatus !== "granted") return null;

    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("us-gentle", {
        name: "Us — Gentle Updates",
        importance: Notifications.AndroidImportance.DEFAULT,
        enableVibrate: true,
        showBadge: false,
      });
    }

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    const tokenRes = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined,
    );

    return {
      token: tokenRes.data,
      platform: Platform.OS === "ios" ? "ios" : "android",
    };
  } catch {
    return null;
  }
}
