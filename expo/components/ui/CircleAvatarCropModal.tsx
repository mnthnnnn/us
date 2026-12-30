import { Image } from "expo-image";
import { SymbolView } from "expo-symbols";
import { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";

import { GlassPill } from "@/components/ui/LiquidGlass";
import { PrimaryAction, QuietAction } from "@/features/shared";
import { impact, tick } from "@/lib/haptics";
import { compressPhotoForUpload, type PreparedPhoto } from "@/lib/media/compressPhoto";
import type { RawPickedPhoto } from "@/lib/media/pickMedia";
import { symbolProps } from "@/lib/symbols";
import { useAppColorScheme, useThemeColors } from "@/lib/theme";

const CROP_VIEW_SIZE = 248;

interface CircleAvatarCropModalProps {
  visible: boolean;
  rawPhoto: RawPickedPhoto | null;
  keepOriginalQuality?: boolean;
  tintColor?: string;
  onCancel: () => void;
  onConfirm: (prepared: PreparedPhoto) => void;
}

export function CircleAvatarCropModal({
  visible,
  rawPhoto,
  keepOriginalQuality = false,
  tintColor,
  onCancel,
  onConfirm,
}: CircleAvatarCropModalProps) {
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragOrigin, setDragOrigin] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setDragOrigin({ x: 0, y: 0 });
    setBusy(false);
    setErrorMsg(null);
  }, [visible, rawPhoto?.uri]);

  const natW = Math.max(1, rawPhoto?.width ?? 1);
  const natH = Math.max(1, rawPhoto?.height ?? 1);
  const baseScale = Math.max(CROP_VIEW_SIZE / natW, CROP_VIEW_SIZE / natH);
  const dispW = natW * baseScale * zoom;
  const dispH = natH * baseScale * zoom;
  const maxOffX = Math.max(0, (dispW - CROP_VIEW_SIZE) / 2);
  const maxOffY = Math.max(0, (dispH - CROP_VIEW_SIZE) / 2);

  const clampOffset = (x: number, y: number) => ({
    x: Math.max(-maxOffX, Math.min(maxOffX, x)),
    y: Math.max(-maxOffY, Math.min(maxOffY, y)),
  });

  const panGesture = Gesture.Pan()
    .onStart(() => {
      runOnJS(setDragOrigin)(offset);
    })
    .onUpdate((e) => {
      runOnJS(setOffset)(clampOffset(dragOrigin.x + e.translationX, dragOrigin.y + e.translationY));
    });

  const updateZoom = (nextZoom: number) => {
    tick();
    const clampedZ = Math.max(1, Math.min(2.6, Number(nextZoom.toFixed(2))));
    const nextDispW = natW * baseScale * clampedZ;
    const nextDispH = natH * baseScale * clampedZ;
    const nextMaxX = Math.max(0, (nextDispW - CROP_VIEW_SIZE) / 2);
    const nextMaxY = Math.max(0, (nextDispH - CROP_VIEW_SIZE) / 2);
    setZoom(clampedZ);
    setOffset((prev) => ({
      x: Math.max(-nextMaxX, Math.min(nextMaxX, prev.x)),
      y: Math.max(-nextMaxY, Math.min(nextMaxY, prev.y)),
    }));
  };

  const handleConfirm = async () => {
    if (!rawPhoto || busy) return;
    impact();
    setBusy(true);
    setErrorMsg(null);
    try {
      const totalScale = baseScale * zoom;
      const viewLeft = (dispW - CROP_VIEW_SIZE) / 2 - offset.x;
      const viewTop = (dispH - CROP_VIEW_SIZE) / 2 - offset.y;
      const cropW = Math.min(natW, Math.max(2, CROP_VIEW_SIZE / totalScale));
      const cropH = Math.min(natH, Math.max(2, CROP_VIEW_SIZE / totalScale));
      const originX = Math.max(0, Math.min(natW - cropW, viewLeft / totalScale));
      const originY = Math.max(0, Math.min(natH - cropH, viewTop / totalScale));

      const prepared = await compressPhotoForUpload({
        uri: rawPhoto.uri,
        width: natW,
        height: natH,
        crop: { originX, originY, width: cropW, height: cropH },
        keepOriginalQuality,
      });
      onConfirm(prepared);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Could not crop selected photo.");
    } finally {
      setBusy(false);
    }
  };

  const clamped = clampOffset(offset.x, offset.y);

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onCancel}>
      <View
        className="flex-1 items-center justify-center px-5"
        style={{ backgroundColor: "rgba(27,12,32,0.72)" }}
      >
        <View
          className="w-full max-w-[390px] items-center gap-4 p-6"
          style={{
            borderRadius: 32,
            backgroundColor: dark ? "#23102C" : "#FFF8F0",
            borderWidth: 1,
            borderColor: dark ? "rgba(255,255,255,0.18)" : "#FFFFFF",
            shadowColor: "#1B0C20",
            shadowOpacity: 0.28,
            shadowRadius: 28,
            shadowOffset: { width: 0, height: 14 },
          }}
        >
          <View className="w-full flex-row items-center justify-between">
            <View>
              <Text className="text-[11px] font-semibold tracking-[1.2px] text-rose">
                PROFILE FRAME
              </Text>
              <Text className="font-display text-[22px] text-foreground">
                Center your photo
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel crop"
              onPress={onCancel}
              className="h-9 w-9 items-center justify-center rounded-full bg-white/70"
            >
              <SymbolView {...symbolProps("xmark")} size={14} tintColor={colors.foreground} />
            </Pressable>
          </View>

          <GestureDetector gesture={panGesture}>
            <View
              style={{
                width: CROP_VIEW_SIZE,
                height: CROP_VIEW_SIZE,
                borderRadius: CROP_VIEW_SIZE / 2,
                overflow: "hidden",
                borderWidth: 3,
                borderColor: tintColor || colors.rose,
                backgroundColor: colors.card,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {rawPhoto ? (
                <Image
                  source={{ uri: rawPhoto.uri }}
                  contentFit="cover"
                  style={{
                    width: dispW,
                    height: dispH,
                    transform: [{ translateX: clamped.x }, { translateY: clamped.y }],
                  }}
                />
              ) : null}
              <View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  {
                    borderRadius: CROP_VIEW_SIZE / 2,
                    borderWidth: 1.5,
                    borderColor: "rgba(255,255,255,0.75)",
                  },
                ]}
              />
            </View>
          </GestureDetector>

          <Text className="text-center text-[12.5px] text-muted-foreground">
            Drag to adjust inside the circle · super-compressed clearly before upload
          </Text>

          <View className="flex-row items-center gap-2.5">
            <GlassPill onPress={() => updateZoom(zoom - 0.25)} className="px-3.5 py-2">
              <Text className="text-[14px] font-semibold text-foreground">−</Text>
            </GlassPill>
            <Text className="min-w-[54px] text-center text-[13px] font-semibold text-foreground">
              {zoom.toFixed(1)}×
            </Text>
            <GlassPill onPress={() => updateZoom(zoom + 0.25)} className="px-3.5 py-2">
              <Text className="text-[14px] font-semibold text-foreground">+</Text>
            </GlassPill>
            <QuietAction
              label="Reset"
              onPress={() => {
                tick();
                setZoom(1);
                setOffset({ x: 0, y: 0 });
              }}
            />
          </View>

          {errorMsg ? (
            <Text className="text-center text-[13px] text-destructive">{errorMsg}</Text>
          ) : null}

          <View className="w-full gap-2.5 pt-1">
            <PrimaryAction
              label={busy ? "Preparing photo..." : "Use this photo"}
              disabled={busy || !rawPhoto}
              onPress={() => void handleConfirm()}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}
