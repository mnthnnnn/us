import { Text, View } from "react-native";

import {
  AppBack,
  PairMark,
  PageTitle,
  PaperDivider,
  PaperPage,
  SectionHeading,
  UsCard,
} from "@/features/shared";

export default function AboutAndPoliciesScreen() {
  return (
    <PaperPage>
      <AppBack />
      <View className="mb-4 items-center">
        <PairMark size={48} />
      </View>
      <PageTitle
        eyebrow="About US"
        title="Made by Manthan. Only for us."
        detail="One complete private world for two people — Manthan and Saee."
      />

      <SectionHeading title="Privacy policy & honest commitments" />
      <UsCard className="gap-3">
        <Text className="text-[14px] leading-6 text-foreground">
          <Text className="font-semibold">Two people only: </Text>
          A hard maximum of two active members is enforced on the server. No public profiles, discovery, followers, ads, or engagement counts exist anywhere.
        </Text>
        <PaperDivider />
        <Text className="text-[14px] leading-6 text-foreground">
          <Text className="font-semibold">Honest encryption: </Text>
          Traffic uses TLS in transit and provider encryption at rest, with Row Level Security on every table and storage bucket. We never claim end-to-end encryption unless truly implemented and independently reviewed.
        </Text>
        <PaperDivider />
        <Text className="text-[14px] leading-6 text-foreground">
          <Text className="font-semibold">Screenshot honesty: </Text>
          No software can truly prevent the other person from screenshotting what they can see. Us states this plainly and relies on mutual trust.
        </Text>
        <PaperDivider />
        <Text className="text-[14px] leading-6 text-muted-foreground">
          Version 1.0 · Private space for Manthan &amp; Saee
        </Text>
      </UsCard>
    </PaperPage>
  );
}
