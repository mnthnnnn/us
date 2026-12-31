import {
  useSignInWithUsernamePassword,
  useSignUpWithUsernamePassword,
} from "@convex-dev/auth/methods/username-password/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { useMutation } from "convex/react";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DuskBackdrop, GlassSheet } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import { computeDaysCounter } from "@/convex/lib/daysCounter";
import { impact, success, tick } from "@/lib/haptics";
import { symbolProps } from "@/lib/symbols";
import { useAppColorScheme, useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";

type AuthTab = "login" | "create" | "invite";

function formatFriendlyAuthError(raw: unknown): string {
  const msg = raw instanceof Error ? raw.message : String(raw ?? "");
  const lower = msg.toLowerCase();
  if (lower.includes("invalid invite") || lower.includes("not found")) {
    return "That invite code doesn't match right now — double-check with your partner.";
  }
  if (lower.includes("already been used") || lower.includes("revoked")) {
    return "This invite code was already used. Ask Manthan for a fresh invite link.";
  }
  if (lower.includes("expired")) {
    return "That invite code expired — ask Manthan to generate a new 7-day code.";
  }
  if (lower.includes("two") || lower.includes("full") || lower.includes("limit")) {
    return "This space is locked to just the two of you.";
  }
  if (lower.includes("already") && lower.includes("exist")) {
    return "An account with this email already exists — switch to Login to enter.";
  }
  if (lower.includes("invalid") || lower.includes("credential") || lower.includes("password")) {
    return "Email or password didn't match — try again gently or tap Forgot password.";
  }
  if (lower.includes("already in an active space")) {
    return "Your account is already inside your shared space — refreshing now.";
  }
  return msg.replace(/^Uncaught Error:\s*/i, "").slice(0, 140) || "Couldn't sign in right now. Please try once more.";
}

function IntersectingCirclesHeader({ merged }: { merged: boolean }) {
  const dark = useAppColorScheme() === "dark";
  const mergeOffset = useSharedValue(0);

  useEffect(() => {
    mergeOffset.value = withSpring(merged ? 8 : 0, { damping: 16, stiffness: 180 });
  }, [merged, mergeOffset]);

  const leftStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: mergeOffset.value }],
  }));
  const rightStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -mergeOffset.value }],
  }));

  return (
    <View className="items-center justify-center py-1" style={{ height: 112 }}>
      {/* Soft orbital halo ring matching reference */}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          width: 214,
          height: 102,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: dark ? "rgba(255,217,226,0.16)" : "rgba(218, 168, 178, 0.34)",
          transform: [{ rotate: "-4deg" }],
        }}
      />

      <View className="flex-row items-center justify-center">
        <Animated.View
          style={[
            {
              width: 92,
              height: 92,
              borderRadius: 46,
              marginRight: -16,
              borderWidth: 2,
              borderColor: dark ? "rgba(255,255,255,0.28)" : "#FFFFFF",
              overflow: "hidden",
              alignItems: "center",
              justifyContent: "center",
              shadowColor: "#E86A92",
              shadowOpacity: 0.22,
              shadowRadius: 16,
              shadowOffset: { width: 0, height: 6 },
              elevation: 4,
            },
            leftStyle,
          ]}
        >
          <LinearGradient
            colors={dark ? ["#4E264D", "#2E1535"] : ["#FCE9E4", "#F4C5CE"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <Text
            className="font-display text-[28px]"
            style={{ color: dark ? "#FFE8EE" : "#7A475B" }}
          >
            S
          </Text>
          <Text
            className="text-[9.5px] font-semibold tracking-[1.2px]"
            style={{ color: dark ? "rgba(255,232,238,0.68)" : "rgba(122,71,91,0.68)" }}
          >
            SAEE
          </Text>
        </Animated.View>

        <Animated.View
          style={[
            {
              width: 92,
              height: 92,
              borderRadius: 46,
              marginLeft: -16,
              borderWidth: 2,
              borderColor: dark ? "rgba(255,255,255,0.28)" : "#FFFFFF",
              overflow: "hidden",
              alignItems: "center",
              justifyContent: "center",
              shadowColor: "#E86A92",
              shadowOpacity: 0.22,
              shadowRadius: 16,
              shadowOffset: { width: 0, height: 6 },
              elevation: 4,
            },
            rightStyle,
          ]}
        >
          <LinearGradient
            colors={dark ? ["#3E2346", "#25122D"] : ["#F9DFD4", "#F0B9C6"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <Text
            className="font-display text-[28px]"
            style={{ color: dark ? "#FFE8EE" : "#7A475B" }}
          >
            M
          </Text>
          <Text
            className="text-[9.5px] font-semibold tracking-[1.2px]"
            style={{ color: dark ? "rgba(255,232,238,0.68)" : "rgba(122,71,91,0.68)" }}
          >
            MANTHAN
          </Text>
        </Animated.View>

        {/* Center intersection lens heart */}
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            width: 28,
            height: 28,
            borderRadius: 14,
            backgroundColor: dark ? "rgba(61,30,58,0.72)" : "rgba(255, 246, 242, 0.90)",
            borderWidth: 1,
            borderColor: dark ? "rgba(255,255,255,0.22)" : "rgba(232,106,146,0.26)",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: 13, color: "#D6657E" }}>♡</Text>
        </View>
      </View>
    </View>
  );
}

function GlassField({
  icon,
  placeholder,
  value,
  onChangeText,
  secureTextEntry,
  showPassword,
  onToggleShowPassword,
  keyboardType,
  autoCapitalize = "none",
  maxLength,
}: {
  icon: Parameters<typeof symbolProps>[0];
  placeholder: string;
  value: string;
  onChangeText: (v: string) => void;
  secureTextEntry?: boolean;
  showPassword?: boolean;
  onToggleShowPassword?: () => void;
  keyboardType?: "default" | "email-address";
  autoCapitalize?: "none" | "words" | "characters";
  maxLength?: number;
}) {
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";

  return (
    <View
      className="min-h-[50px] flex-row items-center gap-3 rounded-[16px] px-3.5"
      style={{
        backgroundColor: dark ? "rgba(255,255,255,0.08)" : "rgba(255, 252, 249, 0.88)",
        borderWidth: 1,
        borderColor: dark ? "rgba(255,255,255,0.14)" : "rgba(230, 206, 212, 0.72)",
      }}
    >
      <SymbolView {...symbolProps(icon)} size={16} tintColor={colors.mutedForeground} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.mutedForeground}
        secureTextEntry={secureTextEntry && !showPassword}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        maxLength={maxLength}
        selectionColor={colors.rose}
        className="flex-1 py-2.5 text-[15px] text-foreground"
        style={
          Platform.OS === "web"
            ? ({ outlineStyle: "none" } as object)
            : undefined
        }
      />
      {onToggleShowPassword ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={showPassword ? "Hide password" : "Show password"}
          onPress={() => {
            tick();
            onToggleShowPassword();
          }}
          hitSlop={10}
          className="h-8 w-8 items-center justify-center rounded-full"
        >
          <SymbolView
            {...symbolProps(showPassword ? "eye.slash" : "eye")}
            size={16}
            tintColor={colors.mutedForeground}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * Signed-out "Welcome to US · Enter Our Space" entry gate matching the Blush Ivory reference UI.
 * Lets both partners sign in, create their own private account, or enter an invite code right on the main screen.
 */
export function EnterOurSpaceGate({ initialTab = "login", initialInviteCode = "" }: {
  initialTab?: AuthTab;
  initialInviteCode?: string;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const dark = useAppColorScheme() === "dark";
  const colors = useThemeColors();
  const live = useLiveUs();

  const { signIn, pending: signingIn } = useSignInWithUsernamePassword(api.auth);
  const { signUp, pending: signingUp } = useSignUpWithUsernamePassword(api.auth);
  const { signOut } = useAuthActions();
  const createSpace = useMutation(api.spaces.createSpace);
  const acceptInvite = useMutation(api.spaces.acceptInvitation);

  const [tab, setTab] = useState<AuthTab>(
    initialInviteCode ? "invite" : live.isAuthenticated ? "invite" : initialTab,
  );
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [inviteCode, setInviteCode] = useState(initialInviteCode);
  const [createWithInvite, setCreateWithInvite] = useState(false);
  const [circlesMerged, setCirclesMerged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const daysInfo = computeDaysCounter("2026-06-29", "Asia/Kolkata");

  const runWithSessionRetry = async <T,>(fn: () => Promise<T>): Promise<T> => {
    for (let attempt = 0; attempt < 15; attempt++) {
      try {
        return await fn();
      } catch (e) {
        const msg = e instanceof Error ? e.message : "";
        if (msg.includes("Unauthorized") && attempt < 14) {
          await new Promise((r) => setTimeout(r, 200));
          continue;
        }
        throw e;
      }
    }
    throw new Error("Taking a second to verify your session — tap Enter once more.");
  };

  const handleSubmit = async () => {
    if (busy || signingIn || signingUp) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const cleanName = name.trim();
      const cleanCode = inviteCode.trim().toUpperCase();

      if (tab === "login") {
        if (!live.isAuthenticated) {
          if (!cleanEmail || !password) {
            setErrorMsg("Enter your email and password to step inside.");
            return;
          }
          const res = await signIn({ username: cleanEmail, password });
          if (res.status !== "complete") {
            setErrorMsg(formatFriendlyAuthError(res.userError.error));
            return;
          }
        }
        setCirclesMerged(true);
        success();
        return;
      }

      if (tab === "invite") {
        if (!cleanCode) {
          setErrorMsg("Enter the invite code shared by Manthan (e.g. US-XXXX-YYYY).");
          return;
        }
        if (!live.isAuthenticated) {
          if (!cleanEmail || password.length < 8) {
            setErrorMsg("Enter your email and choose a password (8+ characters) for your own account.");
            return;
          }
          const res = await signUp({ username: cleanEmail, password });
          if (res.status !== "complete") {
            setErrorMsg(formatFriendlyAuthError(res.userError.error));
            return;
          }
        }
        await runWithSessionRetry(() =>
          acceptInvite({
            inviteCode: cleanCode,
            displayName: cleanName || "Saee",
            timezone: "Asia/Kolkata",
          }),
        );
        setCirclesMerged(true);
        success();
        return;
      }

      // tab === "create"
      if (!live.isAuthenticated) {
        if (!cleanEmail || password.length < 8) {
          setErrorMsg("Enter your email and create a password of at least 8 characters.");
          return;
        }
        const res = await signUp({ username: cleanEmail, password });
        if (res.status !== "complete") {
          setErrorMsg(formatFriendlyAuthError(res.userError.error));
          return;
        }
      }

      if (createWithInvite && cleanCode) {
        await runWithSessionRetry(() =>
          acceptInvite({
            inviteCode: cleanCode,
            displayName: cleanName || "Saee",
            timezone: "Asia/Kolkata",
          }),
        );
      } else {
        await runWithSessionRetry(() =>
          createSpace({
            displayName: cleanName || "Manthan",
            spaceName: "Us",
            timezone: "Asia/Kolkata",
          }),
        );
      }
      setCirclesMerged(true);
      success();
    } catch (e) {
      impact();
      setErrorMsg(formatFriendlyAuthError(e));
    } finally {
      setBusy(false);
    }
  };

  const buttonLabel =
    busy || signingIn || signingUp
      ? "Opening..."
      : tab === "login"
        ? "Enter Our Space"
        : tab === "invite"
          ? "Join Our Space"
          : createWithInvite
            ? "Create Account & Join"
            : "Create Our Space";

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-background"
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <DuskBackdrop tone="dusk" />
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          paddingTop: Math.max(24, insets.top + 14),
          paddingBottom: Math.max(24, insets.bottom + 14),
          paddingHorizontal: 20,
        }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View className="mx-auto w-full max-w-[400px] items-center">
          {/* Interactive Merge-Circles Header */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Merge our two circles"
            onPress={() => {
              tick();
              setCirclesMerged((v) => !v);
            }}
          >
            <IntersectingCirclesHeader merged={circlesMerged} />
          </Pressable>

          {/* Editorial Title Matching Reference */}
          <View className="mt-2 items-center">
            <Text className="font-display text-[33px] leading-[38px] tracking-[-0.5px] text-foreground">
              <Text style={{ fontStyle: "italic", fontWeight: "400" }}>Welcome to </Text>
              <Text style={{ fontWeight: "600" }}>US</Text>
            </Text>

            <View className="my-2 flex-row items-center gap-2.5">
              <View className="h-[1px] w-10 bg-rose/25" />
              <Text style={{ fontSize: 12, color: "#D6657E" }}>♡</Text>
              <View className="h-[1px] w-10 bg-rose/25" />
            </View>

            <Text className="text-[10.5px] font-semibold tracking-[2.8px] text-muted-foreground">
              ENTER OUR SPACE
            </Text>
            <Text className="mt-1 text-[13.5px] text-muted-foreground">
              Your private place for two.
            </Text>
          </View>

          {/* Frosted Glass Auth Card */}
          <GlassSheet
            hero
            className="mt-5 w-full gap-4 p-5"
            style={{
              borderRadius: 28,
              backgroundColor: dark ? "rgba(42, 22, 56, 0.86)" : "rgba(255, 250, 246, 0.86)",
              borderWidth: 1,
              borderColor: dark ? "rgba(255,224,236,0.16)" : "rgba(255,255,255,0.96)",
            }}
          >
            {/* 3-Tab Switcher: Login | Create Account | Invite Code */}
            <View
              className="flex-row items-center rounded-[16px] p-1"
              style={{
                backgroundColor: dark ? "rgba(255,255,255,0.06)" : "rgba(232, 210, 212, 0.34)",
              }}
            >
              {(
                [
                  { key: "login", label: "Login" },
                  { key: "create", label: "Create Account" },
                  { key: "invite", label: "Invite Code" },
                ] as const
              ).map((item) => {
                const active = tab === item.key;
                return (
                  <Pressable
                    key={item.key}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      tick();
                      setTab(item.key);
                      setErrorMsg(null);
                    }}
                    className="flex-1 items-center justify-center rounded-[13px] py-2"
                    style={
                      active
                        ? {
                            backgroundColor: dark ? "rgba(255,255,255,0.16)" : "#FFFFFF",
                            shadowColor: "#3D1E3A",
                            shadowOpacity: 0.08,
                            shadowRadius: 8,
                            shadowOffset: { width: 0, height: 2 },
                            elevation: 2,
                          }
                        : undefined
                    }
                  >
                    <Text
                      numberOfLines={1}
                      className={`text-[12.5px] ${
                        active ? "font-semibold text-foreground" : "font-medium text-muted-foreground"
                      }`}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {live.isAuthenticated && !live.spaceId ? (
              <View
                className="flex-row items-center justify-between rounded-[14px] px-3.5 py-2"
                style={{
                  backgroundColor: dark ? "rgba(232,106,146,0.16)" : "rgba(255, 226, 232, 0.60)",
                }}
              >
                <Text className="flex-1 text-[12px] font-medium text-foreground">
                  Account signed in · finish joining or creating your space below
                </Text>
                <Pressable
                  onPress={() => {
                    tick();
                    void signOut().catch(() => {});
                  }}
                >
                  <Text className="ml-2 text-[12px] font-semibold text-rose">Sign out</Text>
                </Pressable>
              </View>
            ) : null}

            {/* Form Inputs */}
            <View className="gap-3">
              {tab === "create" || tab === "invite" ? (
                <GlassField
                  icon="person"
                  placeholder={tab === "invite" ? "Your name (e.g. Saee)" : "Your name (e.g. Manthan)"}
                  value={name}
                  onChangeText={setName}
                  autoCapitalize="words"
                  maxLength={60}
                />
              ) : null}

              {tab === "invite" ? (
                <GlassField
                  icon="heart.text.square"
                  placeholder="Invite code (e.g. US-XXXX-YYYY)"
                  value={inviteCode}
                  onChangeText={setInviteCode}
                  autoCapitalize="characters"
                  maxLength={24}
                />
              ) : null}

              {!live.isAuthenticated ? (
                <>
                  <GlassField
                    icon="envelope"
                    placeholder="Email address"
                    value={email}
                    onChangeText={setEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                  <GlassField
                    icon="lock"
                    placeholder={tab === "login" ? "Password" : "Create password (min 8 chars)"}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry
                    showPassword={showPassword}
                    onToggleShowPassword={() => setShowPassword((v) => !v)}
                  />
                </>
              ) : null}

              {tab === "create" ? (
                <View className="gap-2.5">
                  <Pressable
                    onPress={() => {
                      tick();
                      setCreateWithInvite((v) => !v);
                    }}
                    className="self-start px-1 py-0.5"
                  >
                    <Text className="text-[12.5px] font-medium text-rose">
                      {createWithInvite
                        ? "← Creating a brand-new space instead"
                        : "Already have Manthan's invite code? Tap to enter it"}
                    </Text>
                  </Pressable>
                  {createWithInvite ? (
                    <GlassField
                      icon="heart.text.square"
                      placeholder="Invite code (e.g. US-XXXX-YYYY)"
                      value={inviteCode}
                      onChangeText={setInviteCode}
                      autoCapitalize="characters"
                      maxLength={24}
                    />
                  ) : null}
                </View>
              ) : null}

              {tab === "login" ? (
                <View className="flex-row items-center justify-between px-1">
                  <Pressable
                    onPress={() => {
                      tick();
                      router.push("/lock");
                    }}
                  >
                    <Text className="text-[12.5px] font-medium text-muted-foreground">
                      Secret date lock · 29·06
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      tick();
                      router.push("/onboarding/recovery");
                    }}
                  >
                    <Text className="text-[12.5px] font-semibold text-rose">Forgot password?</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>

            {errorMsg ? (
              <View
                className="rounded-[14px] px-3.5 py-2.5"
                style={{
                  backgroundColor: "rgba(201, 82, 94, 0.10)",
                  borderWidth: 1,
                  borderColor: "rgba(201, 82, 94, 0.24)",
                }}
              >
                <Text className="text-[12.5px] leading-[18px] text-destructive">{errorMsg}</Text>
              </View>
            ) : null}

            {/* Rose-Dusty Primary Action Button */}
            <Pressable
              accessibilityRole="button"
              disabled={busy || signingIn || signingUp}
              onPress={() => void handleSubmit()}
              className={`min-h-[52px] flex-row items-center justify-center overflow-hidden rounded-full px-5 active:scale-[0.985] ${
                busy || signingIn || signingUp ? "opacity-60" : ""
              }`}
              style={{
                borderWidth: 1,
                borderColor: "rgba(255,255,255,0.45)",
                shadowColor: "#C86778",
                shadowOpacity: 0.28,
                shadowRadius: 16,
                shadowOffset: { width: 0, height: 6 },
                elevation: 4,
              }}
            >
              <LinearGradient
                colors={["#D9828D", "#C86676"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <Text className="text-[16px] font-semibold tracking-[-0.1px] text-white">
                {buttonLabel}
              </Text>
              <View
                style={{
                  position: "absolute",
                  right: 10,
                  width: 32,
                  height: 32,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: "rgba(255,255,255,0.48)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <SymbolView {...symbolProps("arrow.right")} size={14} tintColor="#FFFFFF" />
              </View>
            </Pressable>
          </GlassSheet>

          {/* Footer Counter Matching Reference */}
          <View className="mt-6 items-center gap-1">
            <Text
              className="font-display text-[17px] text-muted-foreground"
              style={{ fontStyle: "italic" }}
            >
              {daysInfo.days} days of us
            </Text>
            <Text style={{ fontSize: 11, color: colors.rose, opacity: 0.78 }}>♥</Text>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
