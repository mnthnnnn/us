import { ConvexAuthProvider } from "@convex-dev/auth/react";
import type { TokenStorage } from "@convex-dev/auth/react";
import { ConvexReactClient } from "convex/react";
import * as SecureStore from "expo-secure-store";
import type { ReactNode } from "react";
import { Platform } from "react-native";

import { api } from "@/convex/_generated/api";
import { env } from "@/lib/env";
import { LiveSpaceBridge } from "@/lib/useLiveUs";

const secureStorage: TokenStorage | undefined =
  Platform.OS === "web"
    ? undefined
    : {
        getItem: (key: string) => SecureStore.getItemAsync(key),
        setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
        removeItem: (key: string) => SecureStore.deleteItemAsync(key),
      };

export const convexClient = env.isBackendConfigured
  ? new ConvexReactClient(env.convexUrl, {
      unsavedChangesWarning: false,
    })
  : null;

/**
 * Wraps the app in ConvexAuthProvider + LiveSpaceBridge when EXPO_PUBLIC_CONVEX_URL is set.
 * Uses expo-secure-store on iOS/Android so session tokens are stored in device Keychain/Keystore.
 */
export function UsConvexProvider({ children }: { children: ReactNode }) {
  if (!convexClient) {
    return <>{children}</>;
  }

  return (
    <ConvexAuthProvider
      client={convexClient}
      api={{
        refreshSession: api.auth.refreshSession,
        signOut: api.auth.signOut,
        isAuthenticated: api.auth.isAuthenticated,
      }}
      storage={secureStorage}
      ambientSignIns={[]}
    >
      <LiveSpaceBridge>{children}</LiveSpaceBridge>
    </ConvexAuthProvider>
  );
}
