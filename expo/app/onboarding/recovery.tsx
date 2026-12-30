import { useMutation } from "convex/react";
import { useState } from "react";
import { Text, View } from "react-native";

import { api } from "@/convex/_generated/api";
import {
  AppBack,
  PageTitle,
  PaperPage,
  PrimaryAction,
  SoftInput,
  UsCard,
} from "@/features/shared";
import { success } from "@/lib/haptics";
import { useLiveUs } from "@/lib/useLiveUs";

function LivePasswordUpdateCard() {
  const changePassword = useMutation(api.auth.changePassword);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  return (
    <UsCard className="gap-4">
      <Text className="text-[12px] font-semibold tracking-[1.2px] text-muted-foreground">
        UPDATE PASSWORD ON THIS DEVICE
      </Text>
      <SoftInput
        value={currentPassword}
        onChangeText={setCurrentPassword}
        placeholder="Current password"
        secureTextEntry
      />
      <SoftInput
        value={newPassword}
        onChangeText={setNewPassword}
        placeholder="New password (8+ characters)"
        secureTextEntry
      />
      {statusMsg ? <Text className="text-[13px] text-foreground">{statusMsg}</Text> : null}
      <PrimaryAction
        label="Update password"
        disabled={!currentPassword || newPassword.length < 8}
        onPress={async () => {
          const res = await changePassword({ currentPassword, newPassword });
          if (res.success) {
            success();
            setStatusMsg("Password updated securely.");
            setCurrentPassword("");
            setNewPassword("");
          } else {
            setStatusMsg(`Could not update: ${res.userError.error}`);
          }
        }}
      />
    </UsCard>
  );
}

export default function AccountRecoveryScreen() {
  const live = useLiveUs();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);

  return (
    <PaperPage>
      <AppBack />
      <PageTitle
        eyebrow="Lost-device recovery"
        title="Recover your seat safely"
        detail="Losing a phone should never mean losing your memories. Sign back in on your new phone using your email + password and revoke the old session."
      />

      {live.isConfigured && live.isAuthenticated ? (
        <LivePasswordUpdateCard />
      ) : (
        <UsCard className="gap-4">
          <SoftInput
            value={email}
            onChangeText={setEmail}
            placeholder="Your account email"
            keyboardType="email-address"
            autoCapitalize="none"
          />
          {sent ? (
            <View className="rounded-control bg-secondary p-4">
              <Text className="text-[14px] leading-6 text-foreground">
                Sign in on your new phone via Create Space → Sign in, then open Settings → Privacy to revoke the lost phone. Your two-person space and R2 media remain intact.
              </Text>
            </View>
          ) : (
            <PrimaryAction
              label="Continue recovery"
              disabled={!email.trim()}
              onPress={() => {
                success();
                setSent(true);
              }}
            />
          )}
        </UsCard>
      )}
    </PaperPage>
  );
}
