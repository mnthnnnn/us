import { LinearGradient } from "expo-linear-gradient";
import { Pressable, StyleSheet, type PressableProps } from "react-native";

import { tick } from "@/lib/haptics";
import { gradients, useAppColorScheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

import { Text } from "./Text";

interface ButtonProps extends PressableProps {
  variant?: "default" | "tinted" | "ghost";
  children: string;
}

const baseStyles =
  "min-h-[46px] items-center justify-center overflow-hidden rounded-full px-5 py-3 active:scale-[0.97]";

const variantStyles = {
  default: "",
  tinted: "bg-white/60 active:bg-white/80 dark:bg-white/10 dark:active:bg-white/15 border border-white/80 dark:border-white/15",
  ghost: "active:bg-white/40 dark:active:bg-white/10",
};

const textVariantStyles = {
  default: "font-semibold text-white",
  tinted: "font-semibold text-foreground",
  ghost: "text-foreground",
};

export function Button({ variant = "default", children, className, onPress, ...props }: ButtonProps) {
  useAppColorScheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={(e) => {
        tick();
        onPress?.(e);
      }}
      className={cn(baseStyles, variantStyles[variant], className)}
      {...props}
    >
      {variant === "default" ? (
        <LinearGradient
          colors={[...gradients.rosePeach]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <Text className={textVariantStyles[variant]}>{children}</Text>
    </Pressable>
  );
}
