import { DarkTheme, DefaultTheme, type Theme } from "expo-router";
import { colorScheme, useColorScheme } from "nativewind";
import { type ColorValue, DynamicColorIOS, Platform, StyleSheet } from "react-native";

export { innerRadius, radius } from "./radius";

// Spacing steps in pt; aligned with Master Plan §06 8pt grid (4pt half-step).
export const space = { inline: 4, stack: 8, item: 12, inset: 16, margin: 20, group: 32, pause: 48, hero: 96 } as const;

export const hairline = StyleSheet.hairlineWidth;

export const tabularNums = { fontVariant: ["tabular-nums"] } as const;

// "Blush Ivory" (default light) & "Midnight Rose" (dark pair) — exact tokens matching the final design boards.
export const palette = {
  light: {
    background: "#FFF8F0",
    backgroundDeep: "#FFFDF9",
    backgroundMid: "#FAF0E4",
    backgroundEnd: "#F6E5DA",
    foreground: "#3D1E3A",
    card: "#FFFFFF",
    cardForeground: "#3D1E3A",
    primary: "#E86A92",
    primaryForeground: "#FFFFFF",
    secondary: "#F9ECEF",
    secondaryForeground: "#3D1E3A",
    muted: "#F7EDE7",
    mutedForeground: "#9A7387",
    destructive: "#C9525E",
    destructiveForeground: "#FFFFFF",
    border: "#F0DCE0",
    input: "#FFFDFB",
    marigold: "#F2A93B",
    marigoldGlow: "#F2A93B",
    softGold: "#FFD59B",
    rose: "#E86A92",
    roseGlow: "#E86A92",
    warmth: "#D96A7B",
    plumViolet: "#6B3D5E",
    sage: "#4E8A63",
    glassFill: "rgba(255, 255, 255, 0.62)",
    glassFillStrong: "rgba(255, 255, 255, 0.82)",
    glassSubtle: "rgba(255, 255, 255, 0.50)",
    glassBorder: "rgba(255, 255, 255, 0.70)",
    glassBorderTop: "rgba(255, 255, 255, 0.96)",
    ambientRose: "#FFD9E2",
    ambientMarigold: "#FFE3C7",
    ambientPlum: "rgba(232, 106, 146, 0.14)",
  },
  dark: {
    background: "#1C0D26",
    backgroundDeep: "#16091E",
    backgroundMid: "#2A1438",
    backgroundEnd: "#381A45",
    foreground: "#FFF9F2",
    card: "#2F173C",
    cardForeground: "#FFF9F2",
    primary: "#EE749A",
    primaryForeground: "#FFFFFF",
    secondary: "#422152",
    secondaryForeground: "#FFF9F2",
    muted: "#391C47",
    mutedForeground: "#DFC0D0",
    destructive: "#E0707A",
    destructiveForeground: "#FFF9F2",
    border: "#5A306B",
    input: "#2B1436",
    marigold: "#F6B44C",
    marigoldGlow: "#F8BE68",
    softGold: "#FFDDAA",
    rose: "#EE749A",
    roseGlow: "#F68BAE",
    warmth: "#EE749A",
    plumViolet: "#AC67B8",
    sage: "#6FA883",
    glassFill: "rgba(44, 19, 56, 0.64)",
    glassFillStrong: "rgba(38, 15, 49, 0.86)",
    glassSubtle: "rgba(255, 255, 255, 0.065)",
    glassBorder: "rgba(255, 255, 255, 0.14)",
    glassBorderTop: "rgba(255, 224, 236, 0.28)",
    ambientRose: "rgba(232, 106, 146, 0.24)",
    ambientMarigold: "rgba(242, 169, 59, 0.18)",
    ambientPlum: "rgba(156, 90, 168, 0.22)",
  },
} as const;

export const gradients = {
  love: ["#E86A92", "#F2A93B"] as const,
  rosePeach: ["#E86A92", "#FF9E7A"] as const,
  duskDark: ["#160A1E", "#22102C", "#2E1538"] as const,
  duskLight: ["#FFF8F0", "#FAF0E4", "#F6E5DA"] as const,
  primaryButtonDark: ["#E86A92", "#FF9E7A"] as const,
  primaryButtonLight: ["#E86A92", "#FF9E7A"] as const,
  plumAction: ["#5E284D", "#8B4163"] as const,
  chatBubbleMine: ["#E86A92", "#FF9E7A"] as const,
  scrimBottom: ["rgba(22,10,30,0)", "rgba(22,10,30,0.42)", "rgba(22,10,30,0.82)"] as const,
  scrimTop: ["rgba(22,10,30,0.58)", "rgba(22,10,30,0.16)", "rgba(22,10,30,0)"] as const,
} as const;

export type ColorScheme = keyof typeof palette;
export type ThemeColors = (typeof palette)[ColorScheme];

export function useAppColorScheme(): ColorScheme {
  return useColorScheme().colorScheme === "dark" ? "dark" : "light";
}

export function useThemeColors(): ThemeColors {
  return palette[useAppColorScheme()];
}

export function dynamicColor(light: string, dark: string): ColorValue {
  if (Platform.OS === "ios") return DynamicColorIOS({ light, dark });
  return colorScheme.get() === "dark" ? dark : light;
}

function navigationTheme(scheme: ColorScheme, base: Theme): Theme {
  const colors = palette[scheme];
  return {
    ...base,
    colors: {
      primary: colors.primary,
      background: colors.background,
      card: colors.card,
      text: colors.foreground,
      border: colors.border,
      notification: colors.marigold,
    },
  };
}

export const navigationThemes: Record<ColorScheme, Theme> = {
  light: navigationTheme("light", DefaultTheme),
  dark: navigationTheme("dark", DarkTheme),
};
