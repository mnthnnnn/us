import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { createElement, useEffect, useMemo, useRef, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DateSelectField } from "@/components/ui/DateSelectField";
import { DuskPhotoFrame, GlassPill, GlassSheet, SkeletonShimmer } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { computeDaysCounter } from "@/convex/lib/daysCounter";
import {
  AppBack,
  EmptyInvitation,
  PageTitle,
  PaperPage,
  PrimaryAction,
  QuietAction,
  SoftInput,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { heartBurstHaptic, softErrorHaptic, success, tick } from "@/lib/haptics";
import { compressPhotoForUpload } from "@/lib/media/compressPhoto";
import { pickAndCompressClip, pickRawPhotoAsset } from "@/lib/media/pickMedia";
import { useR2UploadClient } from "@/lib/media/useR2UploadClient";
import {
  startVoiceRecording,
  type ActiveVoiceRecorder,
  type RecordedVoiceNote,
} from "@/lib/media/voiceNote";
import { playSoundCue } from "@/lib/sound";
import { symbolProps } from "@/lib/symbols";
import { gradients, tabularNums, useAppColorScheme, useThemeColors } from "@/lib/theme";
import { useLiveMedia, useLiveUs } from "@/lib/useLiveUs";
import { useR2Urls } from "@/lib/useR2Urls";

const DIARY_CHIPS = [
  { key: "all", label: "All" },
  { key: "photos", label: "Photos" },
  { key: "letters", label: "Letters" },
  { key: "moments", label: "Moments" },
] as const;

type DiaryFilterKey = (typeof DIARY_CHIPS)[number]["key"];
type ComposeMode = "photo" | "clip" | "voice" | "note";

const STICKER_CHOICES = [
  { key: "", label: "None" },
  { key: "✨", label: "✨ Magic" },
  { key: "🎟️", label: "🎟️ Ticket" },
  { key: "☕", label: "☕ Date" },
  { key: "💐", label: "💐 Flowers" },
  { key: "✈️", label: "✈️ Trip" },
] as const;

const MOOD_CHOICES = [
  "Automatic",
  "Sunny petals",
  "Warm lamp glow",
  "Soft evening rain",
  "Starry sky",
] as const;

interface DiaryDisplayItem {
  id: string;
  rawId?: string;
  sourceTable?: "diaryEntries" | "memories" | "clips";
  sourceKind: string;
  title: string;
  caption: string;
  dateIso: string;
  monthKey: string;
  placeLabel?: string;
  moodWeather?: string;
  sticker?: string;
  voiceR2Key?: string;
  voiceDurationSec?: number;
  r2Key?: string;
  thumbR2Key?: string;
  videoR2Key?: string;
  imgUrl: string | null;
  videoUrl?: string | null;
  previewKey?: "memory" | "saee" | "manthan";
  authorName: string;
  canEdit: boolean;
  canDelete: boolean;
  lovedByMe: boolean;
  loveCount: number;
}

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split("-").map((n) => Number.parseInt(n, 10));
  if (!y || !m || m < 1 || m > 12) return ym;
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

function formatDayHeading(dateIso: string, todayIso: string): string {
  if (dateIso === todayIso) return "Today's page";
  const [y, m, d] = dateIso.split("-").map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) return dateIso;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function todayIsoInTz(tz: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === "year")?.value ?? "2026";
    const m = parts.find((p) => p.type === "month")?.value ?? "01";
    const d = parts.find((p) => p.type === "day")?.value ?? "01";
    return `${y}-${m}-${d}`;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function dayOffsetCount(dateIso: string, startIso: string): number {
  const [y1, m1, d1] = startIso.split("-").map((n) => Number.parseInt(n, 10));
  const [y2, m2, d2] = dateIso.split("-").map((n) => Number.parseInt(n, 10));
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return 1;
  const ms1 = Date.UTC(y1, m1 - 1, d1);
  const ms2 = Date.UTC(y2, m2 - 1, d2);
  return Math.max(1, Math.floor((ms2 - ms1) / 86_400_000) + 1);
}

export default function OurDiaryScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const live = useLiveUs();
  const liveMedia = useLiveMedia();
  const isLive = live.isLive;
  const { state, addMemory } = useDemo();
  const uploader = useR2UploadClient(live.spaceId);

  const tz = isLive ? live.spaceData?.preferences?.timezone || "Asia/Kolkata" : "Asia/Kolkata";
  const todayIso = useMemo(() => todayIsoInTz(tz), [tz]);
  const startDateIso = isLive
    ? live.spaceData?.space?.daysStartDate ?? "2026-06-29"
    : state.sharedSettings.daysStartDate;
  const daysInfo = computeDaysCounter(startDateIso, tz);

  // Filters & collapsible search
  const [filterKind, setFilterKind] = useState<DiaryFilterKey>("all");
  const [selectedMonth, setSelectedMonth] = useState<string>("all");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState("");

  // Compose modal state
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeMode, setComposeMode] = useState<ComposeMode>("photo");
  const [entryDateIso, setEntryDateIso] = useState(todayIso);
  const [entryTitle, setEntryTitle] = useState("");
  const [entryCaption, setEntryCaption] = useState("");
  const [entryPlace, setEntryPlace] = useState("");
  const [entrySticker, setEntrySticker] = useState<string>("");
  const [entryMood, setEntryMood] = useState<string>("Automatic");
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [rawPhotoPreviewUri, setRawPhotoPreviewUri] = useState<string | null>(null);
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const [preparedPhotoObj, setPreparedPhotoObj] = useState<Awaited<
    ReturnType<typeof compressPhotoForUpload>
  > | null>(null);
  const [preparedClipObj, setPreparedClipObj] = useState<Awaited<
    ReturnType<typeof pickAndCompressClip>
  > | null>(null);
  const [recordedVoice, setRecordedVoice] = useState<RecordedVoiceNote | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const recorderRef = useRef<ActiveVoiceRecorder | null>(null);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [composeErr, setComposeErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Edit / Delete / Share / Lightbox / Audio states
  const [editingItem, setEditingItem] = useState<DiaryDisplayItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editCaption, setEditCaption] = useState("");
  const [editDateIso, setEditDateIso] = useState(todayIso);
  const [editBusy, setEditBusy] = useState(false);
  const [editErr, setEditErr] = useState<string | null>(null);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<DiaryDisplayItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [playingVideoItem, setPlayingVideoItem] = useState<DiaryDisplayItem | null>(null);
  const [preparingClip, setPreparingClip] = useState(false);
  const [sharedToastId, setSharedToastId] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);

  // Demo-mode fallback state (used only when NOT signed into a live space)
  const [demoAdded, setDemoAdded] = useState<DiaryDisplayItem[]>([]);
  const [demoDeletedIds, setDemoDeletedIds] = useState<Record<string, boolean>>({});
  const [demoEdits, setDemoEdits] = useState<
    Record<string, { title: string; caption: string; dateIso: string }>
  >({});
  const [demoHearts, setDemoHearts] = useState<Record<string, boolean>>({});

  // Voice playback state
  const [playingId, setPlayingId] = useState<string | null>(null);
  const playerRef = useRef<AudioPlayer | null>(null);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      playerRef.current?.remove();
    };
  }, []);

  const usingWarmDiary = filterKind === "all" && selectedMonth === "all";
  const filteredDiaryEntries = useQuery(
    api.diary.listUnifiedDiary,
    isLive && live.spaceId && !usingWarmDiary
      ? {
          spaceId: live.spaceId,
          filterKind,
          monthPrefix: selectedMonth === "all" ? undefined : selectedMonth,
        }
      : "skip",
  );
  const liveEntries = usingWarmDiary ? liveMedia.diaryEntries : filteredDiaryEntries;
  const addDiaryLive = useMutation(api.diary.addDiaryEntry);
  const addClipLive = useMutation(api.memories.addClip);
  const updateDiaryLive = useMutation(api.diary.updateDiaryEntry);
  const deleteDiaryLive = useMutation(api.diary.deleteDiaryEntry);
  const toggleHeartLive = useMutation(api.diary.toggleDiaryHeart);
  const sendChatLive = useMutation(api.chat.sendMessage);

  const r2Urls = useR2Urls(
    live.spaceId,
    useMemo(
      () => (liveEntries ?? []).flatMap((e) => [e.thumbR2Key, e.r2Key, e.videoR2Key, e.voiceR2Key]),
      [liveEntries],
    ),
  );

  const entries: DiaryDisplayItem[] = useMemo(() => {
    if (isLive) {
      return (liveEntries ?? [])
        .filter((e) => e.sourceKind !== "clip")
        .map((e) => ({
        id: e.id,
        rawId: e.rawId,
        sourceTable: e.sourceTable,
        sourceKind: e.sourceKind,
        title: e.title,
        caption: e.caption,
        dateIso: e.dateIso,
        monthKey: e.monthKey,
        placeLabel: e.placeLabel,
        moodWeather: e.moodWeather,
        sticker: e.sticker,
        voiceR2Key: e.voiceR2Key,
        voiceDurationSec: e.voiceDurationSec,
        r2Key: e.r2Key,
        thumbR2Key: e.thumbR2Key,
        videoR2Key: e.videoR2Key,
        imgUrl: (e.thumbR2Key && r2Urls[e.thumbR2Key]) || (e.r2Key && r2Urls[e.r2Key]) || null,
        videoUrl: e.videoR2Key ? (r2Urls[e.videoR2Key] ?? null) : null,
        previewKey: undefined,
        authorName: e.authorId === live.userId ? live.selfName : live.partnerName,
        canEdit: Boolean(e.canEdit),
        canDelete: Boolean(e.canDelete),
        lovedByMe: Boolean(e.lovedByMe),
        loveCount: e.loveCount ?? 0,
      }));
    }

    const baseDemo: DiaryDisplayItem[] = [
      ...demoAdded,
      ...state.memories.map((m) => ({
        id: m.id,
        sourceKind: m.isClip ? "clip" : "memory",
        title: m.title,
        caption: m.caption,
        dateIso: todayIso,
        monthKey: todayIso.slice(0, 7),
        placeLabel: m.placeLabel,
        moodWeather: undefined as string | undefined,
        imgUrl: m.localPhotoUri ?? m.localPosterUri ?? null,
        previewKey: m.imageKey,
        authorName: m.addedBy,
        canEdit: true,
        canDelete: m.addedBy === (state.viewer === "saee" ? "Saee" : "Manthan"),
        lovedByMe: false,
        loveCount: 0,
      })),
      ...state.letters
        .filter((l) => l.status === "opened")
        .map((l) => ({
          id: l.id,
          sourceKind: "letter",
          title: l.title,
          caption: l.body,
          dateIso: "2026-12-24",
          monthKey: "2026-12",
          imgUrl: null,
          authorName: l.from,
          canEdit: false,
          canDelete: false,
          lovedByMe: false,
          loveCount: 0,
        })),
      ...(state.homePins ?? [])
        .filter((hp) => hp.showFromAt <= Date.now())
        .map((hp) => {
          const dIso = new Date(hp.showFromAt || hp.createdAt).toISOString().slice(0, 10);
          return {
            id: hp.id,
            sourceKind: "pin",
            title:
              hp.occasion === "birthday"
                ? "Birthday note"
                : hp.occasion === "anniversary"
                  ? "Anniversary note"
                  : "Pinned Home note",
            caption: hp.body,
            dateIso: dIso,
            monthKey: dIso.slice(0, 7),
            imgUrl: hp.localPhotoUri ?? null,
            authorName: hp.authorName,
            canEdit: false,
            canDelete: false,
            lovedByMe: false,
            loveCount: 0,
          };
        }),
    ];

    return baseDemo
      .filter((item) => !demoDeletedIds[item.id])
      .map((item) => {
        const edited = demoEdits[item.id];
        const loved =
          demoHearts[item.id] !== undefined ? demoHearts[item.id] : item.lovedByMe;
        const nextDate = edited?.dateIso ?? item.dateIso;
        return {
          ...item,
          title: edited?.title ?? item.title,
          caption: edited?.caption ?? item.caption,
          dateIso: nextDate,
          monthKey: nextDate.slice(0, 7),
          lovedByMe: loved,
          loveCount: loved ? 1 : 0,
        };
      })
      .filter((item) => {
        if (selectedMonth !== "all" && item.monthKey !== selectedMonth) return false;
        if (filterKind === "photos") {
          return ["memory", "clip", "doodle", "photo"].includes(item.sourceKind);
        }
        if (filterKind === "letters") {
          return ["letter", "pin"].includes(item.sourceKind);
        }
        if (filterKind === "moments") {
          return !["letter"].includes(item.sourceKind);
        }
        return true;
      });
  }, [
    demoAdded,
    demoDeletedIds,
    demoEdits,
    demoHearts,
    filterKind,
    isLive,
    live.partnerName,
    live.selfName,
    live.userId,
    liveEntries,
    r2Urls,
    selectedMonth,
    state.homePins,
    state.letters,
    state.memories,
    state.viewer,
    todayIso,
  ]);

  const monthOptions = useMemo(() => {
    const startYm = startDateIso.slice(0, 7) || "2026-06";
    const curYm = todayIso.slice(0, 7);
    const set = new Set<string>([curYm]);
    // Walk months between startYm and curYm cleanly
    const [sy, sm] = startYm.split("-").map((n) => Number.parseInt(n, 10));
    const [cy, cm] = curYm.split("-").map((n) => Number.parseInt(n, 10));
    if (sy && sm && cy && cm) {
      let y = sy;
      let m = sm;
      let guard = 0;
      while ((y < cy || (y === cy && m <= cm)) && guard < 48) {
        set.add(`${y}-${String(m).padStart(2, "0")}`);
        m += 1;
        if (m > 12) {
          m = 1;
          y += 1;
        }
        guard += 1;
      }
    }
    for (const e of entries) set.add(e.monthKey);
    return ["all", ...[...set].sort().reverse()];
  }, [entries, startDateIso, todayIso]);

  const searchedEntries = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.caption.toLowerCase().includes(q) ||
        (e.placeLabel ?? "").toLowerCase().includes(q) ||
        e.dateIso.includes(q),
    );
  }, [entries, searchText]);

  const photoItems = useMemo(
    () => searchedEntries.filter((e) => Boolean(e.imgUrl || e.previewKey)),
    [searchedEntries],
  );

  const dayPages = useMemo(() => {
    const grouped = new Map<string, DiaryDisplayItem[]>();
    for (const item of searchedEntries) {
      const arr = grouped.get(item.dateIso) ?? [];
      arr.push(item);
      grouped.set(item.dateIso, arr);
    }
    // Guarantee today's page sits on top when viewing "All" without a search filter
    const showTodayShell =
      !searchText.trim() &&
      filterKind === "all" &&
      (selectedMonth === "all" || selectedMonth === todayIso.slice(0, 7));
    if (showTodayShell && !grouped.has(todayIso)) {
      grouped.set(todayIso, []);
    }
    return [...grouped.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [filterKind, searchText, searchedEntries, selectedMonth, todayIso]);

  const resetCompose = (mode: ComposeMode = "photo") => {
    setComposeMode(mode);
    setEntryDateIso(
      selectedMonth !== "all" && selectedMonth !== todayIso.slice(0, 7)
        ? `${selectedMonth}-15`
        : todayIso,
    );
    setEntryTitle("");
    setEntryCaption("");
    setEntryPlace("");
    setEntrySticker("");
    setEntryMood("Automatic");
    setPreparedPhotoObj(null);
    setPreparedClipObj(null);
    setRecordedVoice(null);
    setUploadProgress(null);
    setComposeErr(null);
  };

  const openCompose = (mode: ComposeMode = "photo") => {
    tick();
    resetCompose(mode);
    setComposeOpen(true);
  };

  const toggleVoicePlayback = (item: DiaryDisplayItem) => {
    const uri = item.voiceR2Key ? r2Urls[item.voiceR2Key] : null;
    if (!uri) {
      setActionErr("Voice note is still preparing its private link.");
      return;
    }
    if (playingId === item.id) {
      playerRef.current?.pause();
      setPlayingId(null);
      return;
    }
    try {
      playerRef.current?.remove();
      const player = createAudioPlayer({ uri });
      playerRef.current = player;
      player.play();
      setPlayingId(item.id);
    } catch {
      setPlayingId(null);
      setActionErr("Could not play voice note on this device.");
    }
  };

  const handlePickPhoto = async () => {
    setComposeErr(null);
    try {
      const raw = await pickRawPhotoAsset(false);
      if (!raw) {
        return;
      }
      setRawPhotoPreviewUri(raw.uri);
      setPreparedClipObj(null);
      setPreparingPhoto(true);
      const keepOrig = isLive ? live.spaceData?.preferences?.keepOriginalQuality ?? false : false;
      const picked = await compressPhotoForUpload({
        uri: raw.uri,
        width: raw.width,
        height: raw.height,
        keepOriginalQuality: keepOrig,
      });
      setPreparedPhotoObj(picked);
      setRawPhotoPreviewUri(picked.uri);
      success();
    } catch (e) {
      softErrorHaptic();
      setComposeErr(e instanceof Error ? e.message : "Could not load that photo. Please try again.");
    } finally {
      setPreparingPhoto(false);
    }
  };

  const handlePickClip = async () => {
    setComposeErr(null);
    setPreparingClip(true);
    try {
      const picked = await pickAndCompressClip();
      if (!picked) {
        setComposeErr("No video selected — tap Choose a video whenever you're ready.");
        return;
      }
      setPreparedClipObj(picked);
      setPreparedPhotoObj(null);
      if (!entryTitle.trim()) {
        setEntryTitle(`Our clip · ${new Date().toLocaleDateString([], { month: "short", day: "numeric" })}`);
      }
      success();
    } catch (e) {
      softErrorHaptic();
      setComposeErr(e instanceof Error ? e.message : "Could not load that video. Please try again.");
    } finally {
      setPreparingClip(false);
    }
  };

  const handleToggleRecord = async () => {
    setComposeErr(null);
    if (isRecording && recorderRef.current) {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      setIsRecording(false);
      try {
        const done = await recorderRef.current.stop();
        recorderRef.current = null;
        setRecordedVoice(done);
        success();
      } catch (e) {
        softErrorHaptic();
        setComposeErr(e instanceof Error ? e.message : "Could not finish voice recording.");
      }
      return;
    }
    try {
      const rec = await startVoiceRecording();
      recorderRef.current = rec;
      setRecordSeconds(0);
      setIsRecording(true);
      recordTimerRef.current = setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch (e) {
      softErrorHaptic();
      setComposeErr(
        e instanceof Error ? e.message : "Microphone permission is needed to record a voice note.",
      );
    }
  };

  const handleSaveEntry = async () => {
    if (composeMode === "photo" && !preparedPhotoObj && !entryTitle.trim()) {
      setComposeErr("Choose a photo or write a short title first.");
      softErrorHaptic();
      return;
    }
    if (composeMode === "clip" && !preparedClipObj) {
      setComposeErr("Choose a video first.");
      softErrorHaptic();
      return;
    }
    if (composeMode === "voice" && !recordedVoice) {
      setComposeErr("Record a short voice note first.");
      softErrorHaptic();
      return;
    }
    if (composeMode === "note" && !entryTitle.trim() && !entryCaption.trim()) {
      setComposeErr("Write a little thought or title before saving.");
      softErrorHaptic();
      return;
    }

    const title =
      entryTitle.trim() ||
      (composeMode === "photo"
        ? "A moment kept"
        : composeMode === "clip"
          ? "Short clip"
          : composeMode === "voice"
            ? "Voice note"
            : "Diary note");
    const caption = entryCaption.trim() || title;

    setBusy(true);
    setComposeErr(null);
    setUploadProgress(0);
    try {
      if (isLive && live.spaceId) {
        let r2Key: string | undefined;
        let thumbR2Key: string | undefined;
        let voiceR2Key: string | undefined;
        let voiceDurationSec: number | undefined;

        if (composeMode === "photo" && preparedPhotoObj) {
          const res = await uploader.uploadPhoto(preparedPhotoObj, title, (p) =>
            setUploadProgress(Math.round(p * 100)),
          );
          r2Key = res.r2Key;
          thumbR2Key = res.thumbR2Key;
        } else if (composeMode === "clip" && preparedClipObj) {
          const res = await uploader.uploadClip(preparedClipObj, title, (p) =>
            setUploadProgress(Math.round(p * 100)),
          );
          r2Key = res.r2Key;
          thumbR2Key = res.posterR2Key;
          await addClipLive({
            spaceId: live.spaceId,
            r2Key: res.r2Key,
            posterR2Key: res.posterR2Key,
            mimeType: preparedClipObj.mimeType,
            bytes: res.bytes,
            durationSec: preparedClipObj.durationSec,
            width: preparedClipObj.width,
            height: preparedClipObj.height,
            caption,
          });
        } else if (composeMode === "voice" && recordedVoice) {
          const vRes = await uploader.uploadVoice(recordedVoice);
          voiceR2Key = vRes.r2Key;
          voiceDurationSec = recordedVoice.durationSec;
          setUploadProgress(100);
        }

        await addDiaryLive({
          spaceId: live.spaceId,
          kind: composeMode === "clip" ? "clip" : composeMode,
          title,
          caption,
          r2Key,
          thumbR2Key,
          voiceR2Key,
          voiceDurationSec,
          sticker: entrySticker || undefined,
          placeLabel: entryPlace.trim() || undefined,
          moodWeather: entryMood === "Automatic" ? undefined : entryMood,
          dateIso: entryDateIso || todayIso,
        });
      } else {
        const localUri = preparedPhotoObj?.uri ?? preparedClipObj?.posterUri ?? undefined;
        const created: DiaryDisplayItem = {
          id: `diary-${Date.now()}`,
          sourceKind: composeMode,
          title,
          caption,
          dateIso: entryDateIso || todayIso,
          monthKey: (entryDateIso || todayIso).slice(0, 7),
          placeLabel: entryPlace.trim() || undefined,
          moodWeather: entryMood === "Automatic" ? undefined : entryMood,
          sticker: entrySticker || undefined,
          imgUrl: localUri ?? null,
          previewKey: localUri ? undefined : "memory",
          authorName: state.viewer === "saee" ? "Saee" : "Manthan",
          canEdit: true,
          canDelete: true,
          lovedByMe: false,
          loveCount: 0,
        };
        setDemoAdded((prev) => [created, ...prev]);
        addMemory({
          title,
          caption,
          collection: "Everyday",
          placeLabel: entryPlace.trim() || undefined,
          localPhotoUri: localUri,
        });
      }

      playSoundCue("pageTurn");
      success();
      setComposeOpen(false);
    } catch (e) {
      softErrorHaptic();
      setComposeErr(
        e instanceof Error
          ? e.message
          : "Upload didn't finish. Nothing was lost — tap Save to try again.",
      );
    } finally {
      setBusy(false);
      setUploadProgress(null);
    }
  };

  const handleHeart = async (item: DiaryDisplayItem) => {
    heartBurstHaptic();
    playSoundCue("petal");
    setActionErr(null);
    if (isLive && live.spaceId && item.sourceTable && item.rawId) {
      try {
        await toggleHeartLive({
          spaceId: live.spaceId,
          entryId: item.rawId,
          sourceTable: item.sourceTable,
        });
      } catch (e) {
        setActionErr(e instanceof Error ? e.message : "Could not save heart right now.");
      }
    } else {
      setDemoHearts((prev) => ({ ...prev, [item.id]: !item.lovedByMe }));
    }
  };

  const handleShareToChat = async (item: DiaryDisplayItem) => {
    tick();
    setActionErr(null);
    try {
      if (isLive && live.spaceId) {
        await sendChatLive({
          spaceId: live.spaceId,
          clientId: `diary-share-${item.id}-${Date.now()}`,
          type: item.r2Key ? "photo" : "rich_card",
          body: item.caption || item.title,
          r2Key: item.r2Key,
          thumbR2Key: item.thumbR2Key,
          cardRef: item.r2Key
            ? undefined
            : {
                kind: "Diary moment",
                title: item.title,
                subtitle: item.dateIso,
                route: "/us/diary",
              },
        });
      }
      success();
      setSharedToastId(item.id);
      setTimeout(() => setSharedToastId((cur) => (cur === item.id ? null : cur)), 2200);
    } catch (e) {
      softErrorHaptic();
      setActionErr(e instanceof Error ? e.message : "Could not send to Chat right now.");
    }
  };

  const handleSaveEdit = async () => {
    if (!editingItem) return;
    if (!editTitle.trim() && !editCaption.trim()) {
      setEditErr("Keep at least a title or caption.");
      return;
    }
    setEditBusy(true);
    setEditErr(null);
    try {
      if (isLive && live.spaceId && editingItem.sourceTable && editingItem.rawId) {
        await updateDiaryLive({
          spaceId: live.spaceId,
          entryId: editingItem.rawId,
          sourceTable: editingItem.sourceTable,
          title: editTitle.trim(),
          caption: editCaption.trim(),
          dateIso: editDateIso,
        });
      } else {
        setDemoEdits((prev) => ({
          ...prev,
          [editingItem.id]: {
            title: editTitle.trim(),
            caption: editCaption.trim(),
            dateIso: editDateIso,
          },
        }));
      }
      success();
      setEditingItem(null);
    } catch (e) {
      softErrorHaptic();
      setEditErr(e instanceof Error ? e.message : "Could not update entry.");
    } finally {
      setEditBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteItem) return;
    setDeleteBusy(true);
    try {
      if (isLive && live.spaceId && confirmDeleteItem.rawId) {
        await deleteDiaryLive({
          spaceId: live.spaceId,
          entryId: confirmDeleteItem.rawId as Id<"diaryEntries">,
        });
      } else {
        setDemoDeletedIds((prev) => ({ ...prev, [confirmDeleteItem.id]: true }));
      }
      tick();
      setConfirmDeleteItem(null);
    } catch (e) {
      softErrorHaptic();
      setActionErr(e instanceof Error ? e.message : "Only the author can remove this moment.");
      setConfirmDeleteItem(null);
    } finally {
      setDeleteBusy(false);
    }
  };

  const activeLightbox =
    lightboxIdx !== null ? photoItems[lightboxIdx] ?? null : null;

  return (
    <PaperPage tone="warm">
      {/* Calm Header (max 2 controls right) */}
      <View className="mb-3 flex-row items-center justify-between">
        <AppBack />
        <View className="flex-row items-center gap-2">
          <GlassPill
            onPress={() => {
              tick();
              setSearchOpen((v) => !v);
            }}
            className="h-11 w-11 px-0"
          >
            <SymbolView
              {...symbolProps(searchOpen ? "xmark" : "magnifyingglass")}
              size={18}
              tintColor={colors.foreground}
            />
          </GlassPill>
          <Pressable
            onPress={() => {
              setRawPhotoPreviewUri(null);
              setPreparedPhotoObj(null);
              setShowMoreDetails(false);
              openCompose("photo");
            }}
            style={({ pressed }) => ({
              opacity: pressed ? 0.9 : 1,
              transform: [{ scale: pressed ? 0.96 : 1 }],
            })}
          >
            <LinearGradient
              colors={gradients.rosePeach}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={{
                height: 44,
                paddingHorizontal: 18,
                borderRadius: 999,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                shadowColor: "#E86A92",
                shadowOffset: { width: 0, height: 6 },
                shadowOpacity: 0.28,
                shadowRadius: 12,
                elevation: 4,
              }}
            >
              <SymbolView {...symbolProps("plus")} size={16} tintColor="#FFF8F0" />
              <Text className="text-[14px] font-semibold text-[#FFF8F0]">Add memory</Text>
            </LinearGradient>
          </Pressable>
        </View>
      </View>

      <PageTitle
        eyebrow={`${daysInfo.headline} · since 29 June 2026`}
        title="Our diary"
        detail="One quiet place for today's photos, voice notes, letters & memories."
      />

      {/* Friendly Quick Add Bar */}
      <GlassSheet className="mb-4 gap-2.5 p-3.5" style={{ borderRadius: 22 }}>
        <Text className="px-1 text-[11px] font-semibold tracking-[1.2px] text-rose">
          ADD TO TODAY&apos;S PAGE IN ONE TAP
        </Text>
        <View className="flex-row gap-2">
          <GlassPill
            accent
            onPress={() => {
              setRawPhotoPreviewUri(null);
              setPreparedPhotoObj(null);
              setShowMoreDetails(false);
              openCompose("photo");
            }}
            className="flex-1 min-h-[42px]"
          >
            <SymbolView {...symbolProps("photo")} size={15} tintColor={colors.rose} />
            <Text className="text-[13px] font-semibold text-foreground">Photo</Text>
          </GlassPill>
          <GlassPill
            onPress={() => {
              setRawPhotoPreviewUri(null);
              setPreparedPhotoObj(null);
              setShowMoreDetails(false);
              openCompose("note");
            }}
            className="flex-1 min-h-[42px]"
          >
            <SymbolView {...symbolProps("pencil")} size={15} tintColor={colors.foreground} />
            <Text className="text-[13px] font-semibold text-foreground">Note</Text>
          </GlassPill>
          <GlassPill
            onPress={() => {
              setRawPhotoPreviewUri(null);
              setPreparedPhotoObj(null);
              setShowMoreDetails(false);
              openCompose("voice");
            }}
            className="flex-1 min-h-[42px]"
          >
            <SymbolView {...symbolProps("mic")} size={15} tintColor={colors.foreground} />
            <Text className="text-[13px] font-semibold text-foreground">Voice</Text>
          </GlassPill>
        </View>
      </GlassSheet>

      <DiaryHeartbeatAndQuestionsStrip />

      {/* Collapsible Search */}
      {searchOpen ? (
        <View className="mb-4">
          <SoftInput
            value={searchText}
            onChangeText={setSearchText}
            placeholder="Search captions, places, or a date..."
            autoFocus
          />
        </View>
      ) : null}

      {/* Month Ribbon */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="mb-3 -mx-1"
        contentContainerStyle={{ gap: 8, paddingHorizontal: 4 }}
      >
        {monthOptions.map((m) => {
          const active = selectedMonth === m;
          return (
            <GlassPill
              key={m}
              active={active}
              accent={active}
              onPress={() => {
                playSoundCue("pageTurn");
                tick();
                setSelectedMonth(m);
              }}
              className="min-h-[38px] px-4 py-1.5"
            >
              <Text
                className={`text-[13px] ${
                  active ? "font-semibold text-foreground" : "text-muted-foreground"
                }`}
              >
                {m === "all" ? "All months" : formatMonthLabel(m)}
              </Text>
            </GlassPill>
          );
        })}
      </ScrollView>

      {/* 4 Clean Filter Chips */}
      <View className="mb-6 flex-row gap-2">
        {DIARY_CHIPS.map((c) => {
          const active = filterKind === c.key;
          return (
            <GlassPill
              key={c.key}
              active={active}
              accent={active}
              onPress={() => {
                tick();
                setFilterKind(c.key);
              }}
              className="flex-1 min-h-[42px] px-2"
            >
              <Text
                className={`text-[13.5px] ${
                  active ? "font-semibold text-foreground" : "text-muted-foreground"
                }`}
              >
                {c.label}
              </Text>
            </GlassPill>
          );
        })}
      </View>

      {actionErr ? (
        <GlassSheet className="mb-4 flex-row items-center justify-between gap-3 px-4 py-3">
          <Text className="flex-1 text-[13px] text-rose">{actionErr}</Text>
          <Pressable onPress={() => setActionErr(null)} hitSlop={8}>
            <Text className="text-[12.5px] font-semibold text-foreground">Dismiss</Text>
          </Pressable>
        </GlassSheet>
      ) : null}

      {/* Daily Cream-Paper Pages */}
      {dayPages.length === 0 ? (
        isLive && liveEntries === undefined ? (
          <View className="gap-4">
            <SkeletonShimmer height={180} borderRadius={26} />
            <SkeletonShimmer height={180} borderRadius={26} />
          </View>
        ) : (
          <EmptyInvitation
            title="No moments match yet"
            message="Clear the search filter or add a fresh photo, voice note, or quiet thought to today's page."
            actionLabel="Add to Diary"
            onAction={() => openCompose("photo")}
          />
        )
      ) : (
        <View className="gap-6">
          {dayPages.map(([dateIso, items]) => {
            const pageMood = items.find((i) => i.moodWeather)?.moodWeather;
            const dayNum = dayOffsetCount(dateIso, startDateIso);
            return (
              <View
                key={dateIso}
                className="rounded-[28px] p-5"
                style={{
                  backgroundColor: dark ? "rgba(46, 21, 56, 0.72)" : "#FFFDF9",
                  borderWidth: 1,
                  borderColor: dark ? "rgba(255,217,226,0.16)" : "rgba(232, 200, 186, 0.75)",
                  shadowColor: "#B46E82",
                  shadowOffset: { width: 0, height: 8 },
                  shadowOpacity: dark ? 0.25 : 0.1,
                  shadowRadius: 20,
                  elevation: 3,
                }}
              >
                {/* Page Header */}
                <View className="mb-4 flex-row items-center justify-between gap-3">
                  <View className="flex-1">
                    <Text className="font-display text-[23px] text-foreground">
                      {formatDayHeading(dateIso, todayIso)}
                    </Text>
                    <Text className="mt-0.5 text-[12.5px] text-muted-foreground" style={tabularNums}>
                      {dateIso === todayIso ? dateIso : `Day ${dayNum} of us`}
                      {pageMood ? ` · ${pageMood}` : ""}
                    </Text>
                  </View>
                  <GlassPill
                    onPress={() => openCompose("photo")}
                    className="min-h-[36px] px-3.5 py-1"
                  >
                    <SymbolView {...symbolProps("plus")} size={13} tintColor={colors.foreground} />
                    <Text className="text-[12.5px] font-semibold text-foreground">Add</Text>
                  </GlassPill>
                </View>

                {items.length === 0 ? (
                  <View
                    className="items-center gap-3 rounded-[20px] p-5"
                    style={{
                      backgroundColor: dark ? "rgba(255,248,240,0.05)" : "#FFF8F0",
                    }}
                  >
                    <Text className="text-center font-display text-[17px] text-foreground">
                      Today's page is waiting
                    </Text>
                    <Text className="text-center text-[13.5px] leading-5 text-muted-foreground">
                      Leave a small photo, a 10-second voice note, or one sentence for the two of you.
                    </Text>
                    <View className="flex-row flex-wrap justify-center gap-2 pt-1">
                      <QuietAction
                        label="Add photo"
                        icon="photo"
                        onPress={() => openCompose("photo")}
                      />
                      <QuietAction
                        label="Voice or note"
                        icon="mic"
                        onPress={() => openCompose("voice")}
                      />
                    </View>
                  </View>
                ) : (
                  <View className="gap-5">
                    {items.map((item, idx) => {
                      const pIndex = photoItems.findIndex((p) => p.id === item.id);
                      const hasPhoto = Boolean(item.imgUrl || item.previewKey || item.r2Key || item.thumbR2Key);
                      return (
                        <View
                          key={item.id}
                          className="gap-3 rounded-[22px] p-3.5"
                          style={{
                            backgroundColor: dark ? "rgba(255,248,240,0.06)" : "#FFF8F0",
                            borderWidth: 1,
                            borderColor: dark
                              ? "rgba(255,217,226,0.14)"
                              : "rgba(232,200,186,0.55)",
                          }}
                        >
                          {hasPhoto ? (
                            <Pressable
                              onPress={() => {
                                tick();
                                if (item.sourceKind === "clip") {
                                  if (item.videoUrl) {
                                    setPlayingVideoItem(item);
                                  } else {
                                    router.push("/memories/clips");
                                  }
                                  return;
                                }
                                if (pIndex >= 0) {
                                  setLightboxIdx(pIndex);
                                }
                              }}
                              accessibilityLabel={
                                item.sourceKind === "clip"
                                  ? `Play clip ${item.title} by ${item.authorName}`
                                  : `Open photo ${item.title}`
                              }
                            >
                              <DuskPhotoFrame
                                source={item.imgUrl ? { uri: item.imgUrl } : null}
                                previewKey={item.previewKey}
                                previewIndex={idx}
                                style={{ height: 196, borderRadius: 16 }}
                              />
                              {item.sourceKind === "clip" ? (
                                <View
                                  style={{
                                    position: "absolute",
                                    bottom: 10,
                                    left: 10,
                                    backgroundColor: "rgba(27,14,34,0.74)",
                                    borderRadius: 999,
                                    paddingHorizontal: 12,
                                    paddingVertical: 5,
                                    flexDirection: "row",
                                    alignItems: "center",
                                    gap: 6,
                                  }}
                                >
                                  <SymbolView {...symbolProps("play.fill")} size={11} tintColor="#FFF8F0" />
                                  <Text className="text-[11.5px] font-semibold text-[#FFF8F0]">
                                    Video · By {item.authorName} · Tap to play
                                  </Text>
                                </View>
                              ) : null}
                            </Pressable>
                          ) : null}

                          {item.voiceR2Key ? (
                            <GlassPill
                              onPress={() => toggleVoicePlayback(item)}
                              accent={playingId === item.id}
                              className="self-start min-h-[40px] px-4"
                            >
                              <SymbolView
                                {...symbolProps(playingId === item.id ? "pause.fill" : "play.fill")}
                                size={14}
                                tintColor={colors.rose}
                              />
                              <Text className="text-[13px] font-semibold text-foreground" style={tabularNums}>
                                {playingId === item.id ? "Playing voice..." : "Play voice note"}
                                {item.voiceDurationSec ? ` · 0:${String(Math.round(item.voiceDurationSec)).padStart(2, "0")}` : ""}
                              </Text>
                            </GlassPill>
                          ) : null}

                          <View className="gap-1 px-1">
                            <View className="flex-row items-center gap-2">
                              {item.sticker ? (
                                <Text className="text-[14px]">{item.sticker}</Text>
                              ) : null}
                              <Text className="flex-1 text-[17px] font-semibold text-foreground">
                                {item.title}
                              </Text>
                            </View>
                            {item.caption && item.caption !== item.title ? (
                              <Text className="text-[14.5px] leading-6 text-muted-foreground">
                                {item.caption}
                              </Text>
                            ) : null}
                            <Text className="mt-0.5 text-[12px] font-medium text-muted-foreground">
                              Uploaded by {item.authorName}
                              {item.placeLabel ? ` · ${item.placeLabel}` : ""}
                            </Text>
                          </View>

                          {/* Calm Entry Actions */}
                          <View className="flex-row items-center justify-between pt-1">
                            <View className="flex-row items-center gap-2">
                              <GlassPill
                                active={item.lovedByMe}
                                accent={item.lovedByMe}
                                onPress={() => handleHeart(item)}
                                className="min-h-[38px] px-3.5"
                              >
                                <Text className="text-[13px]">
                                  {item.lovedByMe ? "❤️" : "♡"}
                                </Text>
                                <Text className="text-[12.5px] font-semibold text-foreground">
                                  {item.lovedByMe ? "Loved" : "Love"}
                                </Text>
                              </GlassPill>

                              <GlassPill
                                onPress={() => handleShareToChat(item)}
                                className="min-h-[38px] px-3.5"
                              >
                                <SymbolView {...symbolProps("paperplane")} size={13} tintColor={colors.foreground} />
                                <Text className="text-[12.5px] font-medium text-foreground">
                                  {sharedToastId === item.id ? "Sent to Chat ✓" : "Chat"}
                                </Text>
                              </GlassPill>
                            </View>

                            {item.canEdit || item.canDelete ? (
                              <GlassPill
                                onPress={() => {
                                  tick();
                                  setOpenMenuId((cur) => (cur === item.id ? null : item.id));
                                }}
                                className="h-[38px] w-[38px] px-0"
                              >
                                <Text className="text-[14px] font-bold text-muted-foreground">
                                  •••
                                </Text>
                              </GlassPill>
                            ) : null}
                          </View>

                          {openMenuId === item.id && (item.canEdit || item.canDelete) ? (
                            <View className="flex-row gap-2 pt-1">
                              {item.canEdit ? (
                                <GlassPill
                                  onPress={() => {
                                    tick();
                                    setOpenMenuId(null);
                                    setEditingItem(item);
                                    setEditTitle(item.title);
                                    setEditCaption(item.caption);
                                    setEditDateIso(item.dateIso);
                                    setEditErr(null);
                                  }}
                                  className="min-h-[38px] flex-1"
                                >
                                  <Text className="text-[12.5px] font-medium text-foreground">
                                    Edit note
                                  </Text>
                                </GlassPill>
                              ) : null}
                              {item.canDelete ? (
                                <GlassPill
                                  onPress={() => {
                                    tick();
                                    setOpenMenuId(null);
                                    setConfirmDeleteItem(item);
                                  }}
                                  className="min-h-[38px] flex-1"
                                >
                                  <Text className="text-[12.5px] font-medium text-rose">
                                    Remove
                                  </Text>
                                </GlassPill>
                              ) : null}
                            </View>
                          ) : null}
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>
            );
          })}
        </View>
      )}

      {/* Quiet Print Link */}
      <View className="mt-6 flex-row justify-center">
        <QuietAction
          label="Open Scrapbook & Print PDF"
          icon="book.closed"
          onPress={() => router.push("/us/scrapbook")}
        />
      </View>

      {/* + ADD TO DIARY MODAL */}
      <Modal
        visible={composeOpen}
        animationType="slide"
        transparent
        onRequestClose={() => {
          if (!busy) setComposeOpen(false);
        }}
      >
        <View
          style={{
            flex: 1,
            justifyContent: "flex-end",
            backgroundColor: "rgba(27, 14, 34, 0.45)",
          }}
        >
          <ScrollView
            style={{
              maxHeight: "90%",
              backgroundColor: dark ? "#22102C" : "#FFF8F0",
              borderTopLeftRadius: 32,
              borderTopRightRadius: 32,
            }}
            contentContainerStyle={{ padding: 20, paddingBottom: Math.max(28, insets.bottom + 20), gap: 14 }}
          >
            <View className="flex-row items-center justify-between">
              <Text className="font-display text-[24px] text-foreground">Add to Diary</Text>
              <GlassPill
                onPress={() => !busy && setComposeOpen(false)}
                className="min-h-[40px] px-4"
              >
                <Text className="text-[13.5px] font-medium text-foreground">Close</Text>
              </GlassPill>
            </View>

            {/* 5 Simple Add Choices: Photo / Video / Voice / Note / Doodle */}
            <View className="flex-row flex-wrap gap-2">
              {(
                [
                  ["photo", "Photo"],
                  ["voice", "Voice"],
                  ["note", "Note"],
                ] as [ComposeMode, string][]
              ).map(([m, label]) => (
                <GlassPill
                  key={m}
                  active={composeMode === m}
                  accent={composeMode === m}
                  onPress={() => {
                    tick();
                    setComposeMode(m);
                    setComposeErr(null);
                  }}
                  className="min-h-[42px] px-4"
                >
                  <Text className="text-[13.5px] font-semibold text-foreground">{label}</Text>
                </GlassPill>
              ))}
              <GlassPill
                onPress={() => {
                  setComposeOpen(false);
                  router.push("/us/doodle");
                }}
                className="min-h-[42px] px-4"
              >
                <Text className="text-[13.5px] font-semibold text-foreground">🎨 Doodle</Text>
              </GlassPill>
            </View>

            <DateSelectField
              label="DATE ON THIS PAGE"
              value={entryDateIso}
              onChange={setEntryDateIso}
              placeholder="Pick date"
            />

            {composeMode === "photo" ? (
              <View className="gap-3">
                <QuietAction
                  label={
                    preparingPhoto
                      ? "Compressing photo..."
                      : rawPhotoPreviewUri || preparedPhotoObj
                        ? "Change photo"
                        : "Choose a photo"
                  }
                  icon="photo"
                  onPress={handlePickPhoto}
                />
                {rawPhotoPreviewUri || preparedPhotoObj ? (
                  <View className="gap-2">
                    <DuskPhotoFrame
                      source={
                        rawPhotoPreviewUri
                          ? { uri: rawPhotoPreviewUri }
                          : preparedPhotoObj
                            ? { uri: preparedPhotoObj.uri }
                            : null
                      }
                      style={{ height: 170, borderRadius: 18 }}
                    />
                    {preparedPhotoObj ? (
                      <Text className="text-[12px] text-muted-foreground" style={tabularNums}>
                        Compressed clearly · {Math.round(preparedPhotoObj.bytes / 1024)} KB WebP
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </View>
            ) : null}

            {composeMode === "clip" ? (
              <View className="gap-2">
                <QuietAction
                  label={
                    preparingClip
                      ? "Reading video..."
                      : preparedClipObj
                        ? "Change video"
                        : "Choose a video (<=720p)"
                  }
                  icon="video"
                  onPress={() => {
                    if (!preparingClip) void handlePickClip();
                  }}
                />
                {preparedClipObj ? (
                  <View className="gap-2">
                    {Platform.OS === "web" ? (
                      createElement("video", {
                        src: preparedClipObj.uri,
                        poster: preparedClipObj.posterUri,
                        controls: true,
                        playsInline: true,
                        muted: true,
                        style: {
                          width: "100%",
                          height: 170,
                          borderRadius: 16,
                          objectFit: "cover",
                          backgroundColor: "#160A1E",
                        },
                      })
                    ) : null}
                    <Text className="text-[12.5px] font-medium text-foreground" style={tabularNums}>
                      Video ready · {(preparedClipObj.bytes / (1024 * 1024)).toFixed(2)} MB ·{" "}
                      {preparedClipObj.durationSec}s
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            {composeMode === "voice" ? (
              <View className="gap-2">
                <QuietAction
                  label={
                    isRecording
                      ? `Stop recording (0:${String(recordSeconds).padStart(2, "0")})`
                      : recordedVoice
                        ? `Re-record (0:${String(Math.round(recordedVoice.durationSec)).padStart(2, "0")} saved)`
                        : "Tap to record voice note"
                  }
                  icon="mic"
                  onPress={handleToggleRecord}
                />
              </View>
            ) : null}

            <SoftInput
              value={entryCaption}
              onChangeText={setEntryCaption}
              placeholder="Write what happened or how this felt..."
              multiline
              style={{ minHeight: 92, textAlignVertical: "top" }}
            />

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                tick();
                setShowMoreDetails((v) => !v);
              }}
              className="self-start py-1"
            >
              <Text className="text-[13px] font-semibold text-rose">
                {showMoreDetails
                  ? "− Hide optional details"
                  : "+ Add optional title, place, sticker or mood"}
              </Text>
            </Pressable>

            {showMoreDetails ? (
              <View className="gap-3">
                <SoftInput
                  value={entryTitle}
                  onChangeText={setEntryTitle}
                  placeholder="Title (optional)"
                />
                <SoftInput
                  value={entryPlace}
                  onChangeText={setEntryPlace}
                  placeholder="Place (optional, e.g. Marine Drive)"
                />

                {/* Optional Sticker */}
                <View className="gap-2">
                  <Text className="text-[12px] font-semibold tracking-[0.8px] text-muted-foreground">
                    STICKER
                  </Text>
                  <View className="flex-row flex-wrap gap-2">
                    {STICKER_CHOICES.map((st) => (
                      <GlassPill
                        key={st.label}
                        active={entrySticker === st.key}
                        accent={entrySticker === st.key}
                        onPress={() => {
                          tick();
                          setEntrySticker(st.key);
                        }}
                        className="min-h-[38px] px-3.5"
                      >
                        <Text className="text-[12.5px] font-medium text-foreground">{st.label}</Text>
                      </GlassPill>
                    ))}
                  </View>
                </View>

                {/* Optional Mood Stamp */}
                <View className="gap-2">
                  <Text className="text-[12px] font-semibold tracking-[0.8px] text-muted-foreground">
                    MOOD STAMP
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8 }}
                  >
                    {MOOD_CHOICES.map((mood) => (
                      <GlassPill
                        key={mood}
                        active={entryMood === mood}
                        accent={entryMood === mood}
                        onPress={() => {
                          tick();
                          setEntryMood(mood);
                        }}
                        className="min-h-[36px] px-3"
                      >
                        <Text className="text-[12.5px] text-foreground">{mood}</Text>
                      </GlassPill>
                    ))}
                  </ScrollView>
                </View>
              </View>
            ) : null}

            {uploadProgress !== null && busy ? (
              <Text className="text-center text-[13px] font-semibold text-rose" style={tabularNums}>
                Uploading safely... {Math.round(uploadProgress)}%
              </Text>
            ) : null}

            {composeErr ? (
              <GlassSheet className="p-3">
                <Text className="text-[13px] text-rose">{composeErr}</Text>
              </GlassSheet>
            ) : null}

            <PrimaryAction
              label={busy ? "Saving..." : "Save to Diary"}
              disabled={busy || isRecording}
              onPress={handleSaveEntry}
            />
          </ScrollView>
        </View>
      </Modal>

      {/* EDIT ENTRY MODAL */}
      <Modal
        visible={Boolean(editingItem)}
        animationType="slide"
        transparent
        onRequestClose={() => {
          if (!editBusy) setEditingItem(null);
        }}
      >
        <View
          style={{
            flex: 1,
            justifyContent: "flex-end",
            backgroundColor: "rgba(27, 14, 34, 0.45)",
          }}
        >
          <View
            style={{
              backgroundColor: dark ? "#22102C" : "#FFF8F0",
              borderTopLeftRadius: 32,
              borderTopRightRadius: 32,
              padding: 20,
              paddingBottom: Math.max(28, insets.bottom + 20),
              gap: 14,
            }}
          >
            <View className="flex-row items-center justify-between">
              <Text className="font-display text-[22px] text-foreground">Edit moment</Text>
              <GlassPill onPress={() => setEditingItem(null)} className="min-h-[38px] px-3.5">
                <Text className="text-[13px] font-medium text-foreground">Cancel</Text>
              </GlassPill>
            </View>
            <DateSelectField
              label="DATE / MONTH"
              value={editDateIso}
              onChange={setEditDateIso}
              placeholder="Pick date"
            />
            <SoftInput value={editTitle} onChangeText={setEditTitle} placeholder="Title" />
            <SoftInput
              value={editCaption}
              onChangeText={setEditCaption}
              placeholder="Caption"
              multiline
              style={{ minHeight: 88, textAlignVertical: "top" }}
            />
            {editErr ? <Text className="text-[13px] text-rose">{editErr}</Text> : null}
            <PrimaryAction
              label={editBusy ? "Saving..." : "Save changes"}
              disabled={editBusy}
              onPress={handleSaveEdit}
            />
          </View>
        </View>
      </Modal>

      {/* CONFIRM DELETE MODAL */}
      <Modal
        visible={Boolean(confirmDeleteItem)}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmDeleteItem(null)}
      >
        <View
          style={{
            flex: 1,
            justifyContent: "center",
            padding: 24,
            backgroundColor: "rgba(27, 14, 34, 0.48)",
          }}
        >
          <GlassSheet className="gap-4 p-6">
            <Text className="font-display text-[22px] text-foreground">Remove this moment?</Text>
            <Text className="text-[14px] leading-6 text-muted-foreground">
              “{confirmDeleteItem?.title}” will leave both your Diary and Scrapbook.
            </Text>
            <View className="flex-row gap-3 pt-1">
              <GlassPill
                onPress={() => setConfirmDeleteItem(null)}
                className="flex-1 min-h-[48px]"
              >
                <Text className="text-[14px] font-semibold text-foreground">Keep it</Text>
              </GlassPill>
              <GlassPill
                accent
                active
                disabled={deleteBusy}
                onPress={handleConfirmDelete}
                className="flex-1 min-h-[48px]"
              >
                <Text className="text-[14px] font-semibold text-rose">
                  {deleteBusy ? "Removing..." : "Remove"}
                </Text>
              </GlassPill>
            </View>
          </GlassSheet>
        </View>
      </Modal>

      {/* FULL-SCREEN SWIPE PHOTO LIGHTBOX */}
      <Modal
        visible={Boolean(activeLightbox)}
        transparent
        animationType="fade"
        onRequestClose={() => setLightboxIdx(null)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "rgba(20, 8, 28, 0.94)",
            justifyContent: "space-between",
            paddingTop: Math.max(24, insets.top + 14),
            paddingBottom: Math.max(24, insets.bottom + 14),
            paddingHorizontal: 20,
          }}
        >
          {activeLightbox && lightboxIdx !== null ? (
            <>
              <View className="flex-row items-center justify-between">
                <Text className="text-[13px] font-medium text-[#FFF8F0]/80" style={tabularNums}>
                  {lightboxIdx + 1} / {photoItems.length} · {activeLightbox.dateIso}
                </Text>
                <GlassPill
                  onPress={() => setLightboxIdx(null)}
                  className="min-h-[40px] px-4"
                >
                  <Text className="text-[13.5px] font-semibold text-[#FFF8F0]">Close</Text>
                </GlassPill>
              </View>

              <DuskPhotoFrame
                source={activeLightbox.imgUrl ? { uri: activeLightbox.imgUrl } : null}
                previewKey={activeLightbox.previewKey ?? "memory"}
                previewIndex={lightboxIdx}
                style={{ width: "100%", height: 420, borderRadius: 24 }}
              />

              <View className="gap-3">
                <View>
                  <Text className="font-display text-[22px] text-[#FFF8F0]">
                    {activeLightbox.title}
                  </Text>
                  {activeLightbox.caption ? (
                    <Text className="mt-1 text-[14px] leading-5 text-[#FFF8F0]/80">
                      {activeLightbox.caption}
                    </Text>
                  ) : null}
                </View>

                <View className="flex-row items-center justify-between gap-2">
                  <GlassPill
                    onPress={() => {
                      tick();
                      setLightboxIdx(
                        (lightboxIdx - 1 + photoItems.length) % photoItems.length,
                      );
                    }}
                    className="min-h-[44px] px-4"
                  >
                    <Text className="text-[13.5px] font-semibold text-[#FFF8F0]">‹ Prev</Text>
                  </GlassPill>
                  <GlassPill
                    active={activeLightbox.lovedByMe}
                    accent={activeLightbox.lovedByMe}
                    onPress={() => handleHeart(activeLightbox)}
                    className="min-h-[44px] px-5"
                  >
                    <Text className="text-[14px] font-semibold text-[#FFF8F0]">
                      {activeLightbox.lovedByMe ? "❤️ Loved" : "♡ Love"}
                    </Text>
                  </GlassPill>
                  <GlassPill
                    onPress={() => {
                      tick();
                      setLightboxIdx((lightboxIdx + 1) % photoItems.length);
                    }}
                    className="min-h-[44px] px-4"
                  >
                    <Text className="text-[13.5px] font-semibold text-[#FFF8F0]">Next ›</Text>
                  </GlassPill>
                </View>
              </View>
            </>
          ) : null}
        </View>
      </Modal>

      {/* Fullscreen Video Player Modal for Diary Clips */}
      <Modal
        visible={Boolean(playingVideoItem)}
        transparent
        animationType="fade"
        onRequestClose={() => setPlayingVideoItem(null)}
      >
        <View className="flex-1 justify-between bg-black/95 px-4 pb-8 pt-12">
          <View className="flex-row items-center justify-between">
            <View className="flex-1 pr-3">
              <Text className="text-[12px] font-semibold text-marigold">
                Uploaded by {playingVideoItem?.authorName ?? "You"} · {playingVideoItem?.dateIso}
              </Text>
              <Text className="mt-0.5 font-display text-[20px] text-[#FFF8F0]" numberOfLines={1}>
                {playingVideoItem?.title}
              </Text>
            </View>
            <GlassPill onPress={() => setPlayingVideoItem(null)} className="h-11 px-4">
              <Text className="text-[14px] font-semibold text-[#FFF8F0]">Close</Text>
            </GlassPill>
          </View>

          {playingVideoItem?.videoUrl ? (
            <View className="my-4 flex-1 items-center justify-center overflow-hidden rounded-[22px]">
              {Platform.OS === "web" ? (
                createElement("video", {
                  src: playingVideoItem.videoUrl,
                  poster: playingVideoItem.imgUrl ?? undefined,
                  controls: true,
                  autoPlay: true,
                  playsInline: true,
                  style: { width: "100%", height: "100%", objectFit: "contain" },
                })
              ) : (
                <QuietAction
                  label="Open in Clips Feed"
                  icon="play.fill"
                  onPress={() => {
                    setPlayingVideoItem(null);
                    router.push("/memories/clips");
                  }}
                />
              )}
            </View>
          ) : null}
        </View>
      </Modal>
    </PaperPage>
  );
}

function DiaryHeartbeatAndQuestionsStrip() {
  const router = useRouter();
  const colors = useThemeColors();
  const live = useLiveUs();
  const { state } = useDemo();
  const [questionsOpen, setQuestionsOpen] = useState(false);

  const hbState = useQuery(
    api.heartbeats.getState,
    live.isLive && live.spaceId ? { spaceId: live.spaceId } : "skip",
  );
  const pastQuestions = usePaginatedQuery(
    api.days.listHistory,
    live.isLive && live.spaceId && questionsOpen ? { spaceId: live.spaceId } : "skip",
    { initialNumItems: 30 },
  );

  const todayCount = live.isLive ? hbState?.todayCount ?? 0 : 0;

  return (
    <>
      <View className="mb-4 flex-row flex-wrap items-center gap-2">
        <GlassPill
          onPress={() => {
            tick();
            router.push("/(tabs)/days");
          }}
          className="min-h-[38px] px-3.5 py-1.5"
        >
          <SymbolView {...symbolProps("heart.fill")} size={14} tintColor={colors.rose} />
          <Text className="text-[12.5px] font-medium text-foreground">
            {todayCount > 0 ? `${todayCount} heartbeats today` : "Heartbeats"}
          </Text>
        </GlassPill>

        <GlassPill
          onPress={() => {
            tick();
            setQuestionsOpen(true);
          }}
          className="min-h-[38px] px-3.5 py-1.5"
        >
          <SymbolView {...symbolProps("sparkles")} size={14} tintColor={colors.marigold} />
          <Text className="text-[12.5px] font-medium text-foreground">Questions</Text>
        </GlassPill>

        <GlassPill
          onPress={() => {
            tick();
            router.push("/us/scrapbook");
          }}
          className="min-h-[38px] px-3.5 py-1.5"
        >
          <SymbolView {...symbolProps("book.closed")} size={14} tintColor={colors.foreground} />
          <Text className="text-[12.5px] font-medium text-foreground">Scrapbook</Text>
        </GlassPill>
      </View>

      <Modal
        visible={questionsOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setQuestionsOpen(false)}
      >
        <PaperPage tone="warm">
          <View className="mb-4 flex-row items-center justify-between">
            <Text className="font-display text-[24px] text-foreground">Past daily questions</Text>
            <GlassPill onPress={() => setQuestionsOpen(false)} className="h-10 px-4">
              <Text className="text-[13.5px] font-semibold text-foreground">Close</Text>
            </GlassPill>
          </View>
          <View className="gap-3 pb-10">
            {live.isLive ? (
              pastQuestions.results.length === 0 ? (
                <GlassSheet className="p-5">
                  <Text className="text-[14px] text-muted-foreground">
                    No revealed question answers archived yet — every past answer stays safely here.
                  </Text>
                </GlassSheet>
              ) : (
                pastQuestions.results.map((q) => (
                  <GlassSheet key={q.question._id} className="gap-2 p-4">
                    <Text className="text-[11px] font-semibold tracking-[1.2px] text-muted-foreground">
                      {q.question.dateKey} · {q.question.category.toUpperCase()}
                    </Text>
                    <Text className="font-display text-[18px] text-foreground">
                      {q.question.prompt}
                    </Text>
                    {q.answers
                      .filter((a) => Boolean(a.body))
                      .map((a) => (
                        <Text key={String(a.authorId)} className="text-[14px] leading-5 text-muted-foreground">
                          • {a.body}
                        </Text>
                      ))}
                  </GlassSheet>
                ))
              )
            ) : (
              state.pastDays.map((item) => (
                <GlassSheet key={item.id} className="gap-2 p-4">
                  <Text className="text-[11px] font-semibold tracking-[1.2px] text-muted-foreground">
                    {item.dateLabel} · {item.category.toUpperCase()}
                  </Text>
                  <Text className="font-display text-[18px] text-foreground">{item.prompt}</Text>
                  {item.saeeAnswer ? (
                    <Text className="text-[14px] leading-5 text-muted-foreground">
                      Saee: {item.saeeAnswer}
                    </Text>
                  ) : null}
                  {item.manthanAnswer ? (
                    <Text className="text-[14px] leading-5 text-muted-foreground">
                      Manthan: {item.manthanAnswer}
                    </Text>
                  ) : null}
                </GlassSheet>
              ))
            )}
          </View>
        </PaperPage>
      </Modal>
    </>
  );
}
