import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Platform, Text, View } from "react-native";

import { api } from "@/convex/_generated/api";
import {
  AppBack,
  PageTitle,
  PairMark,
  PaperDivider,
  PaperPage,
  PrimaryAction,
  SectionHeading,
  UsCard,
} from "@/features/shared";
import { success } from "@/lib/haptics";
import { useLiveUs } from "@/lib/useLiveUs";
import {
  isIosSafariBrowser,
  isStandalonePwa,
  isWebPushSupported,
  subscribeToWebPushFromUserTap,
} from "@/lib/webPush";

export default function PwaInstallGuideScreen() {
  const live = useLiveUs();
  const vapidPublicKey = useQuery(
    api.notifications.getVapidPublicKey,
    live.isAuthenticated ? {} : "skip",
  );
  const saveWebSub = useMutation(api.notifications.saveWebPushSubscription);

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const standalone = isStandalonePwa();
  const iosBrowser = isIosSafariBrowser();
  const pushSupported = isWebPushSupported();

  const handleEnablePush = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!vapidPublicKey) {
      setErrorMsg("Sign into your Us account first so push encryption keys load from Convex.");
      return;
    }
    setBusy(true);
    try {
      const sub = await subscribeToWebPushFromUserTap(vapidPublicKey);
      await saveWebSub({
        spaceId: live.spaceId,
        endpoint: sub.endpoint,
        p256dh: sub.p256dh,
        auth: sub.auth,
        userAgent: sub.userAgent,
      });
      success();
      setStatusMsg("Notifications enabled for this Home Screen app.");
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Could not enable Web Push.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <PaperPage>
      <AppBack />
      <PageTitle
        eyebrow="iPhone Home Screen PWA"
        title="Install Us cleanly"
        detail="Full-screen, offline-resilient, and private — with Web Push notifications delivered straight to your lock screen with generic copy."
      />

      <UsCard hero className="mb-5 items-center gap-3 py-6">
        <PairMark size={46} />
        <Text className="text-center font-display text-[22px] text-foreground">
          {Platform.OS !== "web"
            ? "Running native app"
            : standalone
              ? "Installed on Home Screen"
              : iosBrowser
                ? "Open in iPhone Safari — ready to add"
                : "Web app ready"}
        </Text>
        <Text className="text-center text-[14px] leading-6 text-muted-foreground">
          {standalone
            ? "You are inside the standalone US app. Tap below to activate quiet push notifications."
            : "Add US to your iPhone Home Screen first, then open it from the icon to enable Web Push."}
        </Text>
      </UsCard>

      <SectionHeading title="Three steps on iPhone (Safari)" />
      <UsCard className="mb-5 gap-3">
        <Text className="text-[15px] leading-6 text-foreground">
          1. Tap the <Text className="font-semibold">Share</Text> button at the bottom of Safari.
        </Text>
        <PaperDivider />
        <Text className="text-[15px] leading-6 text-foreground">
          2. Scroll down and tap <Text className="font-semibold">Add to Home Screen</Text>, then tap Add.
        </Text>
        <PaperDivider />
        <Text className="text-[15px] leading-6 text-foreground">
          3. Close Safari, open the <Text className="font-semibold">US</Text> icon from your Home Screen, and tap the button below.
        </Text>
      </UsCard>

      <SectionHeading title="Web Push & Badge API" />
      <UsCard className="gap-3">
        <Text className="text-[14px] leading-6 text-muted-foreground">
          Apple requires push notifications to be requested from an explicit button tap inside the installed Home Screen app. Badges count only direct items (unread chat, missed calls, opened letters).
        </Text>
        {statusMsg ? <Text className="text-[13px] font-medium text-foreground">{statusMsg}</Text> : null}
        {errorMsg ? <Text className="text-[13px] text-destructive">{errorMsg}</Text> : null}
        <PrimaryAction
          label={
            busy
              ? "Enabling notifications..."
              : pushSupported
                ? "Enable Web Push on this device"
                : "Install to Home Screen first"
          }
          disabled={busy}
          onPress={() => void handleEnablePush()}
        />
      </UsCard>
    </PaperPage>
  );
}
