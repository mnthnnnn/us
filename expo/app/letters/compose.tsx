import { useMutation } from "convex/react";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { DateSelectField } from "@/components/ui/DateSelectField";
import { DuskPhotoFrame } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import { type LetterKind } from "@/features/sample-data";
import {
  AppBack,
  PageTitle,
  PaperPage,
  PrimaryAction,
  QuietAction,
  SoftInput,
  UsCard,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { success, tick } from "@/lib/haptics";
import { compressPhotoForUpload, type PreparedPhoto } from "@/lib/media/compressPhoto";
import { pickRawPhotoAsset } from "@/lib/media/pickMedia";
import { useR2UploadClient } from "@/lib/media/useR2UploadClient";
import { tabularNums } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";

const KINDS: { key: LetterKind; label: string; hint: string }[] = [
  { key: "letter", label: "Letter", hint: "Opens gently right away" },
  { key: "secret_drop", label: "Secret drop", hint: "Unlocks on a chosen date or moment" },
  { key: "time_capsule", label: "Time capsule", hint: "Sealed on the server until unlock date" },
];

const UNLOCK_PRESETS: { label: string; hoursFromNow: number }[] = [
  { label: "Tomorrow evening", hoursFromNow: 24 },
  { label: "In 7 days", hoursFromNow: 24 * 7 },
  { label: "In 30 days", hoursFromNow: 24 * 30 },
  { label: "In 1 year", hoursFromNow: 24 * 365 },
];

export default function ComposeLetterScreen() {
  const router = useRouter();
  const live = useLiveUs();
  const { addLetter } = useDemo();
  const createLetter = useMutation(api.letters.createLetter);
  const uploader = useR2UploadClient(live.spaceId);

  const [kind, setKind] = useState<LetterKind>("time_capsule");
  const [title, setTitle] = useState("");
  const [unlockPresetIdx, setUnlockPresetIdx] = useState(1);
  const [customDateIso, setCustomDateIso] = useState("");
  const [body, setBody] = useState("");
  const [photoPreviewUri, setPhotoPreviewUri] = useState<string | null>(null);
  const [preparedPhoto, setPreparedPhoto] = useState<PreparedPhoto | null>(null);
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handlePickPhoto = async () => {
    tick();
    setErrorMsg(null);
    try {
      const raw = await pickRawPhotoAsset(false);
      if (!raw) return;
      setPhotoPreviewUri(raw.uri);
      setPreparingPhoto(true);
      const keepOrig = Boolean(live.spaceData?.preferences?.keepOriginalQuality);
      const prepared = await compressPhotoForUpload({
        uri: raw.uri,
        width: raw.width,
        height: raw.height,
        keepOriginalQuality: keepOrig,
      });
      setPreparedPhoto(prepared);
      setPhotoPreviewUri(prepared.uri);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Could not prepare photo.");
    } finally {
      setPreparingPhoto(false);
    }
  };

  const tz = live.spaceData?.preferences?.timezone ?? "Asia/Kolkata";

  const computeUnlockMs = (): number => {
    if (kind === "letter") return Date.now() - 1000;
    if (customDateIso.trim()) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(customDateIso.trim());
      if (m) {
        const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 8, 0, 0);
        if (!Number.isNaN(dt.getTime())) return dt.getTime();
      }
      const parsed = Date.parse(customDateIso.trim());
      if (!Number.isNaN(parsed)) return parsed;
    }
    const preset = UNLOCK_PRESETS[unlockPresetIdx] ?? UNLOCK_PRESETS[1]!;
    return Date.now() + preset.hoursFromNow * 60 * 60 * 1000;
  };

  const submit = async (asDraft: boolean) => {
    if (!title.trim() || (!asDraft && !body.trim())) return;
    setErrorMsg(null);
    if (live.isLive && live.spaceId) {
      setBusy(true);
      try {
        let mediaR2Keys: string[] | undefined;
        if (preparedPhoto) {
          setUploadPct(5);
          const up = await uploader.uploadPhoto(preparedPhoto, title.trim(), (p) =>
            setUploadPct(Math.max(5, Math.round(p * 100))),
          );
          mediaR2Keys = [up.r2Key];
          setUploadPct(100);
        }
        await createLetter({
          spaceId: live.spaceId,
          kind,
          title: title.trim(),
          body: body.trim(),
          unlockAt: computeUnlockMs(),
          timezone: tz,
          mediaR2Keys,
          asDraft,
        });
        success();
        router.back();
      } catch (e) {
        setErrorMsg(e instanceof Error ? e.message : "Could not save letter. Tap to retry.");
      } finally {
        setBusy(false);
      }
      return;
    }

    const preset = UNLOCK_PRESETS[unlockPresetIdx] ?? UNLOCK_PRESETS[1]!;
    addLetter({
      title,
      kind,
      body,
      unlockLabel: kind === "letter" ? "Ready for you now" : preset.label,
      timezoneLabel: tz,
      sealImmediately: kind !== "letter" && !asDraft,
      asDraft,
    });
    success();
    router.back();
  };

  return (
    <PaperPage>
      <AppBack />
      <PageTitle
        eyebrow="Letters & capsules"
        title="Write on paper"
        detail="One scheduling engine for letters, secret drops, and time capsules. Sealed items stay strictly locked until unlock."
      />

      <UsCard className="gap-4">
        <View className="gap-2">
          {KINDS.map((k) => {
            const active = kind === k.key;
            return (
              <Pressable
                key={k.key}
                onPress={() => {
                  tick();
                  setKind(k.key);
                }}
                className={`rounded-control px-4 py-3 ${active ? "bg-secondary" : "bg-muted/70"}`}
              >
                <Text className="text-[15px] font-semibold text-foreground">{k.label}</Text>
                <Text className="text-[13px] text-muted-foreground">{k.hint}</Text>
              </Pressable>
            );
          })}
        </View>

        <SoftInput
          value={title}
          onChangeText={setTitle}
          placeholder="Title (hidden on server while sealed)"
        />

        {kind !== "letter" ? (
          <View className="gap-2">
            <Text className="text-[13px] text-muted-foreground">
              Unlock timing ({tz})
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {UNLOCK_PRESETS.map((p, idx) => {
                const active = unlockPresetIdx === idx && !customDateIso.trim();
                return (
                  <Pressable
                    key={p.label}
                    onPress={() => {
                      tick();
                      setUnlockPresetIdx(idx);
                      setCustomDateIso("");
                    }}
                    className={`rounded-full px-3.5 py-2 ${active ? "bg-primary" : "bg-muted"}`}
                  >
                    <Text
                      className={`text-[12px] font-medium ${
                        active ? "text-primary-foreground" : "text-foreground"
                      }`}
                    >
                      {p.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <DateSelectField
              label="OR PICK AN EXACT UNLOCK DATE (OPENS 8:00 AM)"
              value={customDateIso}
              onChange={setCustomDateIso}
              placeholder="Choose unlock date"
              presets={[
                { label: "12 Aug · Anniversary", iso: "2026-08-12" },
                { label: "12 Jun · Saee’s B’day", iso: "2027-06-12" },
                { label: "22 Oct · Manthan’s B’day", iso: "2027-10-22" },
              ]}
            />
          </View>
        ) : null}

        <SoftInput
          multiline
          value={body}
          onChangeText={setBody}
          placeholder="Write slowly. Only the two of you will ever read this..."
          style={{ minHeight: 160, textAlignVertical: "top" }}
        />

        <View className="gap-2">
          <QuietAction
            label={
              preparingPhoto
                ? "Compressing selected photo..."
                : photoPreviewUri
                  ? "Change enclosed photo"
                  : "Enclose a keepsake photo"
            }
            icon="photo"
            onPress={() => void handlePickPhoto()}
          />
          {photoPreviewUri ? (
            <View className="gap-1.5">
              <DuskPhotoFrame source={{ uri: photoPreviewUri }} style={{ height: 150, borderRadius: 16 }} />
              {preparedPhoto ? (
                <Text className="text-[12px] text-muted-foreground" style={tabularNums}>
                  Sealed inside envelope until unlock · {Math.round(preparedPhoto.bytes / 1024)} KB
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>

        {uploadPct !== null && busy ? (
          <Text className="text-[12.5px] font-semibold text-rose" style={tabularNums}>
            Uploading enclosed photo... {uploadPct}%
          </Text>
        ) : null}

        {errorMsg ? <Text className="text-[13px] text-destructive">{errorMsg}</Text> : null}

        <PrimaryAction
          label={
            busy
              ? "Saving..."
              : kind === "letter"
                ? "Send quietly"
                : "Seal capsule on server"
          }
          disabled={busy || preparingPhoto || !title.trim() || !body.trim()}
          onPress={() => void submit(false)}
        />
        <View className="items-center">
          <QuietAction
            label="Save as private draft"
            icon="doc.text"
            onPress={() => void submit(true)}
          />
        </View>
      </UsCard>
    </PaperPage>
  );
}
