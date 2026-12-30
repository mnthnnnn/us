import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Text, View } from "react-native";

import { GlassSheet } from "@/components/ui/LiquidGlass";
import {
  AppBack,
  PageTitle,
  PaperDivider,
  PaperPage,
  QuietAction,
  SectionHeading,
  UsCard,
} from "@/features/shared";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

const CUTE_RULES = [
  {
    icon: "sun.max.fill" as const,
    title: "Clause 1 · Smile Daily Tax",
    detail: "At least one genuine smile before bed — no exceptions, even on busy weekdays.",
  },
  {
    icon: "camera.fill" as const,
    title: "Clause 2 · No Hiding Cute Photos",
    detail: "Silly mirror selfies, sleepy mornings, and golden-hour photos belong straight in Memories or Little Window.",
  },
  {
    icon: "heart.fill" as const,
    title: "Clause 3 · Heartbeat Reply Rule",
    detail: "Whenever a heartbeat or gentle ping arrives, you owe one warm heartbeat (or cuddle IOU) back.",
  },
  {
    icon: "sparkles" as const,
    title: "Clause 4 · Extra Patience & Softness",
    detail: "Small disagreements end with softness first — and never go to sleep carrying heavy silence.",
  },
] as const;

export default function TermsAndHouseRulesScreen() {
  const router = useRouter();
  const colors = useThemeColors();

  return (
    <PaperPage tone="dawn">
      <AppBack />
      <PageTitle
        eyebrow="Terms, Rules & Regulations"
        title="Our Cute Rules & Regulations"
        detail="Made with love for Saee — plus our permanent private-space rules below."
      />

      <SectionHeading title="House Rules for Manthan & Saee" />
      <UsCard hero variant="accent" className="mb-6 gap-3.5 p-5">
        {CUTE_RULES.map((rule, i) => (
          <View key={rule.title} className="gap-3">
            {i > 0 ? <PaperDivider /> : null}
            <View className="flex-row items-start gap-3">
              <View className="mt-0.5 h-9 w-9 items-center justify-center rounded-full bg-white/80">
                <SymbolView {...symbolProps(rule.icon)} size={16} tintColor={colors.rose} />
              </View>
              <View className="flex-1 gap-0.5">
                <Text className="text-[15px] font-semibold text-foreground">{rule.title}</Text>
                <Text className="text-[13.5px] leading-5 text-muted-foreground">{rule.detail}</Text>
              </View>
            </View>
          </View>
        ))}
      </UsCard>

      <SectionHeading title="Space Regulations" />
      <UsCard className="mb-6 gap-3 p-5">
        <Text className="text-[14px] leading-6 text-foreground">
          <Text className="font-semibold">Rule 1 · Strictly two people only: </Text>
          Our space holds a maximum of two members — Manthan and Saee. Nobody else can ever join, follow, or see inside.
        </Text>
        <PaperDivider />
        <Text className="text-[14px] leading-6 text-foreground">
          <Text className="font-semibold">Rule 2 · No blocking &amp; no deleting us: </Text>
          Blocking or deleting each other is strictly out of bounds (tapping Block or Delete only sends back love).
        </Text>
        <PaperDivider />
        <Text className="text-[14px] leading-6 text-foreground">
          <Text className="font-semibold">Rule 3 · Private keepsakes forever: </Text>
          Your memories, diary entries, and letters belong only to the two of you, stored privately and downloadable via Export anytime.
        </Text>
        <PaperDivider />
        <Text className="text-[14px] leading-6 text-foreground">
          <Text className="font-semibold">Rule 4 · Always come back warm: </Text>
          When you need quiet rest, turn on Quiet Pause gently — everything waits safely here until you return.
        </Text>
      </UsCard>

      <GlassSheet variant="subtle" className="items-center gap-2 p-4">
        <Text className="text-center text-[12.5px] text-muted-foreground">
          Version 1.0 · Private space · Made with love by Manthan
        </Text>
        <QuietAction label="Open Quiet Pause & Export" onPress={() => router.push("/settings/leave")} />
      </GlassSheet>
    </PaperPage>
  );
}
