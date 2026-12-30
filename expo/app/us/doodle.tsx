import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { SymbolView } from "expo-symbols";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { DuskPhotoFrame, GlassPill, GlassSheet } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { AppBack, PageTitle, PairMark, PaperPage, PrimaryAction, QuietAction } from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { heartBurstHaptic, impact, success, tick } from "@/lib/haptics";
import { compressPhotoForUpload } from "@/lib/media/compressPhoto";
import { pickRawPhotoAsset } from "@/lib/media/pickMedia";
import { useR2UploadClient } from "@/lib/media/useR2UploadClient";
import { playSoundCue } from "@/lib/sound";
import { symbolProps } from "@/lib/symbols";
import { useAppColorScheme, useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";
import { useR2Urls } from "@/lib/useR2Urls";

interface Point {
  x: number;
  y: number;
}

interface LocalStroke {
  id: string;
  authorId: string;
  color: string;
  width: number;
  isEraser: boolean;
  points: Point[];
  sticker?: { emoji: string; x: number; y: number };
}

const BRUSH_SIZES = [
  { label: "Fine", width: 3 },
  { label: "Soft", width: 6 },
  { label: "Bold", width: 12 },
];

const STICKERS = ["♡", "✨", "🌸", "☕", "🌙"];

const PALETTE = ["#E86A92", "#F2A93B", "#6B3D5E", "#4E8A63", "#FF9E7A"];

function pointsToSvgPath(points: Point[], w: number, h: number): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    const p = points[0]!;
    return `M ${(p.x * w).toFixed(1)} ${(p.y * h).toFixed(1)} l 0.5 0.5`;
  }
  let d = `M ${(points[0]!.x * w).toFixed(1)} ${(points[0]!.y * h).toFixed(1)}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]!;
    const cur = points[i]!;
    const midX = ((prev.x + cur.x) / 2) * w;
    const midY = ((prev.y + cur.y) / 2) * h;
    d += ` Q ${(prev.x * w).toFixed(1)} ${(prev.y * h).toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = points[points.length - 1]!;
  d += ` L ${(last.x * w).toFixed(1)} ${(last.y * h).toFixed(1)}`;
  return d;
}

export default function DoodleTogetherScreen() {
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state, addMemory } = useDemo();

  const doodleData = useQuery(
    api.doodles.getActiveDoodle,
    isLive && live.spaceId ? { spaceId: live.spaceId } : "skip",
  );
  const ensureDoodle = useMutation(api.doodles.ensureActiveDoodle);
  const uploader = useR2UploadClient(live.spaceId);
  const addStrokeLive = useMutation(api.doodles.addStroke);
  const updateCursorLive = useMutation(api.doodles.updateCursor);
  const undoStrokeLive = useMutation(api.doodles.undoMyLastStroke);
  const requestClearLive = useMutation(api.doodles.requestClearDoodle);
  const invitePartnerLive = useMutation(api.doodles.invitePartnerToDoodle);
  const saveDoodleLive = useMutation(api.doodles.saveDoodleToDiaryAndMemories);

  const recentPhotos = usePaginatedQuery(
    api.memories.listMemories,
    isLive && live.spaceId ? { spaceId: live.spaceId } : "skip",
    { initialNumItems: 6 },
  );
  const bgUrls = useR2Urls(
    live.spaceId,
    useMemo(
      () => [
        doodleData?.doodle?.backgroundR2Key,
        ...recentPhotos.results.map((m) => m.thumbR2Key ?? m.r2Key),
      ],
      [doodleData?.doodle?.backgroundR2Key, recentPhotos.results],
    ),
  );

  const selfColor = isLive
    ? live.spaceData?.profile?.favoriteColor || "#E86A92"
    : state.profiles[state.viewer].favoriteColor || "#E86A92";
  const partnerName = isLive ? live.partnerName : state.viewer === "saee" ? "Manthan" : "Saee";

  const [brushColor, setBrushColor] = useState(selfColor);
  const [brushWidth, setBrushWidth] = useState(6);
  const [isEraser, setIsEraser] = useState(false);
  const [stickerMode, setStickerMode] = useState<string | null>(null);
  const [localStrokes, setLocalStrokes] = useState<LocalStroke[]>([]);
  const [pendingStrokes, setPendingStrokes] = useState<LocalStroke[]>([]);
  const [localBgKey, setLocalBgKey] = useState<string | null>(null);
  const [activeDraft, setActiveDraft] = useState<Point[]>([]);
  const [canvasLayout, setCanvasLayout] = useState({ width: 340, height: 340 });
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isDrawingRef = useRef(false);
  const lastCursorSentRef = useRef(0);
  const draftPointsRef = useRef<Point[]>([]);

  useEffect(() => {
    setBrushColor(selfColor);
  }, [selfColor]);

  useEffect(() => {
    if (isLive && live.spaceId && doodleData && !doodleData.doodle) {
      void ensureDoodle({ spaceId: live.spaceId }).catch(() => {});
    }
  }, [doodleData, ensureDoodle, isLive, live.spaceId]);

  const strokes: LocalStroke[] = useMemo(() => {
    if (isLive && doodleData?.strokes) {
      const liveRows: LocalStroke[] = doodleData.strokes.map((s) => ({
        id: s._id as string,
        authorId: s.authorId as string,
        color: s.color,
        width: s.width,
        isEraser: s.isEraser,
        points: s.points,
        sticker: s.sticker,
      }));
      return pendingStrokes.length > 0 ? [...liveRows, ...pendingStrokes] : liveRows;
    }
    return localStrokes;
  }, [doodleData?.strokes, isLive, localStrokes, pendingStrokes]);

  const normalizedPoint = (locationX: number, locationY: number): Point => ({
    x: Math.max(0, Math.min(1, locationX / Math.max(1, canvasLayout.width))),
    y: Math.max(0, Math.min(1, locationY / Math.max(1, canvasLayout.height))),
  });

  const emitCursor = (pt: Point, active: boolean) => {
    if (!isLive || !live.spaceId || !doodleData?.doodle?._id) return;
    const now = Date.now();
    if (active && now - lastCursorSentRef.current < 65) return;
    lastCursorSentRef.current = now;
    void updateCursorLive({
      spaceId: live.spaceId,
      doodleId: doodleData.doodle._id,
      x: pt.x,
      y: pt.y,
      active,
    }).catch(() => {});
  };

  const commitStroke = (pts: Point[], stickerEmoji?: string) => {
    const cleanColor = isEraser ? (dark ? "#26122F" : "#FFFBF6") : brushColor;
    if (isLive && live.spaceId) {
      const optId = `opt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      const optStroke: LocalStroke = {
        id: optId,
        authorId: (live.userId as string) ?? "me",
        color: cleanColor,
        width: isEraser ? Math.max(14, brushWidth * 2) : brushWidth,
        isEraser,
        points: stickerEmoji ? [] : pts,
        sticker: stickerEmoji && pts[0] ? { emoji: stickerEmoji, x: pts[0].x, y: pts[0].y } : undefined,
      };
      setPendingStrokes((prev) => [...prev, optStroke]);
      void addStrokeLive({
        spaceId: live.spaceId,
        doodleId: doodleData?.doodle?._id,
        color: cleanColor,
        width: optStroke.width,
        isEraser,
        points: optStroke.points,
        sticker: optStroke.sticker,
      })
        .finally(() => {
          setPendingStrokes((prev) => prev.filter((s) => s.id !== optId));
        })
        .catch(() => {});
    } else {
      setLocalStrokes((prev) => [
        ...prev,
        {
          id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          authorId: state.viewer,
          color: cleanColor,
          width: isEraser ? Math.max(14, brushWidth * 2) : brushWidth,
          isEraser,
          points: stickerEmoji ? [] : pts,
          sticker: stickerEmoji && pts[0] ? { emoji: stickerEmoji, x: pts[0].x, y: pts[0].y } : undefined,
        },
      ]);
    }
  };

  const handleUndo = () => {
    tick();
    if (isLive && live.spaceId && doodleData?.doodle?._id) {
      void undoStrokeLive({
        spaceId: live.spaceId,
        doodleId: doodleData.doodle._id,
      }).catch(() => {});
      return;
    }
    setLocalStrokes((prev) => {
      const idx = [...prev].reverse().findIndex((s) => s.authorId === state.viewer);
      if (idx === -1) return prev;
      const targetIdx = prev.length - 1 - idx;
      return prev.filter((_, i) => i !== targetIdx);
    });
  };

  const handleClear = () => {
    impact();
    if (isLive && live.spaceId && doodleData?.doodle?._id) {
      void requestClearLive({
        spaceId: live.spaceId,
        doodleId: doodleData.doodle._id,
      }).then((res) => {
        if (res.waitingForPartner) {
          setStatusNote(`Waiting for ${partnerName} to also confirm Clear.`);
        } else {
          setStatusNote("Canvas cleared gently.");
          setTimeout(() => setStatusNote(null), 2000);
        }
      });
      return;
    }
    setLocalStrokes([]);
    setStatusNote("Canvas cleared.");
    setTimeout(() => setStatusNote(null), 1800);
  };

  const handleInvite = () => {
    heartBurstHaptic();
    playSoundCue("petal");
    if (isLive && live.spaceId) {
      void invitePartnerLive({ spaceId: live.spaceId }).then(() => {
        setStatusNote(`Invited ${partnerName} to doodle with you ♡`);
        setTimeout(() => setStatusNote(null), 2600);
      });
    } else {
      setStatusNote(`${partnerName} pinged: "Join our doodle canvas ♡"`);
      setTimeout(() => setStatusNote(null), 2400);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    success();
    playSoundCue("success");
    try {
      if (isLive && live.spaceId && doodleData?.doodle?._id) {
        await saveDoodleLive({
          spaceId: live.spaceId,
          doodleId: doodleData.doodle._id,
        });
        await ensureDoodle({ spaceId: live.spaceId });
        setStatusNote("Saved to Memories, Our Diary & Chat ♡");
      } else {
        addMemory({
          title: "Doodle together",
          caption: `Shared canvas · ${strokes.length} strokes`,
          collection: "Our Doodles",
          imageKey: "memory",
        });
        setLocalStrokes([]);
        setStatusNote("Saved to Memories & Diary preview ♡");
      }
      setTimeout(() => setStatusNote(null), 3000);
    } finally {
      setSaving(false);
    }
  };

  const activeBgR2 = doodleData?.doodle?.backgroundR2Key;
  const bgUrl = localBgKey || (activeBgR2 ? bgUrls[activeBgR2] : undefined);
  const partnerCursor = isLive ? doodleData?.partnerCursor : null;

  const handlePickDoodleBackground = async () => {
    tick();
    try {
      const raw = await pickRawPhotoAsset(false);
      if (!raw) return;
      setLocalBgKey(raw.uri);
      setStatusNote("Preparing photo backdrop...");
      const keepOrig = Boolean(live.spaceData?.preferences?.keepOriginalQuality);
      const prepared = await compressPhotoForUpload({
        uri: raw.uri,
        width: raw.width,
        height: raw.height,
        keepOriginalQuality: keepOrig,
      });
      setLocalBgKey(prepared.uri);
      if (isLive && live.spaceId) {
        setStatusNote("Uploading backdrop...");
        const up = await uploader.uploadPhoto(prepared, "Doodle backdrop", (p) =>
          setStatusNote(`Uploading backdrop... ${Math.round(p * 100)}%`),
        );
        await ensureDoodle({ spaceId: live.spaceId, backgroundR2Key: up.r2Key });
        setStatusNote("Backdrop updated for both of you ♡");
      } else {
        setStatusNote("Photo backdrop ready on canvas ♡");
      }
      setTimeout(() => setStatusNote(null), 2200);
    } catch (e) {
      setStatusNote(e instanceof Error ? e.message : "Could not upload photo backdrop.");
    }
  };

  return (
    <PaperPage tone="warm">
      <AppBack />
      <PageTitle
        eyebrow="Live two-person canvas"
        title="Doodle together"
        detail={doodleData?.doodle?.prompt || "Draw simultaneously, leave handwritten notes, and save to Memories & Diary."}
      />

      {/* Invite & Live Presence Strip */}
      <View className="mb-3 flex-row items-center justify-between gap-2">
        <QuietAction
          label={`Invite ${partnerName}`}
          icon="sparkles"
          onPress={handleInvite}
        />
        <View className="flex-row gap-2">
          <GlassPill onPress={handleUndo} className="min-h-[38px] px-3 py-1">
            <Text className="text-[12.5px] font-semibold text-foreground">Undo mine</Text>
          </GlassPill>
          <GlassPill onPress={handleClear} className="min-h-[38px] px-3 py-1">
            <Text className="text-[12.5px] font-semibold text-rose">
              {doodleData?.clearWaitingForPartner
                ? `Confirm Clear`
                : doodleData?.iRequestedClear
                  ? "Waiting..."
                  : "Clear"}
            </Text>
          </GlassPill>
        </View>
      </View>

      {statusNote ? (
        <GlassSheet variant="accent" className="mb-3 px-4 py-2.5" style={{ borderRadius: 18 }}>
          <Text className="text-[13px] font-medium text-foreground">{statusNote}</Text>
        </GlassSheet>
      ) : null}

      {/* Drawing Canvas */}
      <GlassSheet hero variant="elevated" className="mb-4 overflow-hidden p-0" style={{ padding: 0, borderRadius: 28 }}>
        <View
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            if (width > 0 && height > 0) setCanvasLayout({ width, height });
          }}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={(e) => {
            const pt = normalizedPoint(e.nativeEvent.locationX, e.nativeEvent.locationY);
            if (stickerMode) {
              tick();
              commitStroke([pt], stickerMode);
              return;
            }
            isDrawingRef.current = true;
            draftPointsRef.current = [pt];
            setActiveDraft([pt]);
            emitCursor(pt, true);
          }}
          onResponderMove={(e) => {
            if (!isDrawingRef.current || stickerMode) return;
            const pt = normalizedPoint(e.nativeEvent.locationX, e.nativeEvent.locationY);
            const prev = draftPointsRef.current[draftPointsRef.current.length - 1];
            if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 0.008) return;
            const next = [...draftPointsRef.current, pt].slice(-120);
            draftPointsRef.current = next;
            setActiveDraft(next);
            emitCursor(pt, true);
          }}
          onResponderRelease={() => {
            if (!isDrawingRef.current) return;
            isDrawingRef.current = false;
            const pts = draftPointsRef.current;
            draftPointsRef.current = [];
            setActiveDraft([]);
            if (pts.length > 0) {
              emitCursor(pts[pts.length - 1]!, false);
              commitStroke(pts);
            }
          }}
          style={{
            width: "100%",
            aspectRatio: 1,
            backgroundColor: dark ? "#26122F" : "#FFFBF6",
            position: "relative",
          }}
        >
          {bgUrl ? (
            <DuskPhotoFrame
              source={{ uri: bgUrl }}
              style={[StyleSheet.absoluteFill, { opacity: 0.36 }]}
            />
          ) : null}

          <Svg width={canvasLayout.width} height={canvasLayout.height} style={StyleSheet.absoluteFill}>
            {strokes.map((st) =>
              st.points.length > 0 ? (
                <Path
                  key={st.id}
                  d={pointsToSvgPath(st.points, canvasLayout.width, canvasLayout.height)}
                  stroke={st.color}
                  strokeWidth={st.width}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              ) : null,
            )}
            {activeDraft.length > 0 ? (
              <Path
                d={pointsToSvgPath(activeDraft, canvasLayout.width, canvasLayout.height)}
                stroke={isEraser ? (dark ? "#26122F" : "#FFFBF6") : brushColor}
                strokeWidth={isEraser ? Math.max(14, brushWidth * 2) : brushWidth}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            ) : null}
          </Svg>

          {/* Sticker overlays */}
          {strokes.map((st) =>
            st.sticker ? (
              <Text
                key={`stk-${st.id}`}
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: st.sticker.x * canvasLayout.width - 14,
                  top: st.sticker.y * canvasLayout.height - 16,
                  fontSize: 26,
                }}
              >
                {st.sticker.emoji}
              </Text>
            ) : null,
          )}

          {/* Partner Live Cursor Dot */}
          {partnerCursor ? (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: partnerCursor.x * canvasLayout.width - 12,
                top: partnerCursor.y * canvasLayout.height - 12,
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
              }}
            >
              <View
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 7,
                  backgroundColor: colors.rose,
                  borderWidth: 2,
                  borderColor: "#FFFFFF",
                }}
              />
              <View className="rounded-full bg-white/90 px-2 py-0.5">
                <Text className="text-[10px] font-semibold text-[#3D1E3A]">{partnerName}</Text>
              </View>
            </View>
          ) : null}

          {strokes.length === 0 && activeDraft.length === 0 ? (
            <View pointerEvents="none" className="flex-1 items-center justify-center px-6">
              <PairMark size={40} />
              <Text className="mt-2 text-center text-[13.5px] text-muted-foreground">
                Touch anywhere to start drawing together
              </Text>
            </View>
          ) : null}
        </View>
      </GlassSheet>

      {/* Brush Tools */}
      <GlassSheet className="mb-4 gap-3.5 p-4">
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-2">
            {PALETTE.map((hex) => {
              const selected = !isEraser && !stickerMode && brushColor.toLowerCase() === hex.toLowerCase();
              return (
                <Pressable
                  key={hex}
                  onPress={() => {
                    tick();
                    setIsEraser(false);
                    setStickerMode(null);
                    setBrushColor(hex);
                  }}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    backgroundColor: hex,
                    borderWidth: selected ? 3 : 1.5,
                    borderColor: selected ? colors.foreground : "#FFFFFF",
                  }}
                />
              );
            })}
          </View>

          <GlassPill
            active={isEraser}
            accent={isEraser}
            onPress={() => {
              setStickerMode(null);
              setIsEraser((v) => !v);
            }}
            className="min-h-[34px] px-3 py-1"
          >
            <SymbolView {...symbolProps("eraser")} size={14} tintColor={colors.foreground} />
            <Text className="text-[12px] font-semibold text-foreground">Eraser</Text>
          </GlassPill>
        </View>

        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <View className="flex-row gap-1.5">
            {BRUSH_SIZES.map((b) => {
              const active = !isEraser && !stickerMode && brushWidth === b.width;
              return (
                <GlassPill
                  key={b.label}
                  active={active}
                  accent={active}
                  onPress={() => {
                    setIsEraser(false);
                    setStickerMode(null);
                    setBrushWidth(b.width);
                  }}
                  className="min-h-[32px] px-3 py-1"
                >
                  <Text className="text-[12px] text-foreground">{b.label}</Text>
                </GlassPill>
              );
            })}
          </View>

          <View className="flex-row gap-1.5">
            {STICKERS.map((emoji) => (
              <GlassPill
                key={emoji}
                active={stickerMode === emoji}
                accent={stickerMode === emoji}
                onPress={() => setStickerMode(stickerMode === emoji ? null : emoji)}
                className="min-h-[32px] px-2.5 py-1"
              >
                <Text className="text-[15px]">{emoji}</Text>
              </GlassPill>
            ))}
          </View>
        </View>

        {/* Optional Photo Backdrop Picker */}
        <View className="gap-1.5">
          <Text className="text-[11px] font-semibold tracking-[1px] text-muted-foreground">
            OPTIONAL PHOTO BACKDROP
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            <GlassPill
              active={!activeBgR2 && !localBgKey}
              onPress={() => {
                setLocalBgKey(null);
                if (isLive && live.spaceId) {
                  void ensureDoodle({ spaceId: live.spaceId, backgroundR2Key: undefined });
                }
              }}
              className="h-11 px-3"
            >
              <Text className="text-[12px] text-foreground">Cream Paper</Text>
            </GlassPill>
            <GlassPill
              accent
              onPress={() => void handlePickDoodleBackground()}
              className="h-11 px-3.5"
            >
              <SymbolView {...symbolProps("photo")} size={14} tintColor={colors.rose} />
              <Text className="text-[12px] font-semibold text-foreground">Choose photo</Text>
            </GlassPill>
            {isLive
              ? recentPhotos.results
                  .filter((m) => m.thumbR2Key || m.r2Key)
                  .map((m) => {
                    const key = m.thumbR2Key ?? m.r2Key;
                    const uri = key ? bgUrls[key] : undefined;
                    if (!uri || !key) return null;
                    return (
                      <Pressable
                        key={m._id}
                        onPress={() => {
                          tick();
                          setLocalBgKey(null);
                          if (live.spaceId) {
                            void ensureDoodle({ spaceId: live.spaceId, backgroundR2Key: key });
                          }
                        }}
                        className="overflow-hidden rounded-[12px]"
                        style={{ width: 44, height: 44, borderWidth: 1, borderColor: "#FFFFFF" }}
                      >
                        <DuskPhotoFrame source={{ uri }} style={{ width: 44, height: 44 }} />
                      </Pressable>
                    );
                  })
              : null}
          </ScrollView>
        </View>
      </GlassSheet>

      <PrimaryAction
        label={saving ? "Saving to Memories & Diary..." : "Save doodle to Memories & Diary"}
        disabled={saving || strokes.length === 0}
        onPress={() => void handleSave()}
      />
    </PaperPage>
  );
}
