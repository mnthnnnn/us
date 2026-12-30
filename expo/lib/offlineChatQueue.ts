import AsyncStorage from "@react-native-async-storage/async-storage";

export interface QueuedChatItem {
  clientId: string;
  spaceId: string;
  type: "text" | "photo" | "video" | "file" | "voice" | "rich_card";
  body: string;
  r2Key?: string;
  thumbR2Key?: string;
  mimeType?: string;
  bytes?: number;
  durationSec?: number;
  waveform?: number[];
  replyToId?: string;
  replyPreviewText?: string;
  cardRef?: { kind: string; title: string; subtitle: string; route: string };
  createdAt: number;
}

const KEY_PREFIX = "us.offline.chat.queue.v1.";

export async function loadOfflineChatQueue(spaceId: string): Promise<QueuedChatItem[]> {
  try {
    const raw = await AsyncStorage.getItem(`${KEY_PREFIX}${spaceId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedChatItem[]) : [];
  } catch {
    return [];
  }
}

export async function saveOfflineChatQueue(
  spaceId: string,
  items: QueuedChatItem[],
): Promise<void> {
  try {
    if (items.length === 0) {
      await AsyncStorage.removeItem(`${KEY_PREFIX}${spaceId}`);
      return;
    }
    await AsyncStorage.setItem(`${KEY_PREFIX}${spaceId}`, JSON.stringify(items));
  } catch {
    // Ignore storage write errors cleanly
  }
}

export async function enqueueOfflineChatMessage(item: QueuedChatItem): Promise<QueuedChatItem[]> {
  const existing = await loadOfflineChatQueue(item.spaceId);
  if (existing.some((x) => x.clientId === item.clientId)) return existing;
  const next = [...existing, item];
  await saveOfflineChatQueue(item.spaceId, next);
  return next;
}

export async function removeOfflineChatMessage(
  spaceId: string,
  clientId: string,
): Promise<QueuedChatItem[]> {
  const existing = await loadOfflineChatQueue(spaceId);
  const next = existing.filter((x) => x.clientId !== clientId);
  await saveOfflineChatQueue(spaceId, next);
  return next;
}
