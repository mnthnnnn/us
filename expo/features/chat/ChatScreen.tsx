import { BlurView } from "expo-blur";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { useQuery } from "convex/react";
import { LinearGradient } from "expo-linear-gradient";
import { usePathname, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import {
  memo,
  type ComponentRef,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AppState,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTabBarClearance } from "@/components/floating-tab-bar";
import {
  DuskBackdrop,
  DuskPhotoFrame,
  GlassAvatarRing,
  GlassIconButton,
  GlassPill,
  GlassSheet,
  HeartBurstOverlay,
  SpringPressable,
} from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { usePreviewPhotoUri } from "@/features/local-preview-media";
import { type ChatMessageItem, type ChatReaction, type PresenceOption } from "@/features/sample-data";
import {
  EmptyInvitation,
  QuietAction,
  SoftDot,
  SoftInput,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { heartBurstHaptic, impact, success, tick } from "@/lib/haptics";
import { playSoundCue } from "@/lib/sound";
import { pickAndCompressPhoto, pickDocumentForUpload } from "@/lib/media/pickMedia";
import { useR2UploadClient } from "@/lib/media/useR2UploadClient";
import {
  startVoiceRecording,
  type ActiveVoiceRecorder,
  type RecordedVoiceNote,
} from "@/lib/media/voiceNote";
import {
  enqueueOfflineChatMessage,
  loadOfflineChatQueue,
  removeOfflineChatMessage,
  type QueuedChatItem,
} from "@/lib/offlineChatQueue";
import { symbolProps } from "@/lib/symbols";
import { reportTabScroll, setTabBarHidden } from "@/lib/tab-scroll";
import { gradients, tabularNums, useAppColorScheme, useThemeColors } from "@/lib/theme";
import { useLiveChat, useLiveUs } from "@/lib/useLiveUs";
import { primeR2Url, useR2Urls } from "@/lib/useR2Urls";
import { useSpaceAvatars, type AvatarImageSource } from "@/lib/useSpaceAvatars";

const SPEEDS = ["1x", "1.5x", "2x"] as const;
const CHAT_REACTION_OPTIONS = ["❤️", "😂", "🥹", "😍", "🙏", "👍"] as const;

function toReactionEmoji(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value === "Warmth") return "❤️";
  if (value === "Smile") return "😊";
  if (value === "Held close") return "🥹";
  return value;
}

type ReactionBadge = { emoji: string; count: number };

type LiveDisplayMsg = ChatMessageItem & {
  r2Key?: string;
  thumbR2Key?: string;
  replyPreviewText?: string;
  myReaction?: string | null;
  reactionBadges?: ReactionBadge[];
};

type BubbleProps = {
  msg: LiveDisplayMsg;
  mine: boolean;
  partnerName: string;
  partnerAvatarSrc: AvatarImageSource | null;
  quotedAuthor: string;
  quotedBody: string | null;
  liveImgUri?: string;
  voiceUrl?: string;
  playing: boolean;
  speedLabel: string;
  resolvedStatusLabel: "Queued" | "Sent" | "Delivered" | "Seen" | null;
  burstKey: number;
  myFavoriteColor?: string;
  dark: boolean;
  isLive: boolean;
  onPressBubble: (msg: LiveDisplayMsg, liveImgUri?: string) => void;
  onLongPressBubble: (msg: LiveDisplayMsg) => void;
  onQuickHeart: (msg: LiveDisplayMsg) => void;
  onPlayVoice: (msg: LiveDisplayMsg, voiceUrl?: string) => void;
  onCycleSpeed: () => void;
  onOpenCallHistory: () => void;
};

const ChatMessageBubble = memo(function ChatMessageBubble({
  msg,
  mine,
  partnerName,
  partnerAvatarSrc,
  quotedAuthor,
  quotedBody,
  liveImgUri,
  voiceUrl,
  playing,
  speedLabel,
  resolvedStatusLabel,
  burstKey,
  myFavoriteColor,
  dark,
  isLive,
  onPressBubble,
  onLongPressBubble,
  onQuickHeart,
  onPlayVoice,
  onCycleSpeed,
  onOpenCallHistory,
}: BubbleProps) {
  const colors = useThemeColors();

  if (msg.type === "call_event") {
    return (
      <Pressable
        onPress={onOpenCallHistory}
        className="flex-row items-center gap-2 self-center rounded-full px-4 py-1.5"
        style={{
          backgroundColor: dark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.84)",
          borderWidth: 1,
          borderColor: dark ? "rgba(255,255,255,0.14)" : "#FFFFFF",
        }}
      >
        <SymbolView {...symbolProps("phone.fill")} size={12} tintColor={colors.rose} />
        <Text className="text-[12px] font-medium text-muted-foreground" style={tabularNums}>
          {msg.body} · {msg.timeLabel}
        </Text>
      </Pressable>
    );
  }

  const isPhotoOnly = msg.type === "photo" && !msg.deletedForBoth;

  return (
    <View className={`max-w-[86%] ${mine ? "self-end" : "self-start"}`}>
      <View
        className={`max-w-full flex-row items-end gap-1.5 ${
          mine ? "flex-row-reverse" : "flex-row"
        }`}
      >
        {!mine ? (
          <GlassAvatarRing
            size={22}
            imageSource={partnerAvatarSrc}
            fallbackInitial={partnerName.slice(0, 1)}
            active={false}
          />
        ) : null}
        <Pressable
          onLongPress={() => onLongPressBubble(msg)}
          onPress={() => onPressBubble(msg, liveImgUri)}
          className="shrink overflow-hidden"
          style={{
            flexShrink: 1,
            borderRadius: 16,
            borderCurve: "continuous",
            paddingHorizontal: isPhotoOnly ? 0 : 11,
            paddingVertical: isPhotoOnly ? 0 : 6.5,
            backgroundColor: mine
              ? undefined
              : dark
                ? "rgba(44, 19, 56, 0.88)"
                : "rgba(255, 255, 255, 0.90)",
            borderWidth: 1,
            borderColor: mine
              ? "rgba(255, 255, 255, 0.42)"
              : dark
                ? "rgba(255, 255, 255, 0.14)"
                : "rgba(255, 255, 255, 0.96)",
            ...(Platform.OS === "web"
              ? ({
                  boxShadow: mine
                    ? "0 6px 18px rgba(232, 106, 146, 0.24)"
                    : dark
                      ? "0 4px 14px rgba(8, 2, 14, 0.30)"
                      : "0 6px 16px rgba(61, 30, 58, 0.06)",
                } as object)
              : null),
          }}
        >
          {mine && !isPhotoOnly ? (
            <LinearGradient
              colors={[myFavoriteColor || "#E86A92", "#FF9E7A"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          ) : null}

          {quotedBody ? (
            <View
              className="mb-2 rounded-control px-3 py-1.5"
              style={{
                backgroundColor: mine
                  ? "rgba(255,255,255,0.22)"
                  : dark
                    ? "rgba(255,255,255,0.08)"
                    : "rgba(255,217,226,0.45)",
              }}
            >
              <Text
                numberOfLines={1}
                className={`text-[12px] ${mine ? "text-white" : "text-muted-foreground"}`}
              >
                {quotedAuthor ? `${quotedAuthor}: ` : ""}
                {quotedBody}
              </Text>
            </View>
          ) : null}

          {msg.deletedForBoth ? (
            <Text className={`text-[14px] italic ${mine ? "text-white/80" : "text-muted-foreground"}`}>
              Message deleted
            </Text>
          ) : (
            <>
              {msg.type === "photo" ? (
                <View
                  style={{
                    width: 248,
                    height: 186,
                    backgroundColor: dark ? "#281332" : "#F6E5DA",
                  }}
                >
                  {liveImgUri || !isLive ? (
                    <DuskPhotoFrame
                      source={liveImgUri ? { uri: liveImgUri } : null}
                      previewKey={msg.imageKey ?? "memory"}
                      style={StyleSheet.absoluteFill}
                    />
                  ) : null}
                  <LinearGradient
                    colors={["transparent", "rgba(22,10,30,0.72)"]}
                    style={{
                      position: "absolute",
                      left: 0,
                      right: 0,
                      bottom: 0,
                      height: 68,
                    }}
                  />
                  <View className="mt-auto px-3.5 pb-2.5">
                    {msg.body ? (
                      <Text className="text-[13.5px] font-medium text-white">{msg.body}</Text>
                    ) : null}
                    <Text className="text-[10.5px] font-medium text-white/90" style={tabularNums}>
                      {msg.timeLabel}
                      {resolvedStatusLabel
                        ? ` · ${
                            resolvedStatusLabel === "Seen"
                              ? "✓✓ Seen"
                              : resolvedStatusLabel === "Delivered"
                                ? "✓ Delivered"
                                : resolvedStatusLabel === "Sent"
                                  ? "✓ Sent"
                                  : resolvedStatusLabel
                          }`
                        : ""}
                    </Text>
                  </View>
                </View>
              ) : null}

              {msg.type === "file" ? (
                <View className="mb-1.5 flex-row items-center gap-2.5 rounded-control bg-black/10 px-3 py-2">
                  <SymbolView
                    {...symbolProps("doc.text.fill")}
                    size={18}
                    tintColor={mine ? "#FFFFFF" : colors.rose}
                  />
                  <View>
                    <Text className={`text-[14px] font-medium ${mine ? "text-white" : "text-foreground"}`}>
                      {msg.fileName ?? msg.body ?? "Shared document"}
                    </Text>
                    <Text className={`text-[11px] ${mine ? "text-white/80" : "text-muted-foreground"}`}>
                      {msg.fileSize ?? "Private file"}
                    </Text>
                  </View>
                </View>
              ) : null}

              {msg.type === "voice" ? (
                <View className="mb-1 flex-row items-center gap-3">
                  <Pressable
                    onPress={() => onPlayVoice(msg, voiceUrl)}
                    className="h-9 w-9 items-center justify-center rounded-full"
                    style={{
                      backgroundColor: mine ? "rgba(255,255,255,0.24)" : "rgba(232,106,146,0.16)",
                    }}
                  >
                    <SymbolView
                      {...symbolProps(playing ? "pause.fill" : "play.fill")}
                      size={15}
                      tintColor={mine ? "#FFFFFF" : colors.rose}
                    />
                  </Pressable>
                  <View className="flex-row items-center gap-1">
                    {[10, 18, 14, 22, 16, 12, 20, 13, 17].map((h, i) => (
                      <View
                        key={i}
                        style={{
                          width: 3,
                          height: h,
                          borderRadius: 2,
                          backgroundColor: mine ? "#FFFFFF" : colors.rose,
                          opacity: playing ? 1 : 0.72,
                        }}
                      />
                    ))}
                  </View>
                  <Pressable
                    onPress={onCycleSpeed}
                    className="rounded-full px-2 py-0.5"
                    style={{
                      backgroundColor: mine ? "rgba(255,255,255,0.24)" : "rgba(232,106,146,0.14)",
                    }}
                  >
                    <Text className={`text-[11px] font-semibold ${mine ? "text-white" : "text-foreground"}`}>
                      {speedLabel}
                    </Text>
                  </Pressable>
                  <Text
                    className={`text-[12px] ${mine ? "text-white/85" : "text-muted-foreground"}`}
                    style={tabularNums}
                  >
                    0:{String(msg.voiceDurationSec ?? 18).padStart(2, "0")}
                  </Text>
                </View>
              ) : null}

              {msg.richCard ? (
                <View
                  className="mb-1.5 rounded-control p-3"
                  style={{
                    backgroundColor: mine
                      ? "rgba(255,255,255,0.20)"
                      : dark
                        ? "rgba(255,255,255,0.08)"
                        : "rgba(255,217,226,0.38)",
                    borderWidth: 1,
                    borderColor: "rgba(255,255,255,0.24)",
                  }}
                >
                  <Text
                    className={`text-[10.5px] font-semibold tracking-[1.2px] ${
                      mine ? "text-white/90" : "text-rose"
                    }`}
                  >
                    {msg.richCard.kind.toUpperCase()} CARD
                  </Text>
                  <Text className={`font-display text-[17px] ${mine ? "text-white" : "text-foreground"}`}>
                    {msg.richCard.title}
                  </Text>
                  <Text className={`text-[12px] ${mine ? "text-white/80" : "text-muted-foreground"}`}>
                    {msg.richCard.subtitle}
                  </Text>
                </View>
              ) : null}

              {msg.body && msg.type !== "voice" && !isPhotoOnly ? (
                <Text className={`text-[14.5px] leading-[19.5px] ${mine ? "text-white" : "text-foreground"}`}>
                  {msg.body}
                </Text>
              ) : null}
            </>
          )}

          {!isPhotoOnly ? (
            <View className="mt-0.5 flex-row items-center justify-end gap-1.5">
              {msg.pinned ? (
                <Text className={`text-[10px] ${mine ? "text-white/85" : "text-rose"}`}>Pinned</Text>
              ) : null}
              {msg.edited ? (
                <Text className={`text-[10px] ${mine ? "text-white/75" : "text-muted-foreground"}`}>
                  Edited
                </Text>
              ) : null}
              <Text
                className={`text-[10px] font-medium ${
                  mine
                    ? resolvedStatusLabel === "Seen"
                      ? "text-white"
                      : "text-white/85"
                    : "text-muted-foreground"
                }`}
                style={tabularNums}
              >
                {msg.timeLabel}
                {resolvedStatusLabel
                  ? ` · ${
                      resolvedStatusLabel === "Seen"
                        ? "✓✓ Seen"
                        : resolvedStatusLabel === "Delivered"
                          ? "✓ Delivered"
                          : resolvedStatusLabel === "Sent"
                            ? "✓ Sent"
                            : resolvedStatusLabel
                    }`
                  : ""}
              </Text>
            </View>
          ) : null}

          <HeartBurstOverlay triggerKey={burstKey} />
        </Pressable>
      </View>

      {msg.reactionBadges && msg.reactionBadges.length > 0 ? (
        <SpringPressable
          accessibilityLabel="Toggle message reaction"
          onPress={() => onQuickHeart(msg)}
          pressScale={0.86}
          haptic={false}
          containerStyle={{
            alignSelf: mine ? "flex-end" : "flex-start",
            marginTop: -10,
            marginRight: mine ? 10 : 0,
            marginLeft: mine ? 0 : 32,
            zIndex: 6,
          }}
          className="flex-row items-center gap-1 rounded-full px-2 py-0.5"
          style={{
            backgroundColor: dark ? "rgba(44, 23, 58, 0.96)" : "rgba(255, 255, 255, 0.96)",
            borderWidth: 1,
            borderColor: dark ? "rgba(255, 224, 236, 0.20)" : "rgba(240, 220, 224, 0.95)",
            ...(Platform.OS === "web"
              ? ({
                  boxShadow: dark
                    ? "0 3px 10px rgba(8, 2, 14, 0.42)"
                    : "0 3px 10px rgba(61, 30, 58, 0.12)",
                } as object)
              : null),
          }}
        >
          {msg.reactionBadges.map((b) => (
            <View key={b.emoji} className="flex-row items-center gap-0.5">
              <Text style={{ fontSize: 13, lineHeight: 17 }}>{b.emoji}</Text>
              {b.count > 1 ? (
                <Text className="text-[11px] font-semibold text-foreground" style={tabularNums}>
                  {b.count}
                </Text>
              ) : null}
            </View>
          ))}
        </SpringPressable>
      ) : null}
    </View>
  );
});

type ComposerProps = {
  partnerName: string;
  replyTo: LiveDisplayMsg | null;
  editingMsg: LiveDisplayMsg | null;
  seedText: { value: string; nonce: number } | null;
  mediaError: string | null;
  sendError: string | null;
  mediaBusy: boolean;
  copiedToast: boolean;
  showAttachTray: boolean;
  voicePreviewSec: number | null;
  recording: boolean;
  recordSeconds: number;
  bottomComposerPad: number;
  dark: boolean;
  inputRef: RefObject<ComponentRef<typeof TextInput> | null>;
  onComposerFocusChange: (focused: boolean) => void;
  onTypingSignal: (active: boolean) => void;
  onSubmitText: (trimmedText: string) => void;
  onClearReply: () => void;
  onCancelEdit: () => void;
  onRetryQueue: () => void;
  onToggleAttachTray: () => void;
  onPickPhoto: () => void;
  onShareCard: () => void;
  onPickFile: () => void;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onStopAndSendRecording: () => void;
  onDiscardVoice: () => void;
  onSendVoice: () => void;
};

const CHAT_EMOJIS = ["❤️", "🥹", "🤍", "✨", "🌸", "🫂", "🫶", "😘", "🥺", "☕", "🌧️", "🏠"];

const ChatComposer = memo(function ChatComposer({
  partnerName,
  replyTo,
  editingMsg,
  seedText,
  mediaError,
  sendError,
  mediaBusy,
  copiedToast,
  showAttachTray,
  voicePreviewSec,
  recording,
  recordSeconds,
  bottomComposerPad,
  dark,
  inputRef,
  onComposerFocusChange,
  onTypingSignal,
  onSubmitText,
  onClearReply,
  onCancelEdit,
  onRetryQueue,
  onToggleAttachTray,
  onPickPhoto,
  onShareCard,
  onPickFile,
  onStartRecording,
  onStopRecording,
  onStopAndSendRecording,
  onDiscardVoice,
  onSendVoice,
}: ComposerProps) {
  const colors = useThemeColors();
  const [text, setText] = useState("");
  const [showEmojiTray, setShowEmojiTray] = useState(false);
  const [composerHeight, setComposerHeight] = useState(38);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!seedText) return;
    setText(seedText.value);
    if (!seedText.value) setComposerHeight(38);
  }, [seedText]);

  const handleChangeText = (next: string) => {
    setText(next);
    if (!next) setComposerHeight(38);
    onTypingSignal(next.trim().length > 0);
  };

  const insertEmoji = (emoji: string) => {
    if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    tick();
    const next = `${text}${emoji}`;
    setText(next);
    onTypingSignal(next.trim().length > 0);
    inputRef.current?.focus();
  };

  const submitNow = () => {
    if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    const trimmed = text.trim();
    if (!trimmed) return;
    // Clear input & notify parent in the exact same React batch for 0ms perceived latency.
    setText("");
    setComposerHeight(38);
    setShowEmojiTray(false);
    onTypingSignal(false);
    onSubmitText(trimmed);
  };

  return (
    <View
      className="px-4 pt-2.5"
      style={{
        paddingBottom: bottomComposerPad,
        backgroundColor: dark ? "rgba(28, 12, 36, 0.96)" : "rgba(255, 250, 245, 0.96)",
        borderTopWidth: 1,
        borderTopColor: dark ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.98)",
        ...(Platform.OS === "web"
          ? ({
              backdropFilter: "blur(20px) saturate(160%)",
              WebkitBackdropFilter: "blur(20px) saturate(160%)",
            } as object)
          : null),
      }}
    >
      <View className="mx-auto w-full max-w-[560px] gap-2">
        {replyTo ? (
          <GlassSheet
            variant="subtle"
            className="flex-row items-center justify-between px-3 py-2"
            style={{ borderRadius: 14 }}
          >
            <Text numberOfLines={1} className="flex-1 text-[13px] text-foreground">
              Replying to {replyTo.author}: {replyTo.body}
            </Text>
            <Pressable onPress={onClearReply}>
              <SymbolView {...symbolProps("xmark")} size={16} tintColor={colors.mutedForeground} />
            </Pressable>
          </GlassSheet>
        ) : null}

        {editingMsg ? (
          <GlassSheet
            variant="accent"
            className="flex-row items-center justify-between px-3 py-2"
            style={{ borderRadius: 14 }}
          >
            <Text className="text-[13px] font-medium text-foreground">Editing message</Text>
            <Pressable
              onPress={() => {
                setText("");
                onCancelEdit();
              }}
            >
              <SymbolView {...symbolProps("xmark")} size={16} tintColor={colors.foreground} />
            </Pressable>
          </GlassSheet>
        ) : null}

        {mediaError ? <Text className="text-[12px] text-destructive">{mediaError}</Text> : null}
        {sendError ? (
          <Pressable
            onPress={onRetryQueue}
            className="flex-row items-center justify-between rounded-full bg-destructive/10 px-3.5 py-1.5"
          >
            <Text className="flex-1 text-[12px] font-medium text-destructive">{sendError}</Text>
            <Text className="ml-2 text-[12px] font-semibold text-rose">Retry</Text>
          </Pressable>
        ) : null}
        {mediaBusy ? (
          <Text className="text-[12px] text-muted-foreground">
            Compressing and uploading privately to R2...
          </Text>
        ) : null}

        {copiedToast ? (
          <View className="self-center rounded-full bg-rose px-3.5 py-1">
            <Text className="text-[12px] font-semibold text-white">Message copied ✓</Text>
          </View>
        ) : null}

        {showAttachTray ? (
          <View className="flex-row flex-wrap gap-2 pb-1">
            {[
              { label: "Photo", onPress: onPickPhoto },
              { label: "Share link card", onPress: onShareCard },
              { label: "File / PDF", onPress: onPickFile },
            ].map((item) => (
              <GlassPill key={item.label} onPress={item.onPress} className="min-h-[36px] px-3.5 py-1.5">
                <Text className="text-[13px] font-medium text-foreground">{item.label}</Text>
              </GlassPill>
            ))}
          </View>
        ) : null}

        {showEmojiTray ? (
          <View className="flex-row flex-wrap items-center gap-1.5 pb-1">
            {CHAT_EMOJIS.map((em) => (
              <Pressable
                key={em}
                accessibilityRole="button"
                accessibilityLabel={`Insert ${em}`}
                onPress={() => insertEmoji(em)}
                className="h-9 w-9 items-center justify-center rounded-full active:scale-90"
                style={{
                  backgroundColor: dark ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.88)",
                  borderWidth: 1,
                  borderColor: dark ? "rgba(255,255,255,0.14)" : "#FFFFFF",
                }}
              >
                <Text style={{ fontSize: 18 }}>{em}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {voicePreviewSec !== null ? (
          <GlassSheet
            variant="accent"
            className="flex-row items-center justify-between px-4 py-2.5"
            style={{ borderRadius: 22 }}
          >
            <Text className="text-[14px] font-medium text-foreground" style={tabularNums}>
              Voice note ready · 0:{String(voicePreviewSec).padStart(2, "0")}
            </Text>
            <View className="flex-row items-center gap-3">
              <QuietAction label="Discard" onPress={onDiscardVoice} />
              <GlassPill accent onPress={onSendVoice}>
                <Text className="text-[13px] font-semibold text-foreground">
                  {mediaBusy ? "Sending..." : "Send"}
                </Text>
              </GlassPill>
            </View>
          </GlassSheet>
        ) : recording ? (
          <GlassSheet
            variant="accent"
            className="flex-row items-center justify-between px-4 py-2.5"
            style={{ borderRadius: 22 }}
          >
            <Text className="text-[14px] font-medium text-foreground" style={tabularNums}>
              Recording · 0:{String(recordSeconds).padStart(2, "0")}
            </Text>
            <View className="flex-row items-center gap-2">
              <GlassPill onPress={onStopRecording} className="min-h-[34px] px-3 py-1">
                <Text className="text-[12.5px] font-medium text-foreground">Preview</Text>
              </GlassPill>
              <GlassPill accent onPress={onStopAndSendRecording} className="min-h-[34px] px-3.5 py-1">
                <Text className="text-[13px] font-semibold text-foreground">Send</Text>
              </GlassPill>
            </View>
          </GlassSheet>
        ) : (
          <View className="flex-row items-end gap-2">
            <GlassIconButton
              icon="plus"
              size={40}
              keepInputFocus
              accessibilityLabel="Attach media or card"
              onPress={() => {
                if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
                setShowEmojiTray(false);
                onToggleAttachTray();
              }}
            />

            <View
              className="flex-1 flex-row items-end rounded-[21px] pr-1"
              style={{
                minHeight: 40,
                backgroundColor: dark ? "rgba(255, 255, 255, 0.08)" : "rgba(255, 255, 255, 0.90)",
                borderWidth: 1,
                borderColor: dark ? "rgba(255, 255, 255, 0.16)" : "rgba(255, 255, 255, 0.98)",
              }}
            >
              <TextInput
                ref={inputRef}
                value={text}
                onChangeText={handleChangeText}
                multiline
                numberOfLines={text.length === 0 ? 1 : undefined}
                maxLength={4000}
                placeholderTextColor={colors.mutedForeground}
                selectionColor={colors.rose}
                cursorColor={colors.rose}
                textAlignVertical="center"
                onContentSizeChange={(e) => {
                  if (text.length === 0) {
                    if (composerHeight !== 38) setComposerHeight(38);
                    return;
                  }
                  const rawH = Math.round(e.nativeEvent.contentSize.height + 10);
                  const nextH = Math.min(100, Math.max(38, rawH));
                  if (Math.abs(nextH - composerHeight) > 2) setComposerHeight(nextH);
                }}
                onFocus={() => {
                  if (blurTimerRef.current) {
                    clearTimeout(blurTimerRef.current);
                    blurTimerRef.current = null;
                  }
                  onComposerFocusChange(true);
                }}
                onBlur={() => {
                  if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
                  blurTimerRef.current = setTimeout(() => {
                    onComposerFocusChange(false);
                  }, 220);
                }}
                placeholder={`Message ${partnerName}...`}
                className="flex-1 text-[15px] text-foreground"
                style={{
                  minHeight: 38,
                  height: text.length === 0 ? 38 : composerHeight,
                  maxHeight: 100,
                  paddingTop: 8,
                  paddingBottom: 8,
                  paddingLeft: 14,
                  paddingRight: 4,
                  lineHeight: 21,
                  ...(Platform.OS === "web"
                    ? ({ outlineStyle: "none", resize: "none", overflowY: "auto" } as object)
                    : null),
                }}
                {...(Platform.OS === "web" ? ({ rows: 1 } as object) : null)}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Toggle emoji tray"
                onPress={() => {
                  if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
                  tick();
                  setShowEmojiTray((v) => !v);
                }}
                className="mb-[3px] h-[34px] w-[34px] items-center justify-center rounded-full active:opacity-75"
              >
                <SymbolView
                  {...symbolProps(showEmojiTray ? "keyboard" : "face.smiling")}
                  size={18}
                  tintColor={showEmojiTray ? colors.rose : colors.mutedForeground}
                />
              </Pressable>
            </View>

            {text.trim() ? (
              <GlassIconButton
                icon="paperplane.fill"
                size={40}
                prominent
                keepInputFocus
                accessibilityLabel="Send message"
                onPress={submitNow}
              />
            ) : (
              <GlassIconButton
                icon="mic.fill"
                size={40}
                prominent
                keepInputFocus
                accessibilityLabel="Record voice note"
                onPress={() => {
                  if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
                  setShowEmojiTray(false);
                  onStartRecording();
                }}
              />
            )}
          </View>
        )}
      </View>
    </View>
  );
});

function TypingDotsBubble({ partnerName }: { partnerName: string }) {
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const p0 = useSharedValue(0.35);
  const p1 = useSharedValue(0.35);
  const p2 = useSharedValue(0.35);

  useEffect(() => {
    const pulse = (sv: typeof p0, delayMs: number) => {
      sv.value = withRepeat(
        withSequence(
          withTiming(0.35, { duration: delayMs }),
          withTiming(1, { duration: 360 }),
          withTiming(0.35, { duration: 480 }),
        ),
        -1,
      );
    };
    pulse(p0, 0);
    pulse(p1, 160);
    pulse(p2, 320);
  }, [p0, p1, p2]);

  const s0 = useAnimatedStyle(() => ({ opacity: p0.value }));
  const s1 = useAnimatedStyle(() => ({ opacity: p1.value }));
  const s2 = useAnimatedStyle(() => ({ opacity: p2.value }));

  return (
    <View
      accessible
      accessibilityLabel={`${partnerName} is typing`}
      className="mt-2 flex-row items-center gap-1.5 self-start rounded-full px-4 py-3"
      style={{
        backgroundColor: dark ? "rgba(44,19,56,0.7)" : "rgba(255,255,255,0.82)",
        borderWidth: 1,
        borderColor: dark ? "rgba(255,255,255,0.14)" : "#FFFFFF",
      }}
    >
      {[s0, s1, s2].map((st, idx) => (
        <Animated.View
          key={idx}
          style={[
            {
              width: 7,
              height: 7,
              borderRadius: 4,
              backgroundColor: colors.rose,
            },
            st,
          ]}
        />
      ))}
    </View>
  );
}

export function ChatScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const tabClearance = useTabBarClearance();
  const {
    state,
    sendChatMessage,
    reactToMessage,
    togglePinMessage,
    editChatMessage,
    deleteChatMessage,
    flushOfflineMessages,
    markDemoChatSeen,
    toggleOfflinePreview,
  } = useDemo();

  const live = useLiveUs();
  const liveChat = useLiveChat();
  const isLive = live.isLive;
  const pathname = usePathname();
  const isFocused = pathname === "/chat" || pathname === "/(tabs)/chat";
  const uploader = useR2UploadClient(live.spaceId);

  const isSaee = !isLive && state.viewer === "saee";
  const selfName = isLive ? live.selfName : isSaee ? "Saee" : "Manthan";
  const partnerName = isLive ? live.partnerName : isSaee ? "Manthan" : "Saee";
  const { partnerAvatarSrc } = useSpaceAvatars();
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [webViewportHeight, setWebViewportHeight] = useState<number | null>(null);
  const [webViewportOffsetTop, setWebViewportOffsetTop] = useState(0);
  const [rootLayoutHeight, setRootLayoutHeight] = useState(0);
  const idleRootHeightRef = useRef(0);
  const [composerFocused, setComposerFocused] = useState(false);
  const composerFocusedRef = useRef(false);
  composerFocusedRef.current = composerFocused;
  const isFocusedRef = useRef(isFocused);
  isFocusedRef.current = isFocused;
  const idleWebHeightRef = useRef(0);
  const lastWebWidthRef = useRef(0);
  const syncWebViewportRef = useRef<(() => void) | null>(null);
  const [copiedToast, setCopiedToast] = useState(false);
  const inputRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  const stickToBottomRef = useRef(true);

  useEffect(() => {
    const showEv = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEv = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const s1 = Keyboard.addListener(showEv, (e) => {
      setKeyboardOpen(true);
      setKeyboardHeight(e?.endCoordinates?.height ?? 0);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
    });
    const s2 = Keyboard.addListener(hideEv, () => {
      setKeyboardOpen(false);
      setKeyboardHeight(0);
    });

    type WebElStyle = {
      height: string;
      maxHeight: string;
      overflow: string;
    };
    type WebEl = {
      style: WebElStyle;
      clientHeight?: number;
      scrollTop?: number;
    };
    type WebDoc = {
      documentElement?: WebEl;
      body?: WebEl;
      getElementById?: (id: string) => WebEl | null;
    };
    type WebWin = {
      innerWidth: number;
      innerHeight: number;
      scrollY?: number;
      scrollTo?: (x: number, y: number) => void;
      addEventListener: (ev: string, cb: () => void) => void;
      removeEventListener: (ev: string, cb: () => void) => void;
      visualViewport?: {
        height: number;
        offsetTop?: number;
        addEventListener: (ev: string, cb: () => void) => void;
        removeEventListener: (ev: string, cb: () => void) => void;
      };
    };

    const g = globalThis as unknown as { window?: WebWin; document?: WebDoc };
    const webWin = g.window;
    const webDoc = g.document;

    const applyWebRootHeight = (px: number | null) => {
      if (!webDoc) return;
      const targets = [webDoc.documentElement, webDoc.body, webDoc.getElementById?.("root") ?? undefined];
      for (const el of targets) {
        if (!el) continue;
        el.style.height = px !== null ? `${px}px` : "";
        el.style.maxHeight = px !== null ? `${px}px` : "";
        el.style.overflow = px !== null ? "hidden" : "";
        if (px !== null && typeof el.scrollTop === "number" && el.scrollTop !== 0) {
          el.scrollTop = 0;
        }
      }
    };

    let cleanVv: (() => void) | undefined;
    if (Platform.OS === "web" && webWin) {
      const checkViewport = () => {
        const vv = webWin.visualViewport;
        const curVvH = Math.round(vv?.height ?? webWin.innerHeight);
        const offsetTop = Math.max(0, Math.round(vv?.offsetTop ?? 0));
        const innerH = Math.round(webWin.innerHeight || curVvH);
        const clientH = Math.round(webDoc?.documentElement?.clientHeight ?? curVvH);

        if (lastWebWidthRef.current !== webWin.innerWidth) {
          lastWebWidthRef.current = webWin.innerWidth;
          idleWebHeightRef.current = Math.max(curVvH, innerH, clientH);
        } else if (!composerFocusedRef.current && offsetTop === 0) {
          idleWebHeightRef.current = Math.max(idleWebHeightRef.current, curVvH, innerH, clientH);
        }
        const refH = Math.max(idleWebHeightRef.current, innerH, clientH);
        const shrunk = refH - curVvH > 100;
        const iosFocusedPan =
          composerFocusedRef.current &&
          webWin.innerWidth <= 900 &&
          (curVvH < refH - 40 || offsetTop > 0 || (webWin.scrollY ?? 0) > 0);
        const activeKeyboard = isFocusedRef.current && (shrunk || iosFocusedPan);

        setKeyboardOpen(shrunk);
        if (activeKeyboard && curVvH > 120) {
          webWin.scrollTo?.(0, 0);
          applyWebRootHeight(curVvH);
          setWebViewportHeight(curVvH);
          setWebViewportOffsetTop(offsetTop);
          setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 40);
        } else {
          idleWebHeightRef.current = Math.max(idleWebHeightRef.current, curVvH, innerH);
          applyWebRootHeight(null);
          setWebViewportHeight(null);
          setWebViewportOffsetTop(0);
        }
      };

      syncWebViewportRef.current = checkViewport;
      checkViewport();
      webWin.visualViewport?.addEventListener("resize", checkViewport);
      webWin.visualViewport?.addEventListener("scroll", checkViewport);
      webWin.addEventListener("resize", checkViewport);
      webWin.addEventListener("scroll", checkViewport);
      cleanVv = () => {
        syncWebViewportRef.current = null;
        applyWebRootHeight(null);
        webWin.visualViewport?.removeEventListener("resize", checkViewport);
        webWin.visualViewport?.removeEventListener("scroll", checkViewport);
        webWin.removeEventListener("resize", checkViewport);
        webWin.removeEventListener("scroll", checkViewport);
      };
    }

    return () => {
      s1.remove();
      s2.remove();
      cleanVv?.();
    };
  }, []);

  useEffect(() => {
    if (Platform.OS !== "web" || !isFocused) return;
    syncWebViewportRef.current?.();
    if (!composerFocused) return;
    const delays = [24, 80, 160, 280, 420];
    const timers = delays.map((ms) =>
      setTimeout(() => {
        syncWebViewportRef.current?.();
      }, ms),
    );
    return () => {
      for (const t of timers) clearTimeout(t);
    };
  }, [composerFocused, isFocused]);

  const hideTabsNow = isFocused && (keyboardOpen || composerFocused);
  useEffect(() => {
    setTabBarHidden("chatKeyboard", hideTabsNow);
    return () => {
      setTabBarHidden("chatKeyboard", false);
    };
  }, [hideTabsNow]);

  const partnerPresence = isLive
    ? live.presenceList?.find((p) => p.userId !== live.userId) ?? null
    : null;
  const headerPresence: PresenceOption = isLive
    ? ((partnerPresence?.status as PresenceOption | undefined) ?? "Hidden")
    : state.presenceStatus;
  const headerPresenceNote = isLive ? partnerPresence?.note : state.presenceNote;

  const partnerTypingRes = useQuery(
    api.chat.getPartnerTyping,
    live.spaceId ? { spaceId: live.spaceId } : "skip",
  );
  const pinnedListLive = useQuery(
    api.chat.listPinned,
    live.spaceId ? { spaceId: live.spaceId } : "skip",
  );

  const [replyTo, setReplyTo] = useState<LiveDisplayMsg | null>(null);
  const [editingMsg, setEditingMsg] = useState<LiveDisplayMsg | null>(null);
  const [composerSeed, setComposerSeed] = useState<{ value: string; nonce: number } | null>(null);
  const [actionMsg, setActionMsg] = useState<LiveDisplayMsg | null>(null);
  const [confirmDeleteBoth, setConfirmDeleteBoth] = useState(false);
  const [offlineQueue, setOfflineQueue] = useState<QueuedChatItem[]>([]);
  const [optimisticQueue, setOptimisticQueue] = useState<QueuedChatItem[]>([]);
  const [burstMap, setBurstMap] = useState<Record<string, number>>({});
  const [optimisticReactions, setOptimisticReactions] = useState<Record<string, string | null>>({});
  const [optimisticEdits, setOptimisticEdits] = useState<Record<string, string>>({});

  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [voicePreviewSec, setVoicePreviewSec] = useState<number | null>(null);
  const [recordedVoice, setRecordedVoice] = useState<RecordedVoiceNote | null>(null);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [playingMsgId, setPlayingMsgId] = useState<string | null>(null);
  const [speedIdx, setSpeedIdx] = useState(0);
  const [showAttachTray, setShowAttachTray] = useState(false);

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const seenSentRef = useRef<Set<string>>(new Set());
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingSentAtRef = useRef<number>(0);
  const lastTypingSentValRef = useRef<boolean>(false);
  const recorderRef = useRef<ActiveVoiceRecorder | null>(null);
  const playerRef = useRef<AudioPlayer | null>(null);
  const lastTapMap = useRef<Record<string, number>>({});
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initialScrollDoneRef = useRef(false);
  const prevTailKeyRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
      playerRef.current?.remove();
    };
  }, []);

  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [recording]);

  useEffect(() => {
    if (!isLive || !live.spaceId) return;
    loadOfflineChatQueue(live.spaceId).then(setOfflineQueue).catch(() => {});
  }, [isLive, live.spaceId]);

  const flushingRef = useRef(false);
  const sendingClientIdsRef = useRef<Set<string>>(new Set());

  const flushLiveQueue = useCallback(async () => {
    if (!isLive || !live.spaceId || !live.actions.sendMessage) return;
    if (flushingRef.current) return;
    flushingRef.current = true;
    try {
      const queued = await loadOfflineChatQueue(live.spaceId);
      for (const q of queued) {
        if (sendingClientIdsRef.current.has(q.clientId)) continue;
        sendingClientIdsRef.current.add(q.clientId);
        try {
          await live.actions.sendMessage({
            spaceId: live.spaceId,
            clientId: q.clientId,
            type: q.type,
            body: q.body,
            r2Key: q.r2Key,
            thumbR2Key: q.thumbR2Key,
            mimeType: q.mimeType,
            bytes: q.bytes,
            durationSec: q.durationSec,
            waveform: q.waveform,
            cardRef: q.cardRef,
            replyToId: q.replyToId ? (q.replyToId as Id<"messages">) : undefined,
          });
          const remaining = await removeOfflineChatMessage(live.spaceId, q.clientId);
          setOfflineQueue(remaining);
          setSendError(null);
        } catch (err) {
          setSendError(err instanceof Error ? err.message : "Could not send message — tap Retry.");
          break;
        } finally {
          sendingClientIdsRef.current.delete(q.clientId);
        }
      }
    } finally {
      flushingRef.current = false;
    }
  }, [isLive, live.actions, live.spaceId]);

  useEffect(() => {
    if (isLive && offlineQueue.length > 0) {
      void flushLiveQueue();
    }
  }, [flushLiveQueue, isLive, offlineQueue.length]);

  useEffect(() => {
    if (!isLive) return;
    const appSub = AppState.addEventListener("change", (next) => {
      if (next === "active") void flushLiveQueue();
    });
    const g = globalThis as unknown as {
      addEventListener?: (ev: string, cb: () => void) => void;
      removeEventListener?: (ev: string, cb: () => void) => void;
    };
    if (Platform.OS === "web" && typeof g.addEventListener === "function") {
      const onOnline = () => void flushLiveQueue();
      g.addEventListener("online", onOnline);
      return () => {
        appSub.remove();
        g.removeEventListener?.("online", onOnline);
      };
    }
    return () => appSub.remove();
  }, [flushLiveQueue, isLive]);

  const [sendingClientIds, setSendingClientIds] = useState<Set<string>>(() => new Set());

  const enteredSpaceMarkRef = useRef<string | null>(null);

  const syncSeenReceipts = useCallback(
    (forceMarkAll = false) => {
      if (!isLive || !isFocused || !live.spaceId || !live.actions.markSeen) return;
      const g = globalThis as unknown as { document?: { visibilityState?: string } };
      if (Platform.OS === "web" && g.document?.visibilityState === "hidden") return;

      const unseen = liveChat.chatMessages
        .filter((m) => m.authorId !== live.userId && !m.seenAt && !seenSentRef.current.has(m._id))
        .map((m) => m._id);
      if (!forceMarkAll && unseen.length === 0) return;
      for (const id of unseen) seenSentRef.current.add(id);
      void live.actions
        .markSeen({ spaceId: live.spaceId, messageIds: unseen, markAllRead: true })
        .catch(() => {
          for (const id of unseen) seenSentRef.current.delete(id);
        });
    },
    [isFocused, isLive, live.actions, liveChat.chatMessages, live.spaceId, live.userId],
  );

  useEffect(() => {
    if (!isLive) {
      markDemoChatSeen();
      return;
    }
    if (isFocused && live.spaceId) {
      const firstEnter = enteredSpaceMarkRef.current !== live.spaceId;
      if (firstEnter) {
        enteredSpaceMarkRef.current = live.spaceId;
        syncSeenReceipts(true);
      } else {
        // After initial entry, only invoke markSeen when partner actually has unseen messages.
        syncSeenReceipts(false);
      }
    }
  }, [isFocused, isLive, live.spaceId, markDemoChatSeen, syncSeenReceipts]);

  useEffect(() => {
    if (isFocused) syncSeenReceipts(false);
  }, [isFocused, syncSeenReceipts]);

  useEffect(() => {
    if (!isLive) return;
    const appSub = AppState.addEventListener("change", (next) => {
      if (next === "active") syncSeenReceipts(true);
    });
    const g = globalThis as unknown as {
      addEventListener?: (ev: string, cb: () => void) => void;
      removeEventListener?: (ev: string, cb: () => void) => void;
      document?: {
        visibilityState?: string;
        addEventListener?: (ev: string, cb: () => void) => void;
        removeEventListener?: (ev: string, cb: () => void) => void;
      };
    };
    const onActive = () => {
      if (!g.document?.visibilityState || g.document.visibilityState === "visible") {
        syncSeenReceipts(true);
      }
    };
    if (Platform.OS === "web") {
      g.addEventListener?.("focus", onActive);
      g.document?.addEventListener?.("visibilitychange", onActive);
    }
    return () => {
      appSub.remove();
      if (Platform.OS === "web") {
        g.removeEventListener?.("focus", onActive);
        g.document?.removeEventListener?.("visibilitychange", onActive);
      }
    };
  }, [isLive, syncSeenReceipts]);

  const mediaKeys = useMemo(
    () => (isLive ? liveChat.chatMessages.flatMap((m) => [m.thumbR2Key, m.r2Key]) : []),
    [isLive, liveChat.chatMessages],
  );
  const r2Urls = useR2Urls(live.spaceId, mediaKeys);

  const visibleMessages: LiveDisplayMsg[] = useMemo(() => {
    if (isLive) {
      const serverMsgs: LiveDisplayMsg[] = [...liveChat.chatMessages].reverse().map((m) => {
        const hasOpt = Object.prototype.hasOwnProperty.call(optimisticReactions, m._id);
        const rawServerList = (m.reactions ?? []) as { userId: string; reaction: string }[];
        const serverMine = rawServerList.find((r) => r.userId === live.userId)?.reaction ?? null;
        const resolvedMine = hasOpt ? optimisticReactions[m._id] : serverMine;

        const mergedList = hasOpt
          ? [
              ...rawServerList.filter((r) => r.userId !== live.userId),
              ...(resolvedMine && live.userId
                ? [{ userId: String(live.userId), reaction: resolvedMine }]
                : []),
            ]
          : rawServerList;

        const badgeCounts = new Map<string, number>();
        for (const r of mergedList) {
          const emoji = toReactionEmoji(r.reaction);
          if (!emoji) continue;
          badgeCounts.set(emoji, (badgeCounts.get(emoji) ?? 0) + 1);
        }
        const reactionBadges: ReactionBadge[] = [...badgeCounts.entries()].map(([emoji, count]) => ({
          emoji,
          count,
        }));
        const firstEmoji = reactionBadges[0]?.emoji ?? null;
        const resolvedBody = optimisticEdits[m._id] ?? m.body;
        return {
          id: m._id,
          clientId: m.clientId,
          author: m.authorId === live.userId ? selfName : partnerName,
          type: m.type,
          body: resolvedBody,
          dateGroup: new Date(m.createdAt).toLocaleDateString([], {
            month: "short",
            day: "numeric",
          }),
          timeLabel: new Date(m.createdAt).toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
          }),
          deliveryState: m.seenAt ? "seen" : m.deliveredAt ? "delivered" : "sent",
          reaction: (firstEmoji ?? null) as ChatReaction | null,
          myReaction: toReactionEmoji(resolvedMine),
          reactionBadges,
          pinned: m.pinned,
          edited: Boolean(m.editedAt) || Boolean(optimisticEdits[m._id]),
          deletedForBoth: m.deletedForBoth,
          voiceDurationSec: m.durationSec,
          r2Key: m.r2Key,
          thumbR2Key: m.thumbR2Key,
          replyPreviewText: m.replyPreview ? m.replyPreview.body : undefined,
          richCard: m.cardRef
            ? {
                kind: m.cardRef.kind as "memory" | "clip" | "plan" | "letter" | "song",
                title: m.cardRef.title,
                subtitle: m.cardRef.subtitle,
                route: m.cardRef.route,
              }
            : undefined,
        };
      });

      const serverClientIds = new Set(serverMsgs.map((m) => m.clientId));
      const pendingByClient = new Map<string, QueuedChatItem>();
      for (const q of offlineQueue) {
        if (!serverClientIds.has(q.clientId)) pendingByClient.set(q.clientId, q);
      }
      for (const q of optimisticQueue) {
        if (!serverClientIds.has(q.clientId)) pendingByClient.set(q.clientId, q);
      }
      const queuedDisplay: LiveDisplayMsg[] = Array.from(pendingByClient.values()).map((q) => ({
        id: q.clientId,
        clientId: q.clientId,
        author: selfName,
        type: q.type,
        body: q.body,
        dateGroup: new Date(q.createdAt).toLocaleDateString([], {
          month: "short",
          day: "numeric",
        }),
        timeLabel: new Date(q.createdAt).toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        }),
        deliveryState: sendingClientIds.has(q.clientId) ? "sent" : "queued",
        voiceDurationSec: q.durationSec,
        r2Key: q.r2Key,
        thumbR2Key: q.thumbR2Key,
        replyToId: q.replyToId,
        replyPreviewText: q.replyPreviewText,
        richCard: q.cardRef
          ? {
              kind: q.cardRef.kind as "memory" | "clip" | "plan" | "letter" | "song",
              title: q.cardRef.title,
              subtitle: q.cardRef.subtitle,
              route: q.cardRef.route,
            }
          : undefined,
      }));

      return [...serverMsgs, ...queuedDisplay];
    }
    return state.messages.filter((m) => !m.deletedForMe);
  }, [
    isLive,
    liveChat.chatMessages,
    live.userId,
    offlineQueue,
    optimisticEdits,
    optimisticQueue,
    optimisticReactions,
    partnerName,
    selfName,
    sendingClientIds,
    state.messages,
  ]);

  const msgByIdMap = useMemo(() => {
    const map = new Map<string, LiveDisplayMsg>();
    for (const m of visibleMessages) map.set(m.id, m);
    return map;
  }, [visibleMessages]);

  const latestTailKey =
    visibleMessages.length > 0
      ? `${visibleMessages.length}:${visibleMessages[visibleMessages.length - 1].clientId}`
      : null;

  useEffect(() => {
    if (!latestTailKey) return;
    if (!initialScrollDoneRef.current) {
      initialScrollDoneRef.current = true;
      prevTailKeyRef.current = latestTailKey;
      requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: false }));
      return;
    }
    if (prevTailKeyRef.current !== latestTailKey) {
      prevTailKeyRef.current = latestTailKey;
      requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
    }
  }, [latestTailKey]);

  const pinnedCount = useMemo(() => {
    if (isLive) return pinnedListLive?.length ?? 0;
    return visibleMessages.filter((m) => m.pinned && !m.deletedForBoth).length;
  }, [isLive, pinnedListLive?.length, visibleMessages]);

  const grouped = useMemo(() => {
    const sections: { dateGroup: string; items: LiveDisplayMsg[] }[] = [];
    for (const msg of visibleMessages) {
      const last = sections[sections.length - 1];
      if (!last || last.dateGroup !== msg.dateGroup) {
        sections.push({ dateGroup: msg.dateGroup, items: [msg] });
      } else {
        last.items.push(msg);
      }
    }
    return sections;
  }, [visibleMessages]);

  // Throttle typing updates cleanly (at most once every 3s) so keystrokes never flood Convex or delay Send.
  const handleTypingSignal = useCallback(
    (activeTyping: boolean) => {
      if (!isLive || !live.spaceId || !live.actions.setTyping) return;
      if (live.spaceData?.preferences && !live.spaceData.preferences.typingIndicatorEnabled) return;
      const spaceId = live.spaceId;
      const setTypingAction = live.actions.setTyping;

      if (!activeTyping) {
        if (typingTimerRef.current) {
          clearTimeout(typingTimerRef.current);
          typingTimerRef.current = null;
        }
        if (lastTypingSentValRef.current) {
          lastTypingSentValRef.current = false;
          lastTypingSentAtRef.current = 0;
          void setTypingAction({ spaceId, typing: false }).catch(() => {});
        }
        return;
      }

      const now = Date.now();
      if (!lastTypingSentValRef.current || now - lastTypingSentAtRef.current >= 3000) {
        lastTypingSentValRef.current = true;
        lastTypingSentAtRef.current = now;
        void setTypingAction({ spaceId, typing: true }).catch(() => {});
      }
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      typingTimerRef.current = setTimeout(() => {
        if (lastTypingSentValRef.current) {
          lastTypingSentValRef.current = false;
          void setTypingAction({ spaceId, typing: false }).catch(() => {});
        }
      }, 4500);
    },
    [isLive, live.actions, live.spaceData?.preferences, live.spaceId],
  );

  // Instant 0ms optimistic send: renders synchronously and sends immediately over WebSocket with zero AsyncStorage blocking.
  const sendLiveOrQueue = useCallback(
    async (payload: Omit<QueuedChatItem, "clientId" | "spaceId" | "createdAt">) => {
      if (!isLive || !live.spaceId || !live.actions.sendMessage) return;
      const spaceId = live.spaceId;
      const clientId = `client-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const item: QueuedChatItem = {
        ...payload,
        clientId,
        spaceId,
        createdAt: Date.now(),
      };

      sendingClientIdsRef.current.add(clientId);
      stickToBottomRef.current = true;
      setOptimisticQueue((prev) => [...prev, item]);
      requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
      setSendingClientIds((prev) => {
        const next = new Set(prev);
        next.add(clientId);
        return next;
      });

      let settled = false;
      let persistedToDisk = false;
      const persistTimeout = setTimeout(() => {
        if (!settled && !persistedToDisk) {
          persistedToDisk = true;
          enqueueOfflineChatMessage(item).then(setOfflineQueue).catch(() => {});
        }
      }, 800);

      try {
        await live.actions.sendMessage({
          spaceId,
          clientId,
          type: payload.type,
          body: payload.body,
          r2Key: payload.r2Key,
          thumbR2Key: payload.thumbR2Key,
          mimeType: payload.mimeType,
          bytes: payload.bytes,
          durationSec: payload.durationSec,
          waveform: payload.waveform,
          cardRef: payload.cardRef,
          replyToId: payload.replyToId ? (payload.replyToId as Id<"messages">) : undefined,
        });
        settled = true;
        clearTimeout(persistTimeout);
        setSendError(null);
        setOptimisticQueue((prev) => prev.filter((q) => q.clientId !== clientId));
        if (persistedToDisk) {
          removeOfflineChatMessage(spaceId, clientId).then(setOfflineQueue).catch(() => {});
        }
      } catch (err) {
        settled = true;
        clearTimeout(persistTimeout);
        persistedToDisk = true;
        enqueueOfflineChatMessage(item).then(setOfflineQueue).catch(() => {});
        setSendError(
          err instanceof Error ? err.message : "Saved to offline queue — tap Retry to resend.",
        );
      } finally {
        sendingClientIdsRef.current.delete(clientId);
        setSendingClientIds((prev) => {
          const next = new Set(prev);
          next.delete(clientId);
          return next;
        });
      }
    },
    [isLive, live.actions, live.spaceId],
  );

  const handleSubmitText = useCallback(
    (trimmed: string) => {
      if (editingMsg) {
        if (isLive && live.spaceId && live.actions.editMessage) {
          const targetId = editingMsg.id;
          setOptimisticEdits((prev) => ({ ...prev, [targetId]: trimmed }));
          void live.actions
            .editMessage({
              spaceId: live.spaceId,
              messageId: targetId as Id<"messages">,
              body: trimmed,
            })
            .finally(() => {
              setOptimisticEdits((prev) => {
                const next = { ...prev };
                delete next[targetId];
                return next;
              });
            })
            .catch(() => {});
        } else {
          editChatMessage(editingMsg.id, trimmed);
        }
        setEditingMsg(null);
        success();
        return;
      }

      if (!trimmed) return;
      impact();
      const activeReply = replyTo;
      setReplyTo(null);
      if (isLive) {
        void sendLiveOrQueue({
          type: "text",
          body: trimmed,
          replyToId: activeReply?.id,
          replyPreviewText: activeReply?.body,
        });
      } else {
        sendChatMessage({ body: trimmed, replyToId: activeReply?.id });
      }
      requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
    },
    [editChatMessage, editingMsg, isLive, live.actions, live.spaceId, replyTo, sendChatMessage, sendLiveOrQueue],
  );

  const startRecordingFlow = async () => {
    setMediaError(null);
    if (!isLive) {
      tick();
      setRecording(true);
      setRecordSeconds(0);
      return;
    }
    try {
      const rec = await startVoiceRecording();
      recorderRef.current = rec;
      setRecording(true);
      setRecordSeconds(0);
      tick();
    } catch (e) {
      setMediaError(e instanceof Error ? e.message : "Could not start recording.");
    }
  };

  const stopRecording = async () => {
    if (!isLive || !recorderRef.current) {
      setRecording(false);
      setVoicePreviewSec(Math.max(2, recordSeconds));
      setRecordSeconds(0);
      tick();
      return;
    }
    try {
      const note = await recorderRef.current.stop();
      recorderRef.current = null;
      setRecording(false);
      setRecordedVoice(note);
      setVoicePreviewSec(note.durationSec);
      setRecordSeconds(0);
      tick();
    } catch (e) {
      setRecording(false);
      setMediaError(e instanceof Error ? e.message : "Could not finish voice note.");
    }
  };

  const dispatchVoiceNoteImmediate = async (note: RecordedVoiceNote) => {
    if (isLive) {
      const optClientId = `voice-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setRecordedVoice(null);
      setVoicePreviewSec(null);
      setMediaError(null);
      setMediaBusy(true);
      success();
      setOptimisticQueue((prev) => [
        ...prev,
        {
          clientId: optClientId,
          spaceId: live.spaceId!,
          type: "voice",
          body: `Voice note (${note.durationSec}s)`,
          mimeType: note.mimeType,
          bytes: note.bytes,
          durationSec: note.durationSec,
          waveform: note.waveform,
          createdAt: Date.now(),
        },
      ]);
      try {
        const { r2Key } = await uploader.uploadVoice(note);
        primeR2Url(r2Key, note.uri);
        await sendLiveOrQueue({
          type: "voice",
          body: `Voice note (${note.durationSec}s)`,
          r2Key,
          mimeType: note.mimeType,
          bytes: note.bytes,
          durationSec: note.durationSec,
          waveform: note.waveform,
        });
      } catch (e) {
        setMediaError(e instanceof Error ? e.message : "Could not upload voice note.");
      } finally {
        setOptimisticQueue((prev) => prev.filter((q) => q.clientId !== optClientId));
        setMediaBusy(false);
      }
      return;
    }
    success();
    sendChatMessage({
      type: "voice",
      body: `Voice note (${note.durationSec}s)`,
      voiceDurationSec: note.durationSec,
    });
    setVoicePreviewSec(null);
  };

  const stopAndSendRecording = async () => {
    if (!isLive || !recorderRef.current) {
      const sec = Math.max(2, recordSeconds);
      setRecording(false);
      setRecordSeconds(0);
      success();
      sendChatMessage({
        type: "voice",
        body: `Voice note (${sec}s)`,
        voiceDurationSec: sec,
      });
      return;
    }
    try {
      const note = await recorderRef.current.stop();
      recorderRef.current = null;
      setRecording(false);
      setRecordSeconds(0);
      await dispatchVoiceNoteImmediate(note);
    } catch (e) {
      setRecording(false);
      setMediaError(e instanceof Error ? e.message : "Could not finish voice note.");
    }
  };

  const sendVoicePreview = async () => {
    if (voicePreviewSec === null) return;
    if (isLive) {
      if (!recordedVoice) return;
      await dispatchVoiceNoteImmediate(recordedVoice);
      return;
    }
    success();
    sendChatMessage({
      type: "voice",
      body: `Voice note (${voicePreviewSec}s)`,
      voiceDurationSec: voicePreviewSec,
    });
    setVoicePreviewSec(null);
  };

  const togglePlayVoice = useCallback(
    (msg: LiveDisplayMsg, audioUrl?: string) => {
      tick();
      if (playingMsgId === msg.id) {
        playerRef.current?.pause();
        setPlayingMsgId(null);
        return;
      }
      if (audioUrl) {
        playerRef.current?.remove();
        const player = createAudioPlayer(audioUrl);
        const rate = Number(SPEEDS[speedIdx].replace("x", "")) || 1;
        player.setPlaybackRate(rate);
        player.play();
        playerRef.current = player;
      }
      setPlayingMsgId(msg.id);
    },
    [playingMsgId, speedIdx],
  );

  const cycleSpeed = useCallback(() => {
    tick();
    setSpeedIdx((prev) => {
      const nextIdx = (prev + 1) % SPEEDS.length;
      const rate = Number(SPEEDS[nextIdx].replace("x", "")) || 1;
      playerRef.current?.setPlaybackRate(rate);
      return nextIdx;
    });
  }, []);

  const openCallHistory = useCallback(() => {
    router.push("/calls/history");
  }, [router]);

  const handleLongPressBubble = useCallback((msg: LiveDisplayMsg) => {
    if (singleTapTimerRef.current) {
      clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = null;
    }
    impact();
    setConfirmDeleteBoth(false);
    setActionMsg(msg);
  }, []);

  const handlePickPhotoInChat = async () => {
    setShowAttachTray(false);
    if (!isLive) {
      sendChatMessage({ type: "photo", body: "Shared a quiet frame", imageKey: "memory" });
      success();
      return;
    }
    setMediaBusy(true);
    setMediaError(null);
    try {
      const keepOriginal = live.spaceData?.preferences?.keepOriginalQuality ?? false;
      const photo = await pickAndCompressPhoto(keepOriginal);
      if (!photo) return;
      const uploaded = await uploader.uploadPhoto(photo, "Chat photo");
      await sendLiveOrQueue({
        type: "photo",
        body: "Photo",
        r2Key: uploaded.r2Key,
        thumbR2Key: uploaded.thumbR2Key,
        mimeType: photo.mimeType,
        bytes: uploaded.bytes,
      });
      success();
    } catch (e) {
      setMediaError(e instanceof Error ? e.message : "Could not send photo.");
    } finally {
      setMediaBusy(false);
    }
  };

  const handlePickFileInChat = async () => {
    setShowAttachTray(false);
    if (!isLive) {
      sendChatMessage({
        type: "file",
        body: "Itinerary notes",
        fileName: "Hills_Weekend_Ideas.pdf",
        fileSize: "420 KB",
      });
      success();
      return;
    }
    setMediaBusy(true);
    setMediaError(null);
    try {
      const file = await pickDocumentForUpload();
      if (!file) return;
      const { r2Key } = await uploader.uploadDocument(file);
      await sendLiveOrQueue({
        type: "file",
        body: file.name,
        r2Key,
        mimeType: file.mimeType,
        bytes: file.bytes,
      });
      success();
    } catch (e) {
      setMediaError(e instanceof Error ? e.message : "Could not send file.");
    } finally {
      setMediaBusy(false);
    }
  };

  const triggerMessageReact = useCallback(
    (msg: LiveDisplayMsg, reaction: string) => {
      const targetEmoji = toReactionEmoji(reaction) ?? reaction;
      const currentEmoji = toReactionEmoji(msg.myReaction ?? msg.reaction);
      const isTogglingOff = currentEmoji === targetEmoji;

      setBurstMap((prev) => ({
        ...prev,
        [msg.id]: (prev[msg.id] ?? 0) + (isTogglingOff ? 0 : 1),
      }));

      if (isLive && live.spaceId && live.actions.toggleReaction) {
        const nextVal = isTogglingOff ? null : targetEmoji;
        setOptimisticReactions((prev) => ({ ...prev, [msg.id]: nextVal }));
        const rawToSend =
          isTogglingOff && (msg.myReaction || msg.reaction)
            ? msg.myReaction || reaction
            : targetEmoji;
        void live.actions
          .toggleReaction({
            spaceId: live.spaceId,
            messageId: msg.id as Id<"messages">,
            reaction: rawToSend,
          })
          .finally(() => {
            setOptimisticReactions((prev) => {
              const next = { ...prev };
              delete next[msg.id];
              return next;
            });
          })
          .catch(() => {});
      } else {
        reactToMessage(msg.id, targetEmoji);
      }
    },
    [isLive, live.actions, live.spaceId, reactToMessage],
  );

  const handlePressBubble = useCallback(
    (msg: LiveDisplayMsg, liveImgUri?: string) => {
      const now = Date.now();
      const last = lastTapMap.current[msg.id] ?? 0;
      if (now - last < 240) {
        if (singleTapTimerRef.current) {
          clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = null;
        }
        heartBurstHaptic();
        playSoundCue("petal");
        triggerMessageReact(msg, "❤️");
        lastTapMap.current[msg.id] = 0;
        return;
      }
      lastTapMap.current[msg.id] = now;

      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = setTimeout(() => {
        singleTapTimerRef.current = null;
        if (msg.type === "photo" && (liveImgUri || msg.imageKey)) {
          const query = liveImgUri
            ? `url=${encodeURIComponent(liveImgUri)}&caption=${encodeURIComponent(msg.body)}`
            : `image=${msg.imageKey}&caption=${encodeURIComponent(msg.body)}`;
          router.push(`/chat/media?${query}` as never);
        } else if (msg.richCard) {
          router.push(msg.richCard.route as never);
        } else {
          tick();
          setConfirmDeleteBoth(false);
          setActionMsg(msg);
        }
      }, 210);
    },
    [router, triggerMessageReact],
  );

  const handleQuickHeart = useCallback(
    (msg: LiveDisplayMsg) => {
      heartBurstHaptic();
      playSoundCue("petal");
      triggerMessageReact(msg, msg.myReaction ?? "❤️");
    },
    [triggerMessageReact],
  );

  const handleComposerFocusChange = useCallback((focused: boolean) => {
    setComposerFocused(focused);
    if (focused) {
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    }
  }, []);

  const handleClearReply = useCallback(() => setReplyTo(null), []);
  const handleCancelEdit = useCallback(() => setEditingMsg(null), []);
  const handleRetryQueue = useCallback(() => void flushLiveQueue(), [flushLiveQueue]);
  const handleToggleAttachTray = useCallback(() => setShowAttachTray((v) => !v), []);
  const handlePickPhotoCb = useCallback(() => void handlePickPhotoInChat(), [handlePickPhotoInChat]);
  const handlePickFileCb = useCallback(() => void handlePickFileInChat(), [handlePickFileInChat]);
  const handleShareCardCb = useCallback(() => {
    setShowAttachTray(false);
    if (isLive) {
      router.push("/import");
    } else {
      sendChatMessage({
        type: "rich_card",
        body: "Thought of us hearing this.",
        richCard: {
          kind: "song",
          title: "Kun Faya Kun",
          subtitle: "A. R. Rahman · Late evening drives",
          route: "/us/music",
        },
      });
      success();
    }
  }, [isLive, router, sendChatMessage]);
  const handleStartRecCb = useCallback(() => void startRecordingFlow(), [startRecordingFlow]);
  const handleStopRecCb = useCallback(() => void stopRecording(), [stopRecording]);
  const handleStopAndSendRecCb = useCallback(() => void stopAndSendRecording(), [stopAndSendRecording]);
  const handleDiscardVoiceCb = useCallback(() => {
    setVoicePreviewSec(null);
    setRecordedVoice(null);
  }, []);
  const handleSendVoiceCb = useCallback(() => void sendVoicePreview(), [sendVoicePreview]);

  const myFavoriteColor = isLive
    ? live.spaceData?.profile?.favoriteColor
    : state.profiles[state.viewer].favoriteColor;

  const readReceiptsOn = isLive
    ? live.spaceData?.preferences?.readReceiptsEnabled ?? true
    : state.privacy.readReceiptsEnabled;

  const alreadyShrunk =
    Platform.OS === "android" && idleRootHeightRef.current > 0 && rootLayoutHeight > 0
      ? Math.max(0, idleRootHeightRef.current - rootLayoutHeight)
      : 0;
  const androidExtraKeyboardPad =
    Platform.OS === "android" && keyboardOpen
      ? Math.max(0, keyboardHeight - alreadyShrunk)
      : 0;

  const topPad = Platform.OS === "ios" ? Math.max(12, insets.top) : insets.top + 10;
  const bottomComposerPad = hideTabsNow
    ? Platform.OS === "web"
      ? 6
      : Math.max(8, insets.bottom) + androidExtraKeyboardPad
    : Platform.OS === "web"
      ? tabClearance + 6
      : 12;

  const webFixed = Platform.OS === "web" && webViewportHeight !== null;
  const RootShell = Platform.OS === "web" ? View : KeyboardAvoidingView;

  return (
    <RootShell
      className={webFixed ? "overflow-hidden bg-background" : "flex-1 overflow-hidden bg-background"}
      style={
        webFixed
          ? ({
              position: "fixed",
              top: webViewportOffsetTop,
              left: 0,
              right: 0,
              width: "100%",
              height: webViewportHeight,
              maxHeight: webViewportHeight,
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              zIndex: 60,
            } as object)
          : undefined
      }
      {...(Platform.OS === "web"
        ? {}
        : { behavior: Platform.OS === "ios" ? "padding" : undefined })}
      onLayout={(e) => {
        const h = Math.round(e.nativeEvent.layout.height);
        setRootLayoutHeight(h);
        if (!keyboardOpen && h > 0) {
          idleRootHeightRef.current = h;
        }
      }}
    >
      <DuskBackdrop tone="rose" animated={false} />

      {/* White Frosted Liquid Glass Header (Blush Ivory Board 02) */}
      <View
        className="px-4 pb-3"
        style={{
          flexShrink: 0,
          paddingTop: topPad,
          backgroundColor: dark ? "rgba(32, 13, 42, 0.78)" : "rgba(255, 255, 255, 0.72)",
          borderBottomWidth: 1,
          borderBottomColor: dark ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.92)",
          ...(Platform.OS === "web"
            ? ({
                backdropFilter: "blur(24px) saturate(165%)",
                WebkitBackdropFilter: "blur(24px) saturate(165%)",
              } as object)
            : null),
        }}
      >
        {Platform.OS !== "web" ? (
          <BlurView intensity={34} tint={dark ? "dark" : "light"} style={StyleSheet.absoluteFill} />
        ) : null}

        <View className="mx-auto w-full max-w-[560px] flex-row items-center justify-between gap-2">
          <View className="min-w-0 flex-1 shrink flex-row items-center gap-2">
            <GlassIconButton
              icon="chevron.left"
              size={36}
              accessibilityLabel="Back to Home"
              onPress={() => {
                setComposerFocused(false);
                setKeyboardOpen(false);
                router.push("/");
              }}
            />
            <GlassAvatarRing
              size={42}
              imageSource={partnerAvatarSrc}
              fallbackInitial={partnerName.slice(0, 1)}
              active={headerPresence !== "Hidden"}
              pulse={headerPresence === "Available" || headerPresence === "Up for a call"}
            />
            <View className="min-w-0 flex-1 shrink">
              <Text
                numberOfLines={1}
                ellipsizeMode="tail"
                className="font-display text-[20px] leading-6 tracking-[-0.3px] text-foreground"
              >
                {partnerName}
              </Text>
              {isLive && partnerTypingRes?.partnerTyping ? (
                <Text numberOfLines={1} className="mt-0.5 text-[12px] font-medium text-rose">
                  typing…
                </Text>
              ) : headerPresence !== "Hidden" ? (
                <Pressable
                  onPress={() => router.push("/(tabs)/days")}
                  className="mt-0.5 flex-row items-center gap-1.5"
                >
                  <SoftDot status={headerPresence} />
                  <Text
                    numberOfLines={1}
                    ellipsizeMode="tail"
                    className="min-w-0 flex-1 text-[12px] text-muted-foreground"
                  >
                    {headerPresence}
                    {headerPresenceNote ? ` · ${headerPresenceNote}` : ""}
                  </Text>
                </Pressable>
              ) : (
                <Text numberOfLines={1} className="text-[12px] text-muted-foreground">
                  Just the two of us
                </Text>
              )}
            </View>
          </View>

          <View className="shrink-0 flex-row items-center gap-1">
            <GlassIconButton
              icon="phone.fill"
              size={40}
              prominent={headerPresence === "Up for a call"}
              accessibilityLabel={`Audio call ${partnerName}`}
              onPress={() => router.push("/calls/outgoing?mode=audio")}
            />
            <GlassIconButton
              icon="video.fill"
              size={40}
              accessibilityLabel={`Video call ${partnerName}`}
              onPress={() => router.push("/calls/outgoing?mode=video")}
            />
            <GlassIconButton
              icon="magnifyingglass"
              size={40}
              accessibilityLabel="Search chat"
              onPress={() => router.push("/chat/search")}
            />
          </View>
        </View>

        {(pinnedCount > 0 || (isLive && offlineQueue.length > 0)) ? (
          <View
            className="mx-auto mt-2.5 w-full max-w-[560px] flex-row flex-wrap items-center justify-between gap-2 pt-2"
            style={{
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: dark ? "rgba(255,255,255,0.08)" : "rgba(180,110,130,0.14)",
            }}
          >
            {pinnedCount > 0 ? (
              <GlassPill
                accent
                onPress={() => router.push("/chat/pinned")}
                className="min-h-[30px] gap-1.5 px-3 py-1"
              >
                <SymbolView {...symbolProps("pin.fill")} size={11} tintColor={colors.rose} />
                <Text className="text-[11.5px] font-medium text-foreground">
                  Pinned ({pinnedCount})
                </Text>
              </GlassPill>
            ) : (
              <View />
            )}

            {isLive && offlineQueue.length > 0 ? (
              <GlassPill
                accent
                onPress={() => void flushLiveQueue()}
                className="min-h-[30px] px-3 py-1"
              >
                <Text className="text-[11.5px] font-medium text-foreground">
                  Retry {offlineQueue.length} queued
                </Text>
              </GlassPill>
            ) : null}
          </View>
        ) : null}
      </View>

      {/* Message stream */}
      <ScrollView
        ref={scrollRef}
        className="flex-1"
        style={{ flex: 1, minHeight: 0 }}
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "flex-end",
          paddingHorizontal: 12,
          paddingTop: 10,
          paddingBottom: 10,
        }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={8}
        onContentSizeChange={() => {
          if (stickToBottomRef.current) {
            scrollRef.current?.scrollToEnd({ animated: false });
          }
        }}
        onScroll={(e) => {
          const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
          reportTabScroll(contentOffset.y);
          const distFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
          stickToBottomRef.current = distFromBottom < 120;
        }}
      >
        <View className="mx-auto w-full max-w-[560px]">
          {isLive && liveChat.chatStatus === "CanLoadMore" ? (
            <View className="mb-3 items-center">
              <QuietAction label="Load earlier messages" onPress={() => liveChat.loadMoreChat(25)} />
            </View>
          ) : null}

          {!isLive && state.offlinePreview ? (
            <GlassSheet variant="accent" className="mb-4 px-4 py-2.5" style={{ borderRadius: 18 }}>
              <Text className="text-[13px] text-foreground">
                Offline — new messages wait in the queue and deliver once on reconnect.
              </Text>
            </GlassSheet>
          ) : null}

          {grouped.length === 0 ? (
            isLive && liveChat.chatStatus === "LoadingFirstPage" ? (
              <View className="gap-2.5 py-4">
                {[false, true, false].map((mineShimmer, idx) => (
                  <View
                    key={idx}
                    className={`h-10 rounded-[16px] ${mineShimmer ? "w-[58%] self-end" : "w-[64%] self-start"}`}
                    style={{
                      backgroundColor: dark
                        ? mineShimmer
                          ? "rgba(232,106,146,0.22)"
                          : "rgba(255,255,255,0.08)"
                        : mineShimmer
                          ? "rgba(232,106,146,0.16)"
                          : "rgba(255,255,255,0.72)",
                    }}
                  />
                ))}
              </View>
            ) : (
              <EmptyInvitation
                title={`A quiet thread for ${selfName} & ${partnerName}`}
                message="Send a thought, a voice note, a photo, or drop a memory card right here."
                actionLabel="Say hello"
                onAction={() => setComposerSeed({ value: "Thinking of you.", nonce: Date.now() })}
              />
            )
          ) : (
            grouped.map((section) => (
              <View key={section.dateGroup} className="mb-4">
                <View
                  className="my-3 self-center rounded-full px-3.5 py-1"
                  style={{
                    backgroundColor: dark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.78)",
                    borderWidth: 1,
                    borderColor: dark ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.94)",
                  }}
                >
                  <Text className="font-display text-[12.5px] text-muted-foreground">
                    {section.dateGroup}
                  </Text>
                </View>

                <View className="gap-1.5">
                  {section.items.map((msg) => {
                    const mine = msg.author === selfName;
                    const quoted = msg.replyPreviewText
                      ? { author: "", body: msg.replyPreviewText }
                      : msg.replyToId
                        ? msgByIdMap.get(msg.replyToId)
                        : null;
                    const liveImgUri =
                      (msg.thumbR2Key && r2Urls[msg.thumbR2Key]) ||
                      (msg.r2Key && r2Urls[msg.r2Key]);
                    const voiceUrl = msg.r2Key ? r2Urls[msg.r2Key] : undefined;
                    const resolvedStatusLabel: "Queued" | "Sent" | "Delivered" | "Seen" | null =
                      !mine
                        ? null
                        : msg.deliveryState === "queued"
                          ? "Queued"
                          : msg.deliveryState === "sent"
                            ? "Sent"
                            : msg.deliveryState === "seen" && readReceiptsOn
                              ? "Seen"
                              : "Delivered";

                    return (
                      <ChatMessageBubble
                        key={msg.id}
                        msg={msg}
                        mine={mine}
                        partnerName={partnerName}
                        partnerAvatarSrc={partnerAvatarSrc}
                        quotedAuthor={quoted?.author ?? ""}
                        quotedBody={quoted?.body ?? null}
                        liveImgUri={liveImgUri}
                        voiceUrl={voiceUrl}
                        playing={playingMsgId === msg.id}
                        speedLabel={SPEEDS[speedIdx]}
                        resolvedStatusLabel={resolvedStatusLabel}
                        burstKey={burstMap[msg.id] ?? 0}
                        myFavoriteColor={myFavoriteColor}
                        dark={dark}
                        isLive={isLive}
                        onPressBubble={handlePressBubble}
                        onLongPressBubble={handleLongPressBubble}
                        onQuickHeart={handleQuickHeart}
                        onPlayVoice={togglePlayVoice}
                        onCycleSpeed={cycleSpeed}
                        onOpenCallHistory={openCallHistory}
                      />
                    );
                  })}
                </View>
              </View>
            ))
          )}

          {isLive && partnerTypingRes?.partnerTyping ? (
            <TypingDotsBubble partnerName={partnerName} />
          ) : null}
        </View>
      </ScrollView>

      <ChatComposer
        partnerName={partnerName}
        replyTo={replyTo}
        editingMsg={editingMsg}
        seedText={composerSeed}
        mediaError={mediaError}
        sendError={sendError}
        mediaBusy={mediaBusy}
        copiedToast={copiedToast}
        showAttachTray={showAttachTray}
        voicePreviewSec={voicePreviewSec}
        recording={recording}
        recordSeconds={recordSeconds}
        bottomComposerPad={bottomComposerPad}
        dark={dark}
        inputRef={inputRef}
        onComposerFocusChange={handleComposerFocusChange}
        onTypingSignal={handleTypingSignal}
        onSubmitText={handleSubmitText}
        onClearReply={handleClearReply}
        onCancelEdit={handleCancelEdit}
        onRetryQueue={handleRetryQueue}
        onToggleAttachTray={handleToggleAttachTray}
        onPickPhoto={handlePickPhotoCb}
        onShareCard={handleShareCardCb}
        onPickFile={handlePickFileCb}
        onStartRecording={handleStartRecCb}
        onStopRecording={handleStopRecCb}
        onStopAndSendRecording={handleStopAndSendRecCb}
        onDiscardVoice={handleDiscardVoiceCb}
        onSendVoice={handleSendVoiceCb}
      />

      {/* 32px Frosted Bottom iOS Peek & 56px Actions Sheet */}
      <Modal
        visible={Boolean(actionMsg)}
        transparent
        animationType="slide"
        onRequestClose={() => setActionMsg(null)}
      >
        <Pressable
          className="flex-1 justify-end bg-black/40"
          onPress={() => setActionMsg(null)}
        >
          <Pressable onPress={(e) => e.stopPropagation()}>
            <View
              className="px-5 pt-3"
              style={{
                backgroundColor: dark ? "#23102C" : "#FFF8F0",
                borderTopLeftRadius: 32,
                borderTopRightRadius: 32,
                borderTopWidth: 1,
                borderTopColor: dark ? "rgba(255,255,255,0.22)" : "#FFFFFF",
                paddingBottom: Math.max(24, insets.bottom + 14),
                ...(Platform.OS === "web"
                  ? ({
                      backdropFilter: "blur(26px) saturate(165%)",
                      WebkitBackdropFilter: "blur(26px) saturate(165%)",
                    } as object)
                  : null),
              }}
            >
              <View className="mb-3 h-1 w-10 self-center rounded-full bg-muted-foreground/30" />

              {actionMsg ? (
                <View className="gap-1.5">
                  {/* iOS Peek Preview Bubble */}
                  <GlassSheet
                    variant="elevated"
                    className="gap-1 px-4 py-3"
                    style={{ borderRadius: 22 }}
                  >
                    <Text className="text-[11px] font-semibold tracking-[1.2px] text-rose">
                      {actionMsg.author.toUpperCase()} · {actionMsg.timeLabel}
                    </Text>
                    <Text className="text-[14.5px] leading-5 text-foreground" numberOfLines={3}>
                      {actionMsg.deletedForBoth
                        ? "Message deleted"
                        : actionMsg.body || actionMsg.fileName || "Shared moment"}
                    </Text>
                  </GlassSheet>

                  <View
                    className="flex-row items-center justify-between rounded-full px-2.5 py-2"
                    style={{
                      backgroundColor: dark ? "rgba(44, 23, 58, 0.90)" : "rgba(255, 255, 255, 0.92)",
                      borderWidth: 1,
                      borderColor: dark ? "rgba(255, 224, 236, 0.16)" : "rgba(240, 220, 224, 0.95)",
                    }}
                  >
                    {CHAT_REACTION_OPTIONS.map((emoji) => {
                      const active =
                        toReactionEmoji(actionMsg.myReaction ?? actionMsg.reaction) === emoji;
                      return (
                        <SpringPressable
                          key={emoji}
                          accessibilityLabel={`React with ${emoji}`}
                          pressScale={0.82}
                          haptic={false}
                          onPress={() => {
                            heartBurstHaptic();
                            playSoundCue("petal");
                            triggerMessageReact(actionMsg, emoji);
                            setActionMsg(null);
                          }}
                          className="h-10 w-10 items-center justify-center rounded-full"
                          style={
                            active
                              ? {
                                  backgroundColor: dark
                                    ? "rgba(232, 117, 154, 0.28)"
                                    : "rgba(232, 106, 146, 0.18)",
                                  borderWidth: 1,
                                  borderColor: "rgba(232, 106, 146, 0.45)",
                                }
                              : undefined
                          }
                        >
                          <Text style={{ fontSize: 22, lineHeight: 26 }}>{emoji}</Text>
                        </SpringPressable>
                      );
                    })}
                  </View>

                  <View className="gap-2.5 pt-1">
                    {[
                      {
                        label: "Reply",
                        icon: "arrow.uturn.backward" as const,
                        onPress: () => {
                          setReplyTo(actionMsg);
                          setActionMsg(null);
                          setTimeout(() => inputRef.current?.focus(), 140);
                        },
                      },
                      ...(actionMsg.body && !actionMsg.deletedForBoth
                        ? [
                            {
                              label: "Copy message",
                              icon: "doc.on.doc" as const,
                              onPress: () => {
                                const webNav = (
                                  globalThis as unknown as {
                                    navigator?: {
                                      clipboard?: { writeText?: (txt: string) => Promise<void> };
                                    };
                                  }
                                ).navigator;
                                if (Platform.OS === "web" && webNav?.clipboard?.writeText) {
                                  void webNav.clipboard.writeText(actionMsg.body).catch(() => {});
                                }
                                setCopiedToast(true);
                                setTimeout(() => setCopiedToast(false), 1800);
                                setActionMsg(null);
                              },
                            },
                          ]
                        : []),
                      {
                        label: actionMsg.pinned ? "Unpin message" : "Pin to top",
                        icon: "pin" as const,
                        onPress: () => {
                          if (isLive && live.spaceId && live.actions.pinMessage) {
                            void live.actions
                              .pinMessage({
                                spaceId: live.spaceId,
                                messageId: actionMsg.id as Id<"messages">,
                                pinned: !actionMsg.pinned,
                              })
                              .catch(() => {});
                          } else {
                            togglePinMessage(actionMsg.id);
                          }
                          setActionMsg(null);
                        },
                      },
                      ...(actionMsg.author === selfName && !actionMsg.deletedForBoth
                        ? [
                            {
                              label: "Edit message",
                              icon: "pencil" as const,
                              onPress: () => {
                                setEditingMsg(actionMsg);
                                setComposerSeed({ value: actionMsg.body, nonce: Date.now() });
                                setActionMsg(null);
                                setTimeout(() => inputRef.current?.focus(), 140);
                              },
                            },
                          ]
                        : []),
                      {
                        label: "Delete for me",
                        icon: "trash" as const,
                        onPress: () => {
                          if (isLive && live.spaceId && live.actions.deleteMessage) {
                            void live.actions
                              .deleteMessage({
                                spaceId: live.spaceId,
                                messageId: actionMsg.id as Id<"messages">,
                                scope: "me",
                              })
                              .catch(() => {});
                          } else {
                            deleteChatMessage(actionMsg.id, "me");
                          }
                          setActionMsg(null);
                        },
                      },
                    ].map((act) => (
                      <SpringPressable
                        key={act.label}
                        pressScale={0.975}
                        onPress={act.onPress}
                        className="min-h-[54px] flex-row items-center justify-between rounded-[20px] px-4"
                        style={{
                          backgroundColor: dark ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.78)",
                          borderWidth: 1,
                          borderColor: dark ? "rgba(255,224,236,0.14)" : "#FFFFFF",
                        }}
                      >
                        <View className="flex-row items-center gap-3">
                          <SymbolView {...symbolProps(act.icon)} size={17} tintColor={colors.rose} />
                          <Text className="text-[15px] font-semibold text-foreground">{act.label}</Text>
                        </View>
                        <SymbolView {...symbolProps("chevron.right")} size={14} tintColor={colors.mutedForeground} />
                      </SpringPressable>
                    ))}

                    {actionMsg.author === selfName && !actionMsg.deletedForBoth ? (
                      !confirmDeleteBoth ? (
                        <SpringPressable
                          pressScale={0.975}
                          onPress={() => setConfirmDeleteBoth(true)}
                          className="min-h-[54px] flex-row items-center justify-between rounded-[20px] px-4"
                          style={{
                            backgroundColor: "rgba(201, 82, 94, 0.10)",
                            borderWidth: 1,
                            borderColor: "rgba(201, 82, 94, 0.25)",
                          }}
                        >
                          <View className="flex-row items-center gap-3">
                            <SymbolView {...symbolProps("trash")} size={17} tintColor={colors.destructive} />
                            <Text className="text-[15px] font-semibold text-destructive">Delete for both</Text>
                          </View>
                          <SymbolView {...symbolProps("chevron.right")} size={14} tintColor={colors.destructive} />
                        </SpringPressable>
                      ) : (
                        <GlassSheet variant="subtle" className="gap-2 p-3.5" style={{ borderRadius: 20 }}>
                          <Text className="text-[13px] text-foreground">
                            This removes the message for both {selfName} and {partnerName}.
                          </Text>
                          <QuietAction
                            label="Confirm delete for both"
                            onPress={() => {
                              if (isLive && live.spaceId && live.actions.deleteMessage) {
                                void live.actions
                                  .deleteMessage({
                                    spaceId: live.spaceId,
                                    messageId: actionMsg.id as Id<"messages">,
                                    scope: "both",
                                  })
                                  .catch(() => {});
                              } else {
                                deleteChatMessage(actionMsg.id, "both");
                              }
                              setConfirmDeleteBoth(false);
                              setActionMsg(null);
                            }}
                          />
                        </GlassSheet>
                      )
                    ) : null}
                  </View>
                </View>
              ) : null}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </RootShell>
  );
}
