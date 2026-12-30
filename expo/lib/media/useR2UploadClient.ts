import { useAction } from "convex/react";
import { useMemo } from "react";

import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { primeR2Url } from "@/lib/useR2Urls";
import type { PreparedClip } from "./compressClip";
import type { PreparedPhoto } from "./compressPhoto";
import type { PickedDocumentFile } from "./pickMedia";
import { uploadWithResume, type QueuedMediaUpload, type R2UploadClient } from "./uploadQueue";
import type { RecordedVoiceNote } from "./voiceNote";

export function useR2UploadClient(spaceId: Id<"spaces"> | undefined) {
  const requestUploadUrl = useAction(api.media.requestUploadUrl);
  const startMultipartUpload = useAction(api.media.startMultipartUpload);
  const getMultipartPartUrl = useAction(api.media.getMultipartPartUrl);
  const finishMultipartUpload = useAction(api.media.finishMultipartUpload);

  const client: R2UploadClient = useMemo(
    () => ({
      requestUploadUrl: (args) => requestUploadUrl(args),
      startMultipartUpload: (args) => startMultipartUpload(args),
      getMultipartPartUrl: (args) => getMultipartPartUrl(args),
      finishMultipartUpload: (args) => finishMultipartUpload(args),
    }),
    [finishMultipartUpload, getMultipartPartUrl, requestUploadUrl, startMultipartUpload],
  );

  return useMemo(() => {
    const uploadPhoto = async (
      photo: PreparedPhoto,
      title: string,
      onProgress?: (f: number) => void,
    ) => {
      if (!spaceId) throw new Error("Space is required.");
      const idBase = `up-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const thumbKey = await uploadWithResume(
        client,
        {
          id: `${idBase}-thumb`,
          spaceId,
          category: "thumb",
          title: `${title} (thumb)`,
          localUri: photo.thumbUri,
          mimeType: photo.thumbMimeType,
          bytes: photo.thumbBytes,
          width: photo.thumbWidth,
          height: photo.thumbHeight,
          extension: photo.thumbExtension,
        },
        (p) => onProgress?.(p * 0.25),
      );
      primeR2Url(thumbKey, photo.thumbUri);
      const r2Key = await uploadWithResume(
        client,
        {
          id: idBase,
          spaceId,
          category: "photo",
          title,
          localUri: photo.uri,
          mimeType: photo.mimeType,
          bytes: photo.bytes,
          width: photo.width,
          height: photo.height,
          extension: photo.extension,
        },
        (p) => onProgress?.(0.25 + p * 0.75),
      );
      primeR2Url(r2Key, photo.uri);
      return { r2Key, thumbR2Key: thumbKey, bytes: photo.bytes, blurhash: photo.blurPlaceholder };
    };

    const uploadClip = async (
      clip: PreparedClip,
      title: string,
      onProgress?: (f: number) => void,
    ) => {
      if (!spaceId) throw new Error("Space is required.");
      const idBase = `up-clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const posterR2Key = await uploadWithResume(
        client,
        {
          id: `${idBase}-poster`,
          spaceId,
          category: "thumb",
          title: `${title} (poster)`,
          localUri: clip.posterUri,
          mimeType: clip.posterMimeType,
          bytes: clip.posterBytes,
          width: Math.min(400, clip.width),
          height: Math.min(400, clip.height),
          extension: clip.posterExtension,
        },
        (p) => onProgress?.(p * 0.2),
      );
      primeR2Url(posterR2Key, clip.posterUri);
      const r2Key = await uploadWithResume(
        client,
        {
          id: idBase,
          spaceId,
          category: "clip",
          title,
          localUri: clip.uri,
          mimeType: clip.mimeType,
          bytes: clip.bytes,
          width: clip.width,
          height: clip.height,
          durationSec: clip.durationSec,
          extension: clip.extension,
        },
        (p) => onProgress?.(0.2 + p * 0.8),
      );
      primeR2Url(r2Key, clip.uri);
      return { r2Key, posterR2Key, bytes: clip.bytes };
    };

    const uploadVoice = async (
      voice: RecordedVoiceNote,
      onProgress?: (f: number) => void,
    ) => {
      if (!spaceId) throw new Error("Space is required.");
      const r2Key = await uploadWithResume(
        client,
        {
          id: `up-voice-${Date.now()}`,
          spaceId,
          category: "voice",
          title: `Voice note (${voice.durationSec}s)`,
          localUri: voice.uri,
          mimeType: voice.mimeType,
          bytes: voice.bytes,
          durationSec: voice.durationSec,
          extension: voice.extension,
        },
        onProgress,
      );
      primeR2Url(r2Key, voice.uri);
      return { r2Key };
    };

    const uploadDocument = async (
      file: PickedDocumentFile,
      onProgress?: (f: number) => void,
    ) => {
      if (!spaceId) throw new Error("Space is required.");
      const r2Key = await uploadWithResume(
        client,
        {
          id: `up-file-${Date.now()}`,
          spaceId,
          category: "file",
          title: file.name,
          localUri: file.uri,
          mimeType: file.mimeType,
          bytes: file.bytes,
          extension: file.extension,
        },
        onProgress,
      );
      return { r2Key };
    };

    const retryQueuedUpload = async (
      item: QueuedMediaUpload,
      onProgress?: (f: number) => void,
    ) => {
      if (!spaceId) throw new Error("Space is required.");
      const { status: _s, progress: _p, attempts: _a, createdAt: _c, error: _e, ...base } = item;
      return uploadWithResume(client, base, onProgress);
    };

    return { uploadPhoto, uploadClip, uploadVoice, uploadDocument, retryQueuedUpload };
  }, [client, spaceId]);
}
