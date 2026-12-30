import { type ViewProps } from "react-native";

import { GlassSheet } from "./LiquidGlass";

export function Card({ className, ...props }: ViewProps) {
  return <GlassSheet className={className} {...props} />;
}
