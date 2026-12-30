import type { ReactNode } from "react";
import { Platform, View, type StyleProp, type ViewStyle } from "react-native";

import { radius, useAppColorScheme } from "@/lib/theme";

export type GlassSurfaceProps = {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

const shape = { alignSelf: "flex-start", borderRadius: radius.hero, padding: 8 } as const;

export function GlassSurface({ style, children }: GlassSurfaceProps) {
  const dark = useAppColorScheme() === "dark";
  const glass = {
    backgroundColor: dark ? "rgba(44, 19, 56, 0.66)" : "rgba(255, 255, 255, 0.68)",
    borderWidth: 1,
    borderColor: dark ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.92)",
    ...(Platform.OS === "web"
      ? {
          backdropFilter: "blur(20px) saturate(165%)",
          WebkitBackdropFilter: "blur(20px) saturate(165%)",
        }
      : null),
  } as ViewStyle;
  return <View style={[shape, glass, style]}>{children}</View>;
}
