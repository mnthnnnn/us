import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { ProgressRing } from "@/components/native/ProgressRing";
import {
  AppBack,
  EmptyInvitation,
  PageTitle,
  PaperPage,
  QuietAction,
  UsCard,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { softErrorHaptic, success, tick } from "@/lib/haptics";
import {
  loadUploadQueue,
  removeQueuedUpload,
  saveUploadQueue,
  type QueuedMediaUpload,
} from "@/lib/media/uploadQueue";
import { useR2UploadClient } from "@/lib/media/useR2UploadClient";
import { useLiveUs } from "@/lib/useLiveUs";

export default function UploadQueueScreen() {
  const live = useLiveUs();
  const { state } = useDemo();
  const uploader = useR2UploadClient(live.spaceId);
  const [queue, setQueue] = useState<QueuedMediaUpload[]>([]);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [retryErr, setRetryErr] = useState<string | null>(null);

  useEffect(() => {
    if (!live.isLive) return;
    loadUploadQueue().then(setQueue).catch(() => {});
    const id = setInterval(() => {
      loadUploadQueue().then(setQueue).catch(() => {});
    }, 1500);
    return () => clearInterval(id);
  }, [live.isLive]);

  const rawById = new Map(queue.map((q) => [q.id, q]));

  const items = live.isLive
    ? queue.map((q) => ({
        id: q.id,
        kind: q.category,
        title: q.title || q.category,
        status: q.status,
        progress: q.progress,
        error: q.error,
        isLiveItem: true,
      }))
    : state.uploadQueue.map((u) => ({
        ...u,
        error: undefined as string | undefined,
        isLiveItem: false,
      }));

  const handleRetryItem = async (id: string) => {
    const raw = rawById.get(id);
    if (!raw || !live.spaceId) return;
    tick();
    setRetryingId(id);
    setRetryErr(null);
    try {
      await uploader.retryQueuedUpload(raw);
      success();
      const refreshed = await loadUploadQueue();
      setQueue(refreshed);
    } catch (err) {
      softErrorHaptic();
      setRetryErr(err instanceof Error ? err.message : "Could not resume upload yet — try again on stronger signal.");
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <PaperPage>
      <AppBack />
      <PageTitle
        eyebrow="Media pipeline"
        title="Upload queue"
        detail="Resumable uploads continue with exponential backoff and multipart resume — nothing is silently lost."
      />

      {retryErr ? (
        <UsCard className="mb-3 p-3.5">
          <Text className="text-[13px] text-rose">{retryErr}</Text>
        </UsCard>
      ) : null}

      {live.isLive && queue.some((q) => q.status === "completed") ? (
        <View className="mb-4">
          <QuietAction
            label="Clear completed"
            icon="checkmark.circle"
            onPress={() => {
              tick();
              const remaining = queue.filter((q) => q.status !== "completed");
              setQueue(remaining);
              void saveUploadQueue(remaining);
            }}
          />
        </View>
      ) : null}

      {items.length === 0 ? (
        <EmptyInvitation
          title="Everything is synced"
          message="Any photo, clip, or voice note waiting for signal will appear here."
        />
      ) : (
        <View className="gap-3">
          {items.map((item) => (
            <UsCard key={item.id} className="flex-row items-center justify-between gap-3">
              <View className="flex-1 gap-1.5">
                <Text className="text-[12px] font-semibold text-muted-foreground">
                  {item.kind.toUpperCase()}
                </Text>
                <Text className="font-display text-[18px] text-foreground">{item.title}</Text>
                <Text className="text-[13px] capitalize text-muted-foreground">
                  Status: {retryingId === item.id ? "retrying..." : item.status}
                  {item.error ? ` · ${item.error}` : ""}
                </Text>
                {item.isLiveItem ? (
                  <View className="flex-row flex-wrap gap-2 pt-0.5">
                    {(item.status === "failed" || item.status === "queued") ? (
                      <QuietAction
                        label={retryingId === item.id ? "Retrying..." : "Retry upload"}
                        icon="arrow.clockwise"
                        onPress={() => {
                          if (retryingId !== item.id) {
                            void handleRetryItem(item.id);
                          }
                        }}
                      />
                    ) : null}
                    <QuietAction
                      label="Dismiss"
                      onPress={() => {
                        success();
                        void removeQueuedUpload(item.id).then(setQueue);
                      }}
                    />
                  </View>
                ) : null}
              </View>
              <ProgressRing progress={item.progress} size={48} />
            </UsCard>
          ))}
        </View>
      )}
    </PaperPage>
  );
}
