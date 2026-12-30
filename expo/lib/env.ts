export type AppEnv = "development" | "preview" | "production";

const rawEnv = process.env.EXPO_PUBLIC_APP_ENV;
const appEnv: AppEnv =
  rawEnv === "production" || rawEnv === "preview" ? rawEnv : "development";

/**
 * Public client configuration loaded from EXPO_PUBLIC_* environment variables.
 * Never store R2 credentials, JWT private keys, or TURN secrets here.
 */
export const env = {
  appEnv,
  convexUrl: process.env.EXPO_PUBLIC_CONVEX_URL ?? "",
  inviteHost: process.env.EXPO_PUBLIC_INVITE_HOST ?? "",
  isBackendConfigured: Boolean(process.env.EXPO_PUBLIC_CONVEX_URL),
} as const;
