import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { useMutation, useQuery } from "convex/react";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useMemo, useRef, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DateSelectField } from "@/components/ui/DateSelectField";
import { DuskPhotoFrame, GlassPill, GlassSheet } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { computeDaysCounter } from "@/convex/lib/daysCounter";
import { generateScrapbookPdfBytes, type ScrapbookPageSize } from "@/convex/lib/pdf";
import {
  AppBack,
  EmptyInvitation,
  PageTitle,
  PairMark,
  PaperPage,
  PrimaryAction,
  QuietAction,
  SectionHeading,
  SoftInput,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { heartBurstHaptic, softErrorHaptic, success, tick } from "@/lib/haptics";
import { pickAndCompressPhoto } from "@/lib/media/pickMedia";
import { useR2UploadClient } from "@/lib/media/useR2UploadClient";
import {
  startVoiceRecording,
  type ActiveVoiceRecorder,
  type RecordedVoiceNote,
} from "@/lib/media/voiceNote";
import { playSoundCue } from "@/lib/sound";
import { symbolProps } from "@/lib/symbols";
import { gradients, tabularNums, useAppColorScheme, useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";
import { useR2Urls } from "@/lib/useR2Urls";

type ScrapbookAddKind = "photo" | "text" | "ticket" | "voice";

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

function formatMonthTitle(ym: string): string {
  const [y, m] = ym.split("-").map((n) => Number.parseInt(n, 10));
  if (!y || !m || m < 1 || m > 12) return ym;
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

const SCRAPBOOK_STICKERS = [
  { key: "", label: "Polaroid" },
  { key: "✨", label: "✨ Magic" },
  { key: "🎟️", label: "🎟️ Ticket" },
  { key: "☕", label: "☕ Coffee" },
  { key: "✈️", label: "✈️ Trip" },
  { key: "💐", label: "💐 Flowers" },
] as const;

function triggerPdfDownloadWeb(bytes: Uint8Array, fileName: string) {
  if (Platform.OS !== "web") return;
  const g = globalThis as unknown as {
    Blob?: new (parts: unknown[], opts: { type: string }) => unknown;
    URL?: { createObjectURL: (b: unknown) => string; revokeObjectURL: (u: string) => void };
    document?: {
      createElement: (tag: string) => { href: string; download: string; click: () => void };
      body: { appendChild: (el: unknown) => void; removeChild: (el: unknown) => void };
    };
  };
  if (!g.Blob || !g.URL || !g.document) return;
  const blob = new g.Blob([bytes.slice()], { type: "application/pdf" });
  const url = g.URL.createObjectURL(blob);
  const a = g.document.createElement("a");
  a.href = url;
  a.download = fileName;
  g.document.body.appendChild(a);
  a.click();
  g.document.body.removeChild(a);
  setTimeout(() => g.URL?.revokeObjectURL(url), 1000);
}

function stickerBadge(kind: string, sticker?: string): { icon: string; label: string; tapeColor: string } {
  if (sticker) {
    return { icon: sticker, label: "Keepsake", tapeColor: "rgba(255, 227, 199, 0.88)" };
  }
  switch (kind) {
    case "clip":
      return { icon: "🎬", label: "Clip Reel", tapeColor: "rgba(255, 217, 226, 0.85)" };
    case "doodle":
      return { icon: "🎨", label: "Doodle", tapeColor: "rgba(255, 227, 199, 0.88)" };
    case "letter":
      return { icon: "💌", label: "Letter", tapeColor: "rgba(248, 216, 226, 0.85)" };
    case "ticket":
      return { icon: "🎟️", label: "Ticket Stub", tapeColor: "rgba(255, 227, 199, 0.88)" };
    case "voice":
      return { icon: "🎙️", label: "Voice Note", tapeColor: "rgba(255, 217, 226, 0.85)" };
    case "plan":
      return { icon: "🗓️", label: "Plan Done", tapeColor: "rgba(232, 240, 228, 0.85)" };
    case "gratitude":
      return { icon: "✨", label: "Gratitude", tapeColor: "rgba(255, 227, 199, 0.88)" };
    case "pin":
      return { icon: "📌", label: "Pinned Note", tapeColor: "rgba(255, 204, 218, 0.88)" };
    default:
      return { icon: "📷", label: "Polaroid", tapeColor: "rgba(255, 217, 226, 0.85)" };
  }
}

interface ScrapbookCardItem {
  id: string;
  rawId?: string;
  sourceTable?: "diaryEntries" | "memories" | "clips";
  dateIso: string;
  monthKey: string;
  kindLabel: string;
  sticker?: string;
  title: string;
  caption: string;
  placeLabel?: string;
  author: string;
  r2Key?: string;
  thumbR2Key?: string;
  voiceR2Key?: string;
  voiceDurationSec?: number;
  imgUrl: string | null;
  previewKey?: "memory" | "saee" | "manthan";
  canEdit: boolean;
  canDelete: boolean;
  lovedByMe: boolean;
}

export default function ScrapbookPrintScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state, addMemory } = useDemo();
  const uploader = useR2UploadClient(live.spaceId);

  const [selectedMonth, setSelectedMonth] = useState<string>("all");
  const [pageSize, setPageSize] = useState<ScrapbookPageSize>("a4");
  const [showPrintPanel, setShowPrintPanel] = useState(false);
  const [showPrintLayout, setShowPrintLayout] = useState(false);
  const [exportedNote, setExportedNote] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  // Direct Scrapbook + Add Modal
  const [addOpen, setAddOpen] = useState(false);
  const [addKind, setAddKind] = useState<ScrapbookAddKind>("photo");
  const [addDateIso, setAddDateIso] = useState("2026-12-30");
  const [addTitle, setAddTitle] = useState("");
  const [addCaption, setAddCaption] = useState("");
  const [addPlace, setAddPlace] = useState("");
  const [addSticker, setAddSticker] = useState("");
  const [preparedPhoto, setPreparedPhoto] = useState<Awaited<
    ReturnType<typeof pickAndCompressPhoto>
  > | null>(null);
  const [recordedVoice, setRecordedVoice] = useState<RecordedVoiceNote | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const recRef = useRef<ActiveVoiceRecorder | null>(null);
  const recTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [addErr, setAddErr] = useState<string | null>(null);
  const [addBusy, setAddBusy] = useState(false);

  // Polaroid Menu (long-press or ...) + Edit + Move Month + Confirm Delete + Lightbox
  const [menuItem, setMenuItem] = useState<ScrapbookCardItem | null>(null);
  const [editItem, setEditItem] = useState<ScrapbookCardItem | null>(null);
  const [editMode, setEditMode] = useState<"caption" | "month">("caption");
  const [editTitle, setEditTitle] = useState("");
  const [editCaption, setEditCaption] = useState("");
  const [editDateIso, setEditDateIso] = useState("");
  const [editBusy, setEditBusy] = useState(false);
  const [editErr, setEditErr] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ScrapbookCardItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  // Sample-preview overrides
  const [demoAdded, setDemoAdded] = useState<ScrapbookCardItem[]>([]);
  const [demoEdits, setDemoEdits] = useState<
    Record<string, { title: string; caption: string; dateIso: string }>
  >({});
  const [demoDeleted, setDemoDeleted] = useState<Record<string, boolean>>({});
  const [demoHearts, setDemoHearts] = useState<Record<string, boolean>>({});

  // Audio playback
  const [playingId, setPlayingId] = useState<string | null>(null);
  const playerRef = useRef<AudioPlayer | null>(null);

  useEffect(() => {
    return () => {
      if (recTimer.current) clearInterval(recTimer.current);
      playerRef.current?.remove();
    };
  }, []);

  const diaryRows = useQuery(
    api.diary.listUnifiedDiary,
    isLive && live.spaceId ? { spaceId: live.spaceId } : "skip",
  );
  const addDiaryLive = useMutation(api.diary.addDiaryEntry);
  const updateDiaryLive = useMutation(api.diary.updateDiaryEntry);
  const deleteDiaryLive = useMutation(api.diary.deleteDiaryEntry);
  const toggleHeartLive = useMutation(api.diary.toggleDiaryHeart);
  const sendChatLive = useMutation(api.chat.sendMessage);

  const r2Urls = useR2Urls(
    live.spaceId,
    useMemo(
      () => (diaryRows ?? []).flatMap((e) => [e.thumbR2Key, e.r2Key, e.voiceR2Key]),
      [diaryRows],
    ),
  );

  const startDateIso = isLive
    ? live.spaceData?.space?.daysStartDate ?? "2026-06-29"
    : state.sharedSettings.daysStartDate;
  const tz = isLive ? live.spaceData?.preferences?.timezone : "Asia/Kolkata";
  const daysInfo = computeDaysCounter(startDateIso, tz);

  const todayIso = useMemo(() => {
    try {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: tz,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(new Date());
      const y = parts.find((p) => p.type === "year")?.value ?? "2026";
      const m = parts.find((p) => p.type === "month")?.value ?? "12";
      const d = parts.find((p) => p.type === "day")?.value ?? "30";
      return `${y}-${m}-${d}`;
    } catch {
      return new Date().toISOString().slice(0, 10);
    }
  }, [tz]);

  const entries: ScrapbookCardItem[] = useMemo(() => {
    if (isLive) {
      return (diaryRows ?? []).map((e) => ({
        id: e.id,
        rawId: e.rawId,
        sourceTable: e.sourceTable,
        dateIso: e.dateIso,
        monthKey: e.monthKey,
        kindLabel: e.sourceKind,
        sticker: e.sticker,
        title: e.title,
        caption: e.caption,
        placeLabel: e.placeLabel,
        author: e.authorId === live.userId ? live.selfName : live.partnerName,
        r2Key: e.r2Key,
        thumbR2Key: e.thumbR2Key,
        voiceR2Key: e.voiceR2Key,
        voiceDurationSec: e.voiceDurationSec,
        imgUrl: (e.thumbR2Key && r2Urls[e.thumbR2Key]) || (e.r2Key && r2Urls[e.r2Key]) || null,
        previewKey: undefined,
        canEdit: Boolean(e.canEdit),
        canDelete: Boolean(e.canDelete),
        lovedByMe: Boolean(e.lovedByMe),
      }));
    }

    const baseDemo: ScrapbookCardItem[] = [
      ...demoAdded,
      ...state.memories.map((m) => ({
        id: m.id,
        dateIso: todayIso,
        monthKey: todayIso.slice(0, 7),
        kindLabel: m.isClip ? "clip" : "memory",
        title: m.title,
        caption: m.caption,
        placeLabel: m.placeLabel,
        author: m.addedBy,
        imgUrl: m.localPhotoUri ?? m.localPosterUri ?? null,
        previewKey: m.imageKey,
        canEdit: true,
        canDelete: m.addedBy === (state.viewer === "saee" ? "Saee" : "Manthan"),
        lovedByMe: false,
      })),
      ...state.letters
        .filter((l) => l.status === "opened")
        .map((l) => ({
          id: l.id,
          dateIso: "2026-12-24",
          monthKey: "2026-12",
          kindLabel: "letter",
          title: l.title,
          caption: l.body,
          author: l.from,
          imgUrl: null,
          canEdit: false,
          canDelete: false,
          lovedByMe: false,
        })),
      ...(state.homePins ?? [])
        .filter((hp) => hp.showFromAt <= Date.now())
        .map((hp) => {
          const dIso = new Date(hp.showFromAt || hp.createdAt).toISOString().slice(0, 10);
          return {
            id: hp.id,
            dateIso: dIso,
            monthKey: dIso.slice(0, 7),
            kindLabel: "pin",
            title: "Pinned Home Note",
            caption: hp.body,
            author: hp.authorName,
            imgUrl: hp.localPhotoUri ?? null,
            canEdit: false,
            canDelete: false,
            lovedByMe: false,
          };
        }),
    ];

    return baseDemo
      .filter((item) => !demoDeleted[item.id])
      .map((item) => {
        const ed = demoEdits[item.id];
        const nextDate = ed?.dateIso ?? item.dateIso;
        return {
          ...item,
          title: ed?.title ?? item.title,
          caption: ed?.caption ?? item.caption,
          dateIso: nextDate,
          monthKey: nextDate.slice(0, 7),
          lovedByMe: demoHearts[item.id] ?? item.lovedByMe,
        };
      });
  }, [
    demoAdded,
    demoDeleted,
    demoEdits,
    demoHearts,
    diaryRows,
    isLive,
    live.partnerName,
    live.selfName,
    live.userId,
    r2Urls,
    state.homePins,
    state.letters,
    state.memories,
    state.viewer,
    todayIso,
  ]);

  // Month pages from 29 June 2026 onwards
  const months = useMemo(() => {
    const startYm = startDateIso.slice(0, 7) || "2026-06";
    const curYm = todayIso.slice(0, 7);
    const set = new Set<string>([curYm]);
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

  const currentMonthIdx = months.indexOf(selectedMonth);
  const turnPage = (dir: -1 | 1) => {
    const nextIdx = Math.max(0, Math.min(months.length - 1, currentMonthIdx + dir));
    if (nextIdx !== currentMonthIdx) {
      playSoundCue("pageTurn");
      tick();
      setSelectedMonth(months[nextIdx]!);
    }
  };

  const filteredEntries = useMemo(
    () => (selectedMonth === "all" ? entries : entries.filter((e) => e.monthKey === selectedMonth)),
    [entries, selectedMonth],
  );

  const photoItems = useMemo(
    () => filteredEntries.filter((e) => Boolean(e.imgUrl || e.previewKey)),
    [filteredEntries],
  );

  const chapters = useMemo(() => {
    const map = new Map<string, ScrapbookCardItem[]>();
    for (const item of filteredEntries) {
      const list = map.get(item.monthKey) ?? [];
      list.push(item);
      map.set(item.monthKey, list);
    }
    return [...map.entries()].map(([monthKey, items]) => ({
      monthKey,
      monthTitle: formatMonthTitle(monthKey),
      items,
      entries: items.map((i) => ({
        dateLabel: i.dateIso,
        kindLabel: i.kindLabel,
        title: i.title,
        caption: i.caption,
        author: i.author,
        placeLabel: i.placeLabel,
      })),
    }));
  }, [filteredEntries]);

  const exportChapterPdf = (scopeMonth: string, chapterData: typeof chapters) => {
    playSoundCue("pageTurn");
    success();
    const pdfBytes = generateScrapbookPdfBytes({
      spaceName: isLive ? live.spaceData?.space?.name ?? "US" : state.sharedSettings.spaceName,
      coupleLabel: isLive ? `${live.selfName} & ${live.partnerName}` : "Manthan & Saee",
      daysHeadline: daysInfo.headline,
      sinceLabel: "29 June 2026 onwards",
      dateRangeLabel: scopeMonth === "all" ? "Complete Archive" : formatMonthTitle(scopeMonth),
      pageSize,
      chapters: chapterData,
    });
    const fileName = `US-Scrapbook-${scopeMonth}-${pageSize}.pdf`;
    triggerPdfDownloadWeb(pdfBytes, fileName);
    setExportedNote(
      Platform.OS === "web"
        ? `Generated ${fileName} (${Math.max(1, Math.round(pdfBytes.byteLength / 1024))} KB · ${pageSize.toUpperCase()})`
        : `Print PDF (${Math.max(1, Math.round(pdfBytes.byteLength / 1024))} KB) ready — also in Export ZIP.`,
    );
  };

  const openAddModal = (kind: ScrapbookAddKind = "photo") => {
    tick();
    setAddKind(kind);
    setAddDateIso(
      selectedMonth !== "all" && selectedMonth !== todayIso.slice(0, 7)
        ? `${selectedMonth}-15`
        : todayIso,
    );
    setAddTitle("");
    setAddCaption("");
    setAddPlace("");
    setAddSticker(kind === "ticket" ? "🎟️" : "");
    setPreparedPhoto(null);
    setRecordedVoice(null);
    setUploadPct(null);
    setAddErr(null);
    setAddOpen(true);
  };

  const handlePickPhoto = async () => {
    setAddErr(null);
    try {
      const picked = await pickAndCompressPhoto(
        isLive ? live.spaceData?.preferences?.keepOriginalQuality ?? false : false,
      );
      if (!picked) {
        setAddErr("No photo picked — tap Choose a photo whenever you're ready.");
        return;
      }
      setPreparedPhoto(picked);
      success();
    } catch (e) {
      softErrorHaptic();
      setAddErr(e instanceof Error ? e.message : "Could not read that photo. Try another one.");
    }
  };

  const handleToggleRecord = async () => {
    setAddErr(null);
    if (isRecording && recRef.current) {
      if (recTimer.current) clearInterval(recTimer.current);
      setIsRecording(false);
      try {
        const done = await recRef.current.stop();
        recRef.current = null;
        setRecordedVoice(done);
        success();
      } catch (e) {
        softErrorHaptic();
        setAddErr(e instanceof Error ? e.message : "Could not finish voice recording.");
      }
      return;
    }
    try {
      const rec = await startVoiceRecording();
      recRef.current = rec;
      setRecSec(0);
      setIsRecording(true);
      recTimer.current = setInterval(() => setRecSec((s) => s + 1), 1000);
    } catch (e) {
      softErrorHaptic();
      setAddErr(
        e instanceof Error ? e.message : "Microphone access is needed for voice Polaroids.",
      );
    }
  };

  const handleSaveScrapbookItem = async () => {
    if (addKind === "photo" && !preparedPhoto) {
      setAddErr("Pick a photo for your Polaroid first.");
      softErrorHaptic();
      return;
    }
    if (addKind === "voice" && !recordedVoice) {
      setAddErr("Record a short voice note first.");
      softErrorHaptic();
      return;
    }
    if ((addKind === "text" || addKind === "ticket") && !addTitle.trim() && !addCaption.trim()) {
      setAddErr("Add a short title or caption.");
      softErrorHaptic();
      return;
    }

    const title =
      addTitle.trim() ||
      (addKind === "photo"
        ? "Polaroid moment"
        : addKind === "ticket"
          ? "Ticket keepsake"
          : addKind === "voice"
            ? "Voice keepsake"
            : "Scrapbook note");
    const caption = addCaption.trim() || title;

    setAddBusy(true);
    setAddErr(null);
    setUploadPct(0);
    try {
      if (isLive && live.spaceId) {
        let r2Key: string | undefined;
        let thumbR2Key: string | undefined;
        let voiceR2Key: string | undefined;
        let voiceDurationSec: number | undefined;

        if (preparedPhoto) {
          const uploaded = await uploader.uploadPhoto(preparedPhoto, title, (p) =>
            setUploadPct(Math.round(p * 100)),
          );
          r2Key = uploaded.r2Key;
          thumbR2Key = uploaded.thumbR2Key;
        }
        if (addKind === "voice" && recordedVoice) {
          const vRes = await uploader.uploadVoice(recordedVoice);
          voiceR2Key = vRes.r2Key;
          voiceDurationSec = recordedVoice.durationSec;
          setUploadPct(100);
        }

        await addDiaryLive({
          spaceId: live.spaceId,
          kind: addKind,
          title,
          caption,
          r2Key,
          thumbR2Key,
          voiceR2Key,
          voiceDurationSec,
          sticker: addSticker || undefined,
          placeLabel: addPlace.trim() || undefined,
          dateIso: addDateIso || todayIso,
        });
      } else {
        const localUri = preparedPhoto?.uri ?? undefined;
        const created: ScrapbookCardItem = {
          id: `scrap-${Date.now()}`,
          dateIso: addDateIso || todayIso,
          monthKey: (addDateIso || todayIso).slice(0, 7),
          kindLabel: addKind,
          sticker: addSticker || undefined,
          title,
          caption,
          placeLabel: addPlace.trim() || undefined,
          author: state.viewer === "saee" ? "Saee" : "Manthan",
          imgUrl: localUri ?? null,
          previewKey: localUri ? undefined : "memory",
          canEdit: true,
          canDelete: true,
          lovedByMe: false,
        };
        setDemoAdded((prev) => [created, ...prev]);
        addMemory({
          title,
          caption,
          collection: "Everyday",
          placeLabel: addPlace.trim() || undefined,
          localPhotoUri: localUri,
        });
      }

      playSoundCue("pageTurn");
      success();
      setAddOpen(false);
      setActionBanner("Added to your Scrapbook & synced live.");
      setTimeout(() => setActionBanner(null), 2600);
    } catch (e) {
      softErrorHaptic();
      setAddErr(
        e instanceof Error
          ? e.message
          : "Upload didn't go through — tap Save Polaroid to retry.",
      );
    } finally {
      setAddBusy(false);
      setUploadPct(null);
    }
  };

  const toggleVoice = (item: ScrapbookCardItem) => {
    const uri = item.voiceR2Key ? r2Urls[item.voiceR2Key] : null;
    if (!uri) {
      setActionBanner("Voice note link is still loading.");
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
    }
  };

  const handleHeart = async (item: ScrapbookCardItem) => {
    heartBurstHaptic();
    playSoundCue("petal");
    if (isLive && live.spaceId && item.sourceTable && item.rawId) {
      try {
        await toggleHeartLive({
          spaceId: live.spaceId,
          entryId: item.rawId,
          sourceTable: item.sourceTable,
        });
      } catch (e) {
        setActionBanner(e instanceof Error ? e.message : "Could not save heart.");
      }
    } else {
      setDemoHearts((prev) => ({ ...prev, [item.id]: !item.lovedByMe }));
    }
  };

  const handleShareToChat = async (item: ScrapbookCardItem) => {
    tick();
    setMenuItem(null);
    try {
      if (isLive && live.spaceId) {
        await sendChatLive({
          spaceId: live.spaceId,
          clientId: `scrap-share-${item.id}-${Date.now()}`,
          type: item.r2Key ? "photo" : "rich_card",
          body: item.caption || item.title,
          r2Key: item.r2Key,
          thumbR2Key: item.thumbR2Key,
          cardRef: item.r2Key
            ? undefined
            : {
                kind: "Scrapbook Polaroid",
                title: item.title,
                subtitle: item.dateIso,
                route: "/us/scrapbook",
              },
        });
      }
      success();
      setActionBanner("Sent to Chat ✓");
      setTimeout(() => setActionBanner(null), 2400);
    } catch (e) {
      softErrorHaptic();
      setActionBanner(e instanceof Error ? e.message : "Could not share to Chat.");
    }
  };

  const handleSaveEdit = async () => {
    if (!editItem) return;
    setEditBusy(true);
    setEditErr(null);
    try {
      if (isLive && live.spaceId && editItem.sourceTable && editItem.rawId) {
        await updateDiaryLive({
          spaceId: live.spaceId,
          entryId: editItem.rawId,
          sourceTable: editItem.sourceTable,
          title: editTitle.trim(),
          caption: editCaption.trim(),
          dateIso: editDateIso,
        });
      } else {
        setDemoEdits((prev) => ({
          ...prev,
          [editItem.id]: {
            title: editTitle.trim(),
            caption: editCaption.trim(),
            dateIso: editDateIso,
          },
        }));
      }
      success();
      setEditItem(null);
      setActionBanner(editMode === "month" ? "Moved to new month ✓" : "Caption updated ✓");
      setTimeout(() => setActionBanner(null), 2400);
    } catch (e) {
      softErrorHaptic();
      setEditErr(e instanceof Error ? e.message : "Could not update Polaroid.");
    } finally {
      setEditBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      if (isLive && live.spaceId && deleteTarget.rawId) {
        await deleteDiaryLive({
          spaceId: live.spaceId,
          entryId: deleteTarget.rawId as Id<"diaryEntries">,
        });
      } else {
        setDemoDeleted((prev) => ({ ...prev, [deleteTarget.id]: true }));
      }
      tick();
      setDeleteTarget(null);
      setActionBanner("Removed from Scrapbook.");
      setTimeout(() => setActionBanner(null), 2200);
    } catch (e) {
      softErrorHaptic();
      setActionBanner(e instanceof Error ? e.message : "Only the author can delete this Polaroid.");
      setDeleteTarget(null);
    } finally {
      setDeleteBusy(false);
    }
  };

  const activeLightbox = lightboxIdx !== null ? photoItems[lightboxIdx] ?? null : null;

  return (
    <PaperPage tone="warm">
      {/* Header */}
      <View className="mb-3 flex-row items-center justify-between">
        <AppBack />
        <View className="flex-row items-center gap-2">
          <GlassPill
            onPress={() => {
              tick();
              setShowPrintPanel((v) => !v);
            }}
            active={showPrintPanel}
            className="h-11 px-3.5"
          >
            <SymbolView {...symbolProps("printer")} size={16} tintColor={colors.foreground} />
            <Text className="text-[13px] font-semibold text-foreground">Print PDF</Text>
          </GlassPill>
          <Pressable
            onPress={() => openAddModal("photo")}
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
              <Text className="text-[14px] font-semibold text-[#FFF8F0]">Add</Text>
            </LinearGradient>
          </Pressable>
        </View>
      </View>

      <PageTitle
        eyebrow="Since 29 June 2026"
        title="Scrapbook"
        detail="Turn through monthly Polaroid spreads, add photos, stickers, tickets, or voice notes, and export print PDFs anytime."
      />

      {actionBanner ? (
        <GlassSheet className="mb-4 px-4 py-3">
          <Text className="text-center text-[13px] font-semibold text-foreground">
            {actionBanner}
          </Text>
        </GlassSheet>
      ) : null}

      {/* Cover Card */}
      <GlassSheet hero variant="accent" className="mb-5 items-center gap-2 p-5">
        <PairMark size={40} />
        <Text className="mt-1 text-[10.5px] font-semibold tracking-[1.6px] text-rose">
          SCRAPBOOK EDITION · 29 JUNE 2026 ONWARDS
        </Text>
        <Text className="text-center font-display text-[24px] text-foreground">
          US — {daysInfo.headline}
        </Text>
        <Text className="text-center text-[13px] text-muted-foreground" style={tabularNums}>
          {filteredEntries.length} keepsake{filteredEntries.length === 1 ? "" : "s"} in{" "}
          {selectedMonth === "all" ? "your archive" : formatMonthTitle(selectedMonth)}
        </Text>
        {showPrintLayout ? (
          <View
            className="mt-3 w-full items-center rounded-[18px] border border-dashed border-rose/40 bg-[#FFFAF2] p-4"
            style={{ aspectRatio: pageSize === "a4" ? 0.72 : 1, maxHeight: 200 }}
          >
            <Text className="text-[10px] font-semibold tracking-[1.4px] text-[#9A7387]">
              PRINT MARGINS · 14MM · QR-FREE · {pageSize.toUpperCase()}
            </Text>
            <Text className="mt-auto font-display text-[20px] text-[#3D1E3A]">
              US · {isLive ? `${live.selfName} & ${live.partnerName}` : "Manthan & Saee"}
            </Text>
            <Text className="text-[11.5px] text-[#8A6B7E]">29 June 2026 onwards</Text>
          </View>
        ) : null}
      </GlassSheet>

      {/* Collapsible Print PDF Sheet */}
      {showPrintPanel ? (
        <GlassSheet className="mb-5 gap-3 p-4">
          <Text className="text-[12px] font-semibold tracking-[1px] text-muted-foreground">
            PRINT PDF OPTIONS
          </Text>
          <View className="flex-row gap-2">
            {(
              [
                ["a4", "A4 Portrait"],
                ["square", "Square 210mm"],
              ] as const
            ).map(([sz, label]) => (
              <GlassPill
                key={sz}
                active={pageSize === sz}
                accent={pageSize === sz}
                onPress={() => {
                  tick();
                  setPageSize(sz);
                }}
                className="flex-1 min-h-[42px]"
              >
                <Text className="text-[13px] font-semibold text-foreground">{label}</Text>
              </GlassPill>
            ))}
          </View>
          <PrimaryAction
            label={`Export ${selectedMonth === "all" ? "Full" : formatMonthTitle(selectedMonth)} (${pageSize.toUpperCase()} PDF)`}
            onPress={() => exportChapterPdf(selectedMonth, chapters)}
          />
          <QuietAction
            label={showPrintLayout ? "Hide print margins" : "Preview print margins"}
            icon="doc.text"
            onPress={() => {
              tick();
              setShowPrintLayout((v) => !v);
            }}
          />
          {exportedNote ? (
            <Text className="text-center text-[12.5px] font-medium text-rose">{exportedNote}</Text>
          ) : null}
        </GlassSheet>
      ) : null}

      {/* Month Ribbon + Page Turn */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="mb-3 -mx-1"
        contentContainerStyle={{ gap: 8, paddingHorizontal: 4 }}
      >
        {months.map((m) => {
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
              className="min-h-[40px] px-4 py-1.5"
            >
              <Text
                className={`text-[13px] ${
                  active ? "font-semibold text-foreground" : "text-muted-foreground"
                }`}
              >
                {m === "all" ? "All chapters" : formatMonthTitle(m)}
              </Text>
            </GlassPill>
          );
        })}
      </ScrollView>

      {months.length > 1 ? (
        <View className="mb-5 flex-row gap-2.5">
          <GlassPill
            disabled={currentMonthIdx <= 0}
            onPress={() => turnPage(-1)}
            className="flex-1 min-h-[42px]"
          >
            <Text className="text-[13px] font-semibold text-foreground">‹ Turn back</Text>
          </GlassPill>
          <GlassPill
            disabled={currentMonthIdx >= months.length - 1}
            onPress={() => turnPage(1)}
            className="flex-1 min-h-[42px]"
          >
            <Text className="text-[13px] font-semibold text-foreground">Turn page ›</Text>
          </GlassPill>
        </View>
      ) : null}

      {chapters.length > 0 && chapters[0] ? (
        <GlassSheet className="mb-5 gap-2.5 p-4">
          <View className="flex-row items-center justify-between gap-2">
            <Text className="text-[11px] font-semibold tracking-[1.2px] text-rose">
              SUNDAY WEEKLY EDITION
            </Text>
            <Text className="text-[11.5px] text-muted-foreground" style={tabularNums}>
              {Math.min(7, chapters[0].items.length)} kept this week
            </Text>
          </View>
          <Text className="font-display text-[19px] text-foreground">
            This week in {chapters[0].monthTitle}
          </Text>
          <Text className="text-[13.5px] leading-5 text-muted-foreground" numberOfLines={2}>
            {chapters[0].items
              .slice(0, 3)
              .map((it) => it.title)
              .join(" · ")}
          </Text>
        </GlassSheet>
      ) : null}

      <SectionHeading title="Monthly Polaroid spreads" />
      {chapters.length === 0 ? (
        <EmptyInvitation
          title={
            selectedMonth === "all"
              ? "Your scrapbook is ready"
              : `Nothing pasted into ${formatMonthTitle(selectedMonth)} yet`
          }
          message="Add a photo Polaroid, ticket stub, voice note, or doodle right onto this month's page."
          actionLabel="Add first Polaroid"
          onAction={() => openAddModal("photo")}
        />
      ) : (
        <View className="gap-6">
          {chapters.map((ch) => (
            <Animated.View
              key={`${ch.monthKey}-${selectedMonth}`}
              entering={FadeIn.duration(260)}
            >
              <GlassSheet className="gap-4 p-5">
                <View className="flex-row items-center justify-between gap-2">
                  <View>
                    <Text className="font-display text-[23px] text-foreground">
                      {ch.monthTitle}
                    </Text>
                    <Text className="text-[12px] text-muted-foreground" style={tabularNums}>
                      {ch.items.length} moment{ch.items.length === 1 ? "" : "s"}
                    </Text>
                  </View>
                  <GlassPill
                    onPress={() => exportChapterPdf(ch.monthKey, [ch])}
                    className="min-h-[38px] px-3.5"
                  >
                    <SymbolView {...symbolProps("printer")} size={14} tintColor={colors.foreground} />
                    <Text className="text-[12px] font-semibold text-foreground">Print page</Text>
                  </GlassPill>
                </View>

                {ch.items.map((item, idx) => {
                  const badge = stickerBadge(item.kindLabel, item.sticker);
                  const tiltDeg = idx % 2 === 0 ? "-0.8deg" : "0.8deg";
                  const showPolaroid = Boolean(item.imgUrl || item.previewKey);
                  const pIdx = photoItems.findIndex((p) => p.id === item.id);
                  return (
                    <Pressable
                      key={item.id}
                      onLongPress={() => {
                        tick();
                        setMenuItem(item);
                      }}
                      className="relative mt-2 rounded-[22px] p-4"
                      style={{
                        backgroundColor: dark ? "rgba(46, 21, 56, 0.78)" : "#FFFAF3",
                        transform: [{ rotate: tiltDeg }],
                        borderWidth: 1,
                        borderColor: dark
                          ? "rgba(255,217,226,0.18)"
                          : "rgba(232, 200, 186, 0.78)",
                        shadowColor: "#B46E82",
                        shadowOffset: { width: 0, height: 6 },
                        shadowOpacity: dark ? 0.2 : 0.1,
                        shadowRadius: 14,
                        elevation: 2,
                      }}
                    >
                      {/* Washi Tape Accent */}
                      <View
                        style={{
                          alignSelf: "center",
                          marginTop: -22,
                          marginBottom: 10,
                          width: 72,
                          height: 15,
                          borderRadius: 4,
                          backgroundColor: badge.tapeColor,
                          transform: [{ rotate: idx % 2 === 0 ? "-3deg" : "2.5deg" }],
                        }}
                      />

                      {showPolaroid ? (
                        <Pressable
                          onPress={() => {
                            if (pIdx >= 0) {
                              tick();
                              setLightboxIdx(pIdx);
                            }
                          }}
                          accessibilityLabel={`View Polaroid photo ${item.title}`}
                        >
                          <DuskPhotoFrame
                            source={item.imgUrl ? { uri: item.imgUrl } : null}
                            previewKey={item.previewKey ?? "memory"}
                            previewIndex={idx}
                            style={{ height: 184, borderRadius: 14, marginBottom: 10 }}
                          />
                        </Pressable>
                      ) : null}

                      {item.voiceR2Key ? (
                        <GlassPill
                          onPress={() => toggleVoice(item)}
                          accent={playingId === item.id}
                          className="mb-2.5 self-start min-h-[40px] px-4"
                        >
                          <SymbolView
                            {...symbolProps(playingId === item.id ? "pause.fill" : "play.fill")}
                            size={14}
                            tintColor={colors.rose}
                          />
                          <Text className="text-[13px] font-semibold text-foreground" style={tabularNums}>
                            {playingId === item.id ? "Playing voice..." : "Play voice keepsake"}
                            {item.voiceDurationSec
                              ? ` · 0:${String(Math.round(item.voiceDurationSec)).padStart(2, "0")}`
                              : ""}
                          </Text>
                        </GlassPill>
                      ) : null}

                      <View className="flex-row items-center justify-between">
                        <Text
                          className="text-[11px] font-semibold tracking-[0.9px]"
                          style={[{ color: colors.rose }, tabularNums]}
                        >
                          {badge.icon} {badge.label.toUpperCase()} · {item.dateIso} · {item.author}
                        </Text>
                        {item.placeLabel ? (
                          <Text className="text-[11px] text-muted-foreground">
                            📍 {item.placeLabel}
                          </Text>
                        ) : null}
                      </View>

                      <Text className="mt-1.5 font-display text-[19px] text-foreground">
                        {item.title}
                      </Text>
                      {item.caption && item.caption !== item.title ? (
                        <Text className="mt-1 text-[14px] leading-5 text-muted-foreground">
                          {item.caption}
                        </Text>
                      ) : null}

                      <View className="mt-3 flex-row items-center justify-between">
                        <GlassPill
                          active={item.lovedByMe}
                          accent={item.lovedByMe}
                          onPress={() => handleHeart(item)}
                          className="min-h-[38px] px-3.5"
                        >
                          <Text className="text-[13px]">{item.lovedByMe ? "❤️" : "♡"}</Text>
                          <Text className="text-[12.5px] font-semibold text-foreground">
                            {item.lovedByMe ? "Loved" : "Love"}
                          </Text>
                        </GlassPill>

                        <GlassPill
                          onPress={() => {
                            tick();
                            setMenuItem(item);
                          }}
                          className="min-h-[38px] px-3.5"
                        >
                          <Text className="text-[13px] font-semibold text-foreground">•••</Text>
                        </GlassPill>
                      </View>
                    </Pressable>
                  );
                })}
              </GlassSheet>
            </Animated.View>
          ))}
        </View>
      )}

      {/* + ADD TO SCRAPBOOK MODAL */}
      <Modal
        visible={addOpen}
        animationType="slide"
        transparent
        onRequestClose={() => {
          if (!addBusy) setAddOpen(false);
        }}
      >
        <View
          style={{
            flex: 1,
            justifyContent: "flex-end",
            backgroundColor: "rgba(27, 14, 34, 0.48)",
          }}
        >
          <ScrollView
            style={{
              maxHeight: "90%",
              backgroundColor: dark ? "#22102C" : "#FFF8F0",
              borderTopLeftRadius: 32,
              borderTopRightRadius: 32,
            }}
            contentContainerStyle={{
              padding: 20,
              paddingBottom: Math.max(28, insets.bottom + 20),
              gap: 14,
            }}
          >
            <View className="flex-row items-center justify-between">
              <Text className="font-display text-[23px] text-foreground">Add to Scrapbook</Text>
              <GlassPill
                onPress={() => !addBusy && setAddOpen(false)}
                className="min-h-[40px] px-4"
              >
                <Text className="text-[13px] font-medium text-foreground">Close</Text>
              </GlassPill>
            </View>

            <View className="flex-row flex-wrap gap-2">
              {(
                [
                  ["photo", "Photo"],
                  ["text", "Caption"],
                  ["ticket", "Ticket"],
                  ["voice", "Voice"],
                ] as [ScrapbookAddKind, string][]
              ).map(([k, label]) => (
                <GlassPill
                  key={k}
                  active={addKind === k}
                  accent={addKind === k}
                  onPress={() => {
                    tick();
                    setAddKind(k);
                    if (k === "ticket" && !addSticker) setAddSticker("🎟️");
                    setAddErr(null);
                  }}
                  className="min-h-[42px] px-4"
                >
                  <Text className="text-[13.5px] font-semibold text-foreground">{label}</Text>
                </GlassPill>
              ))}
              <GlassPill
                onPress={() => {
                  setAddOpen(false);
                  router.push("/us/doodle");
                }}
                className="min-h-[42px] px-4"
              >
                <Text className="text-[13.5px] font-semibold text-foreground">🎨 Doodle</Text>
              </GlassPill>
            </View>

            <DateSelectField
              label="MONTH & DAY"
              value={addDateIso}
              onChange={setAddDateIso}
              placeholder="Pick date"
            />

            {(addKind === "photo" || addKind === "ticket") ? (
              <View className="gap-2.5">
                <QuietAction
                  label={preparedPhoto ? "Change photo" : "Choose a photo"}
                  icon="photo"
                  onPress={handlePickPhoto}
                />
                {preparedPhoto ? (
                  <View className="gap-1.5">
                    <DuskPhotoFrame
                      source={{ uri: preparedPhoto.uri }}
                      style={{ height: 168, borderRadius: 16 }}
                    />
                    <Text className="text-[12px] text-muted-foreground" style={tabularNums}>
                      Compressed WebP · {Math.round(preparedPhoto.bytes / 1024)} KB
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            {addKind === "voice" ? (
              <QuietAction
                label={
                  isRecording
                    ? `Stop recording (0:${String(recSec).padStart(2, "0")})`
                    : recordedVoice
                      ? `Re-record (0:${String(Math.round(recordedVoice.durationSec)).padStart(2, "0")})`
                      : "Tap to record voice keepsake"
                }
                icon="mic"
                onPress={handleToggleRecord}
              />
            ) : null}

            <SoftInput
              value={addTitle}
              onChangeText={setAddTitle}
              placeholder="Polaroid heading"
            />
            <SoftInput
              value={addCaption}
              onChangeText={setAddCaption}
              placeholder="Handwritten note or caption..."
              multiline
              style={{ minHeight: 80, textAlignVertical: "top" }}
            />
            <SoftInput
              value={addPlace}
              onChangeText={setAddPlace}
              placeholder="Optional place"
            />

            <View className="gap-2">
              <Text className="text-[12px] font-semibold tracking-[0.8px] text-muted-foreground">
                WASHI STICKER
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {SCRAPBOOK_STICKERS.map((s) => (
                  <GlassPill
                    key={s.label}
                    active={addSticker === s.key}
                    accent={addSticker === s.key}
                    onPress={() => {
                      tick();
                      setAddSticker(s.key);
                    }}
                    className="min-h-[38px] px-3.5"
                  >
                    <Text className="text-[12.5px] font-medium text-foreground">{s.label}</Text>
                  </GlassPill>
                ))}
              </View>
            </View>

            {uploadPct !== null && addBusy ? (
              <Text className="text-center text-[13px] font-semibold text-rose" style={tabularNums}>
                Uploading to private R2... {Math.round(uploadPct)}%
              </Text>
            ) : null}

            {addErr ? (
              <GlassSheet className="p-3">
                <Text className="text-[13px] text-rose">{addErr}</Text>
              </GlassSheet>
            ) : null}

            <PrimaryAction
              label={addBusy ? "Saving Polaroid..." : "Save Polaroid"}
              disabled={addBusy || isRecording}
              onPress={handleSaveScrapbookItem}
            />
          </ScrollView>
        </View>
      </Modal>

      {/* POLAROID LONG-PRESS / ••• ACTION SHEET */}
      <Modal
        visible={Boolean(menuItem)}
        transparent
        animationType="slide"
        onRequestClose={() => setMenuItem(null)}
      >
        <View
          style={{
            flex: 1,
            justifyContent: "flex-end",
            backgroundColor: "rgba(27, 14, 34, 0.46)",
          }}
        >
          <View
            style={{
              backgroundColor: dark ? "#22102C" : "#FFF8F0",
              borderTopLeftRadius: 32,
              borderTopRightRadius: 32,
              padding: 20,
              paddingBottom: Math.max(28, insets.bottom + 20),
              gap: 10,
            }}
          >
            {menuItem ? (
              <>
                <View className="mb-1 flex-row items-center justify-between">
                  <Text className="flex-1 font-display text-[20px] text-foreground" numberOfLines={1}>
                    {menuItem.title}
                  </Text>
                  <GlassPill onPress={() => setMenuItem(null)} className="min-h-[38px] px-3.5">
                    <Text className="text-[13px] font-medium text-foreground">Close</Text>
                  </GlassPill>
                </View>

                {menuItem.canEdit ? (
                  <GlassPill
                    onPress={() => {
                      const target = menuItem;
                      setMenuItem(null);
                      setEditMode("caption");
                      setEditItem(target);
                      setEditTitle(target.title);
                      setEditCaption(target.caption);
                      setEditDateIso(target.dateIso);
                      setEditErr(null);
                    }}
                    className="min-h-[54px] justify-start px-5"
                  >
                    <Text className="text-[15px] font-semibold text-foreground">
                      Edit caption & title
                    </Text>
                  </GlassPill>
                ) : null}

                {menuItem.canEdit ? (
                  <GlassPill
                    onPress={() => {
                      const target = menuItem;
                      setMenuItem(null);
                      setEditMode("month");
                      setEditItem(target);
                      setEditTitle(target.title);
                      setEditCaption(target.caption);
                      setEditDateIso(target.dateIso);
                      setEditErr(null);
                    }}
                    className="min-h-[54px] justify-start px-5"
                  >
                    <Text className="text-[15px] font-semibold text-foreground">
                      Move to another month
                    </Text>
                  </GlassPill>
                ) : null}

                <GlassPill
                  onPress={() => handleShareToChat(menuItem)}
                  className="min-h-[54px] justify-start px-5"
                >
                  <Text className="text-[15px] font-semibold text-foreground">Share to Chat</Text>
                </GlassPill>

                <GlassPill
                  onPress={() => {
                    const mKey = menuItem.monthKey;
                    const ch = chapters.find((c) => c.monthKey === mKey);
                    setMenuItem(null);
                    if (ch) {
                      exportChapterPdf(mKey, [ch]);
                      setShowPrintPanel(true);
                    }
                  }}
                  className="min-h-[54px] justify-start px-5"
                >
                  <Text className="text-[15px] font-semibold text-foreground">
                    Print this page PDF ({formatMonthTitle(menuItem.monthKey)})
                  </Text>
                </GlassPill>

                {menuItem.canDelete ? (
                  <GlassPill
                    onPress={() => {
                      const target = menuItem;
                      setMenuItem(null);
                      setDeleteTarget(target);
                    }}
                    className="min-h-[54px] justify-start px-5"
                  >
                    <Text className="text-[15px] font-semibold text-rose">Delete Polaroid</Text>
                  </GlassPill>
                ) : null}
              </>
            ) : null}
          </View>
        </View>
      </Modal>

      {/* EDIT CAPTION OR MOVE MONTH MODAL */}
      <Modal
        visible={Boolean(editItem)}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!editBusy) setEditItem(null);
        }}
      >
        <View
          style={{
            flex: 1,
            justifyContent: "flex-end",
            backgroundColor: "rgba(27, 14, 34, 0.48)",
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
              <Text className="font-display text-[22px] text-foreground">
                {editMode === "month" ? "Move to another month" : "Edit Polaroid"}
              </Text>
              <GlassPill onPress={() => setEditItem(null)} className="min-h-[38px] px-3.5">
                <Text className="text-[13px] font-medium text-foreground">Cancel</Text>
              </GlassPill>
            </View>
            <DateSelectField
              label="CHAPTER DATE"
              value={editDateIso}
              onChange={setEditDateIso}
              placeholder="Pick date"
            />
            {editMode === "caption" ? (
              <>
                <SoftInput value={editTitle} onChangeText={setEditTitle} placeholder="Title" />
                <SoftInput
                  value={editCaption}
                  onChangeText={setEditCaption}
                  placeholder="Caption"
                  multiline
                  style={{ minHeight: 84, textAlignVertical: "top" }}
                />
              </>
            ) : null}
            {editErr ? <Text className="text-[13px] text-rose">{editErr}</Text> : null}
            <PrimaryAction
              label={editBusy ? "Saving..." : editMode === "month" ? "Move Polaroid" : "Save changes"}
              disabled={editBusy}
              onPress={handleSaveEdit}
            />
          </View>
        </View>
      </Modal>

      {/* CONFIRM DELETE MODAL */}
      <Modal
        visible={Boolean(deleteTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => setDeleteTarget(null)}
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
            <Text className="font-display text-[22px] text-foreground">Delete this Polaroid?</Text>
            <Text className="text-[14px] leading-6 text-muted-foreground">
              “{deleteTarget?.title}” will be removed from both your Scrapbook and Diary.
            </Text>
            <View className="flex-row gap-3 pt-1">
              <GlassPill onPress={() => setDeleteTarget(null)} className="flex-1 min-h-[48px]">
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
                  {deleteBusy ? "Removing..." : "Delete"}
                </Text>
              </GlassPill>
            </View>
          </GlassSheet>
        </View>
      </Modal>

      {/* FULL-SCREEN POLAROID LIGHTBOX */}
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
                <GlassPill onPress={() => setLightboxIdx(null)} className="min-h-[40px] px-4">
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
                      setLightboxIdx((lightboxIdx - 1 + photoItems.length) % photoItems.length);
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
    </PaperPage>
  );
}
