import { useSignUpWithUsernamePassword } from "@convex-dev/auth/methods/username-password/react";
import { useMutation } from "convex/react";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { api } from "@/convex/_generated/api";
import { TwoCirclesMerge } from "@/features/motion-primitives";
import {
  AppBack,
  PageTitle,
  PaperPage,
  PrimaryAction,
  QuietAction,
  SoftInput,
  UsCard,
} from "@/features/shared";
import { success } from "@/lib/haptics";
import { useLiveUs } from "@/lib/useLiveUs";

function LiveAcceptInviteCard({
  onConnected,
}: {
  onConnected: () => void;
}) {
  const live = useLiveUs();
  const { signUp, pending } = useSignUpWithUsernamePassword(api.auth);
  const acceptInvite = useMutation(api.spaces.acceptInvitation);

  const [displayName, setDisplayName] = useState("Saee");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const acceptWithRetry = async (inviteCode: string, cleanDisplay: string) => {
    for (let attempt = 0; attempt < 15; attempt++) {
      try {
        return await acceptInvite({
          inviteCode,
          displayName: cleanDisplay,
          timezone: "Asia/Kolkata",
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : "";
        if (msg.includes("Unauthorized") && attempt < 14) {
          await new Promise((r) => setTimeout(r, 200));
          continue;
        }
        throw e;
      }
    }
    throw new Error("Session took too long to establish. Tap Join Us once more.");
  };

  const handleJoin = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      if (!live.isAuthenticated) {
        const cleanEmail = email.trim().toLowerCase();
        if (!cleanEmail || password.length < 8) {
          setErrorMsg("Enter your email and a password of 8+ characters.");
          return;
        }
        const res = await signUp({ username: cleanEmail, password });
        if (res.status !== "complete") {
          setErrorMsg(`Auth error: ${res.userError.error}`);
          return;
        }
      }
      await acceptWithRetry(token.trim(), displayName.trim() || "Saee");
      success();
      onConnected();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Could not accept invite.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <UsCard className="gap-4">
      <SoftInput value={displayName} onChangeText={setDisplayName} placeholder="Your display name" />
      {!live.isAuthenticated ? (
        <>
          <SoftInput
            value={email}
            onChangeText={setEmail}
            placeholder="Your email"
            autoCapitalize="none"
            keyboardType="email-address"
          />
          <SoftInput
            value={password}
            onChangeText={setPassword}
            placeholder="Create password (8+ chars)"
            secureTextEntry
          />
        </>
      ) : null}
      <SoftInput
        value={token}
        onChangeText={setToken}
        placeholder="Single-use invite code (e.g. US-XXXX-XXXX-XXXX)"
        autoCapitalize="characters"
      />
      {errorMsg ? <Text className="text-[13px] text-destructive">{errorMsg}</Text> : null}
      <PrimaryAction
        label={busy || pending ? "Joining..." : "Join Us"}
        disabled={!token.trim() || busy || pending}
        onPress={handleJoin}
      />
    </UsCard>
  );
}

export default function AcceptInviteScreen() {
  const router = useRouter();
  const live = useLiveUs();
  const [token, setToken] = useState("US-7K9P-2912");
  const [connected, setConnected] = useState(false);

  return (
    <PaperPage>
      <AppBack />
      <View className="mb-4 items-center">
        <TwoCirclesMerge merged={connected} size={50} />
      </View>

      <PageTitle
        eyebrow="Explicit acceptance"
        title={connected ? "You are connected" : "Accept invitation"}
        detail={
          connected
            ? "Both phones confirm connection in real time. Now begin your first ten minutes together."
            : "Nobody is ever added silently. Enter the one-time invite code from Manthan. A third person is rejected by the server."
        }
      />

      {connected ? (
        <UsCard className="gap-4">
          <Text className="text-[15px] leading-6 text-foreground">
            2 of 2 seats filled. No third account can ever join, read, or guess its way in.
          </Text>
          <PrimaryAction
            label="Open Today's first question"
            onPress={() => router.replace("/(tabs)/days")}
          />
          <View className="items-center">
            <QuietAction label="Go to Home" onPress={() => router.replace("/(tabs)")} />
          </View>
        </UsCard>
      ) : live.isConfigured ? (
        <LiveAcceptInviteCard onConnected={() => setConnected(true)} />
      ) : (
        <UsCard className="gap-4">
          <SoftInput
            value={token}
            onChangeText={setToken}
            placeholder="Enter single-use invite code"
            autoCapitalize="characters"
          />
          <PrimaryAction
            label="Join Us (preview)"
            disabled={!token.trim()}
            onPress={() => {
              success();
              setConnected(true);
            }}
          />
        </UsCard>
      )}
    </PaperPage>
  );
}
