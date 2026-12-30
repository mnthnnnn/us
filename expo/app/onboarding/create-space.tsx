import { useSignInWithUsernamePassword, useSignUpWithUsernamePassword } from "@convex-dev/auth/methods/username-password/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { useMutation } from "convex/react";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { Text, View } from "react-native";

import { GlassPill } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import {
  AppBack,
  PageTitle,
  PairMark,
  PaperPage,
  PrimaryAction,
  QuietAction,
  SoftInput,
  UsCard,
} from "@/features/shared";
import { success, tick } from "@/lib/haptics";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";

function LiveCreateSpaceCard() {
  const router = useRouter();
  const colors = useThemeColors();
  const live = useLiveUs();
  const { signUp, pending: signingUp } = useSignUpWithUsernamePassword(api.auth);
  const { signIn, pending: signingIn } = useSignInWithUsernamePassword(api.auth);
  const { signOut } = useAuthActions();
  const createSpace = useMutation(api.spaces.createSpace);

  const [mode, setMode] = useState<"signup" | "signin">("signup");
  const [name, setName] = useState("Manthan");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const activeSpace = live.spaceData?.space;

  const createSpaceWithRetry = async (displayName: string) => {
    for (let attempt = 0; attempt < 15; attempt++) {
      try {
        return await createSpace({ displayName, timezone: "Asia/Kolkata" });
      } catch (e) {
        const msg = e instanceof Error ? e.message : "";
        if (msg.includes("Unauthorized") && attempt < 14) {
          await new Promise((r) => setTimeout(r, 200));
          continue;
        }
        throw e;
      }
    }
    throw new Error("Session took too long to establish. Tap once more cleanly.");
  };

  const handleAuthAndCreate = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      let signedInMode = mode;
      if (!live.isAuthenticated) {
        const cleanEmail = email.trim().toLowerCase();
        if (!cleanEmail || password.length < 8) {
          setErrorMsg("Enter your email and a password of at least 8 characters.");
          return;
        }
        const res =
          mode === "signup"
            ? await signUp({ username: cleanEmail, password })
            : await signIn({ username: cleanEmail, password });

        if (res.status !== "complete") {
          setErrorMsg(`Auth error: ${res.userError.error}`);
          return;
        }
      } else {
        signedInMode = "signup";
      }

      if (!activeSpace && signedInMode === "signup") {
        await createSpaceWithRetry(name.trim() || "Manthan");
        success();
        router.push("/onboarding/invite");
        return;
      }

      success();
      if (activeSpace) {
        router.replace("/(tabs)");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not complete setup.");
    } finally {
      setBusy(false);
    }
  };

  if (live.isAuthenticated && activeSpace) {
    return (
      <UsCard className="gap-4">
        <Text className="text-[12px] font-semibold tracking-[1.2px] text-muted-foreground">
          LIVE SPACE ACTIVE ({live.spaceData?.memberCount ?? 1} OF 2 SEATS)
        </Text>
        <Text className="font-display text-[22px] text-foreground">
          Signed in as {live.spaceData?.profile?.displayName ?? "Member"}
        </Text>
        <PrimaryAction
          label="Invite or manage space"
          onPress={() => router.push("/onboarding/invite")}
        />
        <View className="flex-row justify-between">
          <QuietAction label="Go to Home" onPress={() => router.replace("/(tabs)")} />
          <QuietAction label="Sign out" onPress={() => void signOut()} />
        </View>
      </UsCard>
    );
  }

  return (
    <UsCard className="gap-4">
      {!live.isAuthenticated ? (
        <View className="flex-row gap-2.5">
          {(["signup", "signin"] as const).map((m) => {
            const active = mode === m;
            return (
              <GlassPill
                key={m}
                active={active}
                accent={active}
                onPress={() => {
                  tick();
                  setMode(m);
                  setErrorMsg(null);
                }}
                className="flex-1 min-h-[44px]"
              >
                <Text
                  className={`text-[13.5px] ${
                    active ? "font-semibold text-foreground" : "font-medium text-muted-foreground"
                  }`}
                >
                  {m === "signup" ? "Create account" : "Sign in"}
                </Text>
              </GlassPill>
            );
          })}
        </View>
      ) : null}

      {mode === "signup" ? (
        <SoftInput value={name} onChangeText={setName} placeholder="Your display name" />
      ) : null}

      {!live.isAuthenticated ? (
        <>
          <SoftInput
            value={email}
            onChangeText={setEmail}
            placeholder="Email address"
            autoCapitalize="none"
            keyboardType="email-address"
          />
          <SoftInput
            value={password}
            onChangeText={setPassword}
            placeholder="Password (8+ characters)"
            secureTextEntry
          />
        </>
      ) : null}

      {errorMsg ? <Text className="text-[13px] text-destructive">{errorMsg}</Text> : null}

      <PrimaryAction
        label={
          busy || signingUp || signingIn
            ? "Connecting..."
            : live.isAuthenticated
              ? "Create your two-person space"
              : mode === "signup"
                ? "Create account & space"
                : "Sign in"
        }
        disabled={busy || signingUp || signingIn}
        onPress={handleAuthAndCreate}
      />

      <View className="gap-2.5 pt-1">
        <GlassPill
          onPress={() => {
            tick();
            router.push("/onboarding/accept");
          }}
          className="min-h-[50px] w-full justify-between px-4"
        >
          <View className="flex-row items-center gap-2.5">
            <SymbolView {...symbolProps("envelope")} size={16} tintColor={colors.rose} />
            <Text className="text-[14px] font-medium text-foreground">
              Already have an invite? Accept invite
            </Text>
          </View>
          <SymbolView {...symbolProps("chevron.right")} size={13} tintColor={colors.mutedForeground} />
        </GlassPill>

        <GlassPill
          onPress={() => {
            tick();
            router.push("/onboarding/recovery");
          }}
          className="min-h-[50px] w-full justify-between px-4"
        >
          <View className="flex-row items-center gap-2.5">
            <SymbolView {...symbolProps("key")} size={16} tintColor={colors.rose} />
            <Text className="text-[14px] font-medium text-foreground">
              Lost your phone? Account recovery
            </Text>
          </View>
          <SymbolView {...symbolProps("chevron.right")} size={13} tintColor={colors.mutedForeground} />
        </GlassPill>
      </View>
    </UsCard>
  );
}

export default function CreateSpaceScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const live = useLiveUs();
  const [name, setName] = useState("Manthan");
  const [email, setEmail] = useState("");
  const [created, setCreated] = useState(false);

  return (
    <PaperPage>
      <AppBack />
      <View className="mb-4 items-center">
        <PairMark size={44} />
      </View>
      <PageTitle
        eyebrow="Step 1 · Entry"
        title="Create your private space"
        detail="Backed by Convex Auth + server-enforced two-member lock. Set your display name, then generate a single-use invite for Saee."
      />

      {live.isConfigured ? (
        <LiveCreateSpaceCard />
      ) : (
        <UsCard className="gap-4">
          <SoftInput value={name} onChangeText={setName} placeholder="Your display name" />
          <SoftInput
            value={email}
            onChangeText={setEmail}
            placeholder="Email for sign-in & recovery"
            autoCapitalize="none"
            keyboardType="email-address"
          />

          {created ? (
            <View className="gap-3 rounded-control bg-secondary p-4">
              <Text className="text-[15px] font-medium text-foreground">
                Preview space created (1 of 2 seats). Next: generate a single-use invite.
              </Text>
              <PrimaryAction
                label="Go to invite & co-design"
                onPress={() => router.push("/onboarding/invite")}
              />
            </View>
          ) : (
            <PrimaryAction
              label="Create space (sample preview)"
              disabled={!name.trim()}
              onPress={() => {
                success();
                setCreated(true);
              }}
            />
          )}

          <View className="gap-2.5 pt-1">
            <GlassPill
              onPress={() => {
                tick();
                router.push("/onboarding/accept");
              }}
              className="min-h-[50px] w-full justify-between px-4"
            >
              <View className="flex-row items-center gap-2.5">
                <SymbolView {...symbolProps("envelope")} size={16} tintColor={colors.rose} />
                <Text className="text-[14px] font-medium text-foreground">
                  Already have an invite? Accept invite
                </Text>
              </View>
              <SymbolView {...symbolProps("chevron.right")} size={13} tintColor={colors.mutedForeground} />
            </GlassPill>

            <GlassPill
              onPress={() => {
                tick();
                router.push("/onboarding/recovery");
              }}
              className="min-h-[50px] w-full justify-between px-4"
            >
              <View className="flex-row items-center gap-2.5">
                <SymbolView {...symbolProps("key")} size={16} tintColor={colors.rose} />
                <Text className="text-[14px] font-medium text-foreground">
                  Lost your phone? Account recovery
                </Text>
              </View>
              <SymbolView {...symbolProps("chevron.right")} size={13} tintColor={colors.mutedForeground} />
            </GlassPill>
          </View>
        </UsCard>
      )}
    </PaperPage>
  );
}
