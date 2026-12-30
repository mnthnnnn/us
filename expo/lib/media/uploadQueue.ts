import AsyncStorage from "@react-native-async-storage/async-storage";

const QUEUE_KEY = "us.r2.upload-queue.v1";
const MULTIPART_THRESHOLD_BYTES = 12 * 1024 * 1024;
const PART_SIZE_BYTES = 5 * 1024 * 1024;

export interface QueuedMediaUpload {
  id: string;
  spaceId: string;
  category: "photo" | "thumb" | "clip" | "voice" | "file";
  title: string;
  localUri: string;
  mimeType: string;
  bytes: number;
  width?: number;
  height?: number;
  durationSec?: number;
  extension: string;
  status: "queued" | "uploading" | "failed" | "completed";
  progress: number;
  attempts: number;
  objectKey?: string;
  uploadId?: string;
  completedParts?: { partNumber: number; etag: string }[];
  error?: string;
  createdAt: number;
}

export interface R2UploadClient {
  requestUploadUrl: (args: {
    spaceId: never;
    category: QueuedMediaUpload["category"];
    mimeType: string;
    bytes: number;
    width?: number;
    height?: number;
    durationSec?: number;
    extension: string;
  }) => Promise<{ uploadUrl: string; objectKey: string; expiresAt: number }>;
  startMultipartUpload?: (args: {
    spaceId: never;
    category: "clip" | "file";
    mimeType: string;
    bytes: number;
    width?: number;
    height?: number;
    durationSec?: number;
    extension: string;
  }) => Promise<{ uploadId: string; objectKey: string }>;
  getMultipartPartUrl?: (args: {
    spaceId: never;
    objectKey: string;
    uploadId: string;
    partNumber: number;
  }) => Promise<{ uploadUrl: string; expiresAt: number }>;
  finishMultipartUpload?: (args: {
    spaceId: never;
    objectKey: string;
    uploadId: string;
    parts: { partNumber: number; etag: string }[];
  }) => Promise<{ objectKey: string }>;
}

export async function loadUploadQueue(): Promise<QueuedMediaUpload[]> {
  try {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as QueuedMediaUpload[]) : [];
  } catch {
    return [];
  }
}

export async function saveUploadQueue(items: QueuedMediaUpload[]): Promise<void> {
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(items.slice(0, 40))).catch(() => {});
}

export async function updateQueuedItem(
  id: string,
  patch: Partial<QueuedMediaUpload>,
): Promise<QueuedMediaUpload[]> {
  const current = await loadUploadQueue();
  const next = current.map((it) => (it.id === id ? { ...it, ...patch } : it));
  await saveUploadQueue(next);
  return next;
}

export async function removeQueuedUpload(id: string): Promise<QueuedMediaUpload[]> {
  const current = await loadUploadQueue();
  const next = current.filter((it) => it.id !== id);
  await saveUploadQueue(next);
  return next;
}

export async function enqueueUpload(
  item: Omit<QueuedMediaUpload, "status" | "progress" | "attempts" | "createdAt">,
): Promise<QueuedMediaUpload[]> {
  const current = await loadUploadQueue();
  const existing = current.find((x) => x.id === item.id);
  const next: QueuedMediaUpload = {
    ...(existing ?? {}),
    ...item,
    status: "queued",
    progress: existing?.progress ?? 0,
    attempts: existing?.attempts ?? 0,
    error: undefined,
    createdAt: existing?.createdAt ?? Date.now(),
  };
  const updated = [next, ...current.filter((x) => x.id !== item.id)];
  await saveUploadQueue(updated);
  return updated;
}

/**
 * Uploads a compressed local file directly to Cloudflare R2 using a short-lived signed PUT URL.
 */
export async function uploadFileToSignedR2Url(params: {
  uploadUrl: string;
  localUri: string;
  mimeType: string;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}): Promise<void> {
  const res = await fetch(params.localUri);
  const blob = await res.blob();
  params.onProgress?.(0.08);

  // Use XMLHttpRequest on web when available for real byte-level 0->100% upload progress.
  type XhrCtor = new () => {
    open: (m: string, u: string) => void;
    setRequestHeader: (k: string, v: string) => void;
    send: (b: unknown) => void;
    abort: () => void;
    status: number;
    upload?: { onprogress?: (ev: { lengthComputable: boolean; loaded: number; total: number }) => void };
    onload?: () => void;
    onerror?: () => void;
    onabort?: () => void;
  };
  const Xhr = (globalThis as unknown as { XMLHttpRequest?: XhrCtor }).XMLHttpRequest;
  if (typeof Xhr === "function") {
    await new Promise<void>((resolve, reject) => {
      const xhr = new Xhr();
      xhr.open("PUT", params.uploadUrl);
      xhr.setRequestHeader("Content-Type", params.mimeType);
      if (xhr.upload) {
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable && ev.total > 0) {
            params.onProgress?.(0.1 + 0.88 * Math.min(1, ev.loaded / ev.total));
          }
        };
      }
      if (params.signal) {
        params.signal.addEventListener("abort", () => xhr.abort(), { once: true });
      }
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          params.onProgress?.(1);
          resolve();
        } else {
          reject(new Error(`R2 upload failed with status ${xhr.status}`));
        }
      };
      xhr.onerror = () => reject(new Error("Network error during upload — tap retry."));
      xhr.onabort = () => reject(new Error("Upload cancelled."));
      xhr.send(blob);
    });
    return;
  }

  const putRes = await fetch(params.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": params.mimeType },
    body: blob,
    signal: params.signal,
  });

  if (!putRes.ok) {
    throw new Error(`R2 upload failed with status ${putRes.status}`);
  }
  params.onProgress?.(1);
}

/**
 * Resumable R2 upload with multipart resume (for >= 5 MB clips/files) + exponential backoff retry.
 * Stores completed part ETags & uploadId in AsyncStorage so interrupted uploads continue where they stopped.
 */
export async function uploadWithResume(
  client: R2UploadClient,
  item: Omit<QueuedMediaUpload, "status" | "progress" | "attempts" | "createdAt">,
  onProgress?: (fraction: number) => void,
): Promise<string> {
  await enqueueUpload(item);
  await updateQueuedItem(item.id, { status: "uploading", progress: 0.05 });

  let lastError: unknown = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await updateQueuedItem(item.id, { attempts: attempt, status: "uploading" });

      const useMultipart =
        item.bytes >= MULTIPART_THRESHOLD_BYTES &&
        (item.category === "clip" || item.category === "file") &&
        Boolean(client.startMultipartUpload && client.getMultipartPartUrl && client.finishMultipartUpload);

      if (useMultipart && client.startMultipartUpload && client.getMultipartPartUrl && client.finishMultipartUpload) {
        const res = await fetch(item.localUri);
        const blob = await res.blob();
        const existingQueue = await loadUploadQueue();
        const existing = existingQueue.find((x) => x.id === item.id);

        let objectKey = existing?.objectKey;
        let uploadId = existing?.uploadId;
        const completedParts = [...(existing?.completedParts ?? [])];

        if (!objectKey || !uploadId) {
          const started = await client.startMultipartUpload({
            spaceId: item.spaceId as never,
            category: item.category as "clip" | "file",
            mimeType: item.mimeType,
            bytes: blob.size,
            width: item.width,
            height: item.height,
            durationSec: item.durationSec,
            extension: item.extension,
          });
          objectKey = started.objectKey;
          uploadId = started.uploadId;
          await updateQueuedItem(item.id, { objectKey, uploadId });
        }

        const totalParts = Math.ceil(blob.size / PART_SIZE_BYTES);
        for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
          if (completedParts.some((p) => p.partNumber === partNumber)) continue;
          const start = (partNumber - 1) * PART_SIZE_BYTES;
          const end = Math.min(blob.size, start + PART_SIZE_BYTES);
          const slice = blob.slice(start, end);
          const { uploadUrl } = await client.getMultipartPartUrl({
            spaceId: item.spaceId as never,
            objectKey,
            uploadId,
            partNumber,
          });
          const putPart = await fetch(uploadUrl, {
            method: "PUT",
            body: slice,
          });
          if (!putPart.ok) {
            throw new Error(`Part ${partNumber} upload failed (${putPart.status})`);
          }
          const etag = putPart.headers.get("etag") ?? putPart.headers.get("ETag") ?? `"part-${partNumber}"`;
          completedParts.push({ partNumber, etag });
          const fraction = Number((partNumber / totalParts).toFixed(2));
          await updateQueuedItem(item.id, { completedParts, progress: fraction });
          onProgress?.(fraction);
        }

        await client.finishMultipartUpload({
          spaceId: item.spaceId as never,
          objectKey,
          uploadId,
          parts: completedParts,
        });
        await updateQueuedItem(item.id, { status: "completed", progress: 1, error: undefined });
        onProgress?.(1);
        return objectKey;
      }

      const signed = await client.requestUploadUrl({
        spaceId: item.spaceId as never,
        category: item.category,
        mimeType: item.mimeType,
        bytes: item.bytes,
        width: item.width,
        height: item.height,
        durationSec: item.durationSec,
        extension: item.extension,
      });

      await uploadFileToSignedR2Url({
        uploadUrl: signed.uploadUrl,
        localUri: item.localUri,
        mimeType: item.mimeType,
        onProgress: (p) => {
          onProgress?.(p);
          void updateQueuedItem(item.id, { progress: p, objectKey: signed.objectKey });
        },
      });

      await updateQueuedItem(item.id, {
        status: "completed",
        progress: 1,
        objectKey: signed.objectKey,
        error: undefined,
      });
      return signed.objectKey;
    } catch (err) {
      lastError = err;
      await updateQueuedItem(item.id, {
        status: attempt === 3 ? "failed" : "queued",
        error: err instanceof Error ? err.message : "Upload interrupted",
      });
      if (attempt < 3) {
        await new Promise<void>((r) => setTimeout(r, 750 * attempt));
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Upload failed after retries.");
}
