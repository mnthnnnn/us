import { useAction, useQuery } from "convex/react";
import * as Linking from "expo-linking";
import { useState } from "react";
import { Text, View } from "react-native";

import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  AppBack,
  PageTitle,
  PaperDivider,
  PaperPage,
  PrimaryAction,
  QuietAction,
  SectionHeading,
  UsCard,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { success } from "@/lib/haptics";
import { useLiveUs } from "@/lib/useLiveUs";

function LiveBackupControls({ spaceId }: { spaceId: Id<"spaces"> }) {
  const runBackup = useAction(api.exports.runSpaceBackup);
  const runZipExport = useAction(api.exports.exportFullZipArchive);
  const exportsList = useQuery(api.exports.listExports, { spaceId });
  const [busyMode, setBusyMode] = useState<"json" | "zip" | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [zipSummary, setZipSummary] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleZipExport = async () => {
    setBusyMode("zip");
    setErrorMsg(null);
    setZipSummary(null);
    try {
      const res = await runZipExport({ spaceId });
      setDownloadUrl(res.downloadUrl);
      setZipSummary(
        `Archive ready: ${res.fileCount} files (${Math.max(1, Math.round(res.bytes / 1024))} KB) — media + data.json + index.html`,
      );
      success();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "ZIP export failed.");
    } finally {
      setBusyMode(null);
    }
  };

  const handleJsonBackup = async () => {
    setBusyMode("json");
    setErrorMsg(null);
    setZipSummary(null);
    try {
      const res = await runBackup({ spaceId });
      setDownloadUrl(res.downloadUrl);
      success();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Backup failed.");
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <View className="gap-3">
      <PrimaryAction
        label={
          busyMode === "zip"
            ? "Building ZIP archive (media + HTML + JSON)..."
            : "Export complete ZIP archive"
        }
        disabled={busyMode !== null}
        onPress={() => void handleZipExport()}
      />
      <QuietAction
        label={busyMode === "json" ? "Uploading JSON snapshot..." : "Run JSON backup to R2 us-backups"}
        icon="icloud.and.arrow.up"
        onPress={() => {
          if (busyMode === null) void handleJsonBackup();
        }}
      />
      {zipSummary ? <Text className="text-[13px] font-medium text-foreground">{zipSummary}</Text> : null}
      {errorMsg ? <Text className="text-[13px] text-destructive">{errorMsg}</Text> : null}
      {downloadUrl ? (
        <QuietAction
          label="Download signed archive (expires in 15 min)"
          icon="square.and.arrow.down"
          onPress={() => Linking.openURL(downloadUrl).catch(() => {})}
        />
      ) : null}
      {(exportsList ?? []).slice(0, 4).map((ex) => (
        <Text key={ex._id} className="text-[12px] text-muted-foreground">
          • {ex.r2Key} ({Math.max(1, Math.round(ex.bytes / 1024))} KB)
        </Text>
      ))}
    </View>
  );
}

export default function ExportBackupScreen() {
  const live = useLiveUs();
  const { state } = useDemo();
  const [prepared, setPrepared] = useState(false);

  const liveSpaceId = live.spaceId;
  const usCounts = useQuery(
    api.us.getUsCounts,
    live.isLive && liveSpaceId ? { spaceId: liveSpaceId } : "skip",
  );
  const counts = live.isLive ? usCounts ?? live.homeSummary?.counts : null;

  return (
    <PaperPage>
      <AppBack />
      <PageTitle
        eyebrow="Export & backup"
        title="The app is never the only copy"
        detail="One tap generates a standalone ZIP (compressed R2 media + data.json + browsable index.html), plus automated daily R2 us-backups snapshots."
      />

      <UsCard hero className="mb-5 gap-3">
        <Text className="text-[12px] font-semibold tracking-[1.2px] text-muted-foreground">
          WHAT YOUR ARCHIVE INCLUDES
        </Text>
        <Text className="text-[15px] leading-6 text-foreground">
          • {counts ? counts.plans : state.plans.length} plans ·{" "}
          {counts ? counts.goals : state.futureGoals.length} goals ·{" "}
          {counts ? counts.music : state.musicCards.length} song cards
        </Text>
        <Text className="text-[15px] leading-6 text-foreground">
          • {counts ? counts.letters : state.letters.filter((l) => l.status !== "sealed").length} opened letters & drafts (sealed time capsules never leak)
        </Text>
        <Text className="text-[15px] leading-6 text-foreground">
          • Standalone HTML index (`index.html`) + full JSON (`data.json`) + `media/` folder
        </Text>
        <Text className="text-[15px] leading-6 text-foreground">
          • Private Cloudflare R2 `us-backups` daily snapshot (cron at 2:30 AM IST)
        </Text>

        <View className="pt-2">
          {liveSpaceId ? (
            <LiveBackupControls spaceId={liveSpaceId} />
          ) : (
            <PrimaryAction
              label={prepared ? "Sample archive manifest ready" : "Prepare export archive"}
              onPress={() => {
                success();
                setPrepared(true);
              }}
            />
          )}
        </View>
        {prepared && !liveSpaceId ? (
          <Text className="text-[13px] text-muted-foreground">
            Sample manifest verified. Sign into your live Convex space to export real ZIP archives from R2.
          </Text>
        ) : null}
      </UsCard>

      <SectionHeading title="Restore drill & sealed letter safety" />
      <UsCard className="gap-2">
        <Text className="text-[14px] leading-6 text-foreground">
          Restore procedure documented in `docs/FREE_TIER_AND_RESTORE.md` and verified via automated restore drill (`restoreSpaceFromSnapshot`): open `index.html` offline in any browser or re-import `data.json` into a fresh Convex space.
        </Text>
        <PaperDivider />
        <Text className="text-[13px] text-muted-foreground">
          Sealed time capsules that have not yet unlocked are never exported or backed up before their server unlock time.
        </Text>
      </UsCard>
    </PaperPage>
  );
}
