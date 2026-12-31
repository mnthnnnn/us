import type { NativeStackNavigationOptions } from "expo-router/native-stack";
import { Platform } from "react-native";

/**
 * Smooth stack transitions across iOS (native slide) and Web/PWA (subtle fade).
 * Prevents abrupt frame jumps or blank flashes when opening menus, Diary, Scrapbook, or Settings.
 */
export const platformStackOptions: NativeStackNavigationOptions =
  Platform.OS === "web"
    ? {
        animation: "slide_from_right",
        animationDuration: 260,
      }
    : {
        animation: "default",
      };
