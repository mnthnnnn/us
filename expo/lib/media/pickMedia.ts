import * as DocumentPicker from "expo-document-picker";
import { SaveFormat, manipulateAsync } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";

import { compressClipForUpload, type PreparedClip } from "./compressClip";
import { compressPhotoForUpload, type PreparedPhoto } from "./compressPhoto";
import { MEDIA_CAPS } from "./mediaCaps";

export interface PickedDocumentFile {
  uri: string;
  name: string;
  mimeType: string;
  bytes: number;
  extension: string;
}

export interface RawPickedPhoto {
  uri: string;
  width: number;
  height: number;
  mimeType?: string;
}

async function resolveImageDimensions(
  uri: string,
  width?: number | null,
  height?: number | null,
): Promise<{ width: number; height: number }> {
  if (width && height && width > 0 && height > 0) {
    return { width, height };
  }
  const probe = await manipulateAsync(uri, [], { compress: 1, format: SaveFormat.JPEG });
  return { width: Math.max(1, probe.width), height: Math.max(1, probe.height) };
}

/**
 * Picks a photo immediately and returns its preview URI and exact natural dimensions
 * before compression or cropping so the UI can show an instant selected preview.
 */
export async function pickRawPhotoAsset(cropSquareHint = false): Promise<RawPickedPhoto | null> {
  if (Platform.OS !== "web") {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      throw new Error("Photo library permission is needed to choose a photo.");
    }
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: Platform.OS !== "web" && cropSquareHint,
    ...(Platform.OS !== "web" && cropSquareHint ? { aspect: [1, 1] as [number, number] } : {}),
    quality: 1,
    exif: false,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  const dims = await resolveImageDimensions(asset.uri, asset.width, asset.height);
  return {
    uri: asset.uri,
    width: dims.width,
    height: dims.height,
    mimeType: asset.mimeType ?? undefined,
  };
}

export async function pickAndCompressPhoto(
  keepOriginalQuality = false,
  cropSquare = false,
): Promise<PreparedPhoto | null> {
  const raw = await pickRawPhotoAsset(cropSquare);
  if (!raw) return null;

  let crop: { originX: number; originY: number; width: number; height: number } | undefined;
  if (cropSquare && Math.abs(raw.width - raw.height) > 2) {
    const side = Math.min(raw.width, raw.height);
    crop = {
      originX: Math.round((raw.width - side) / 2),
      originY: Math.round((raw.height - side) / 2),
      width: side,
      height: side,
    };
  }

  return compressPhotoForUpload({
    uri: raw.uri,
    width: raw.width,
    height: raw.height,
    crop,
    keepOriginalQuality,
  });
}

export async function pickAndCompressClip(): Promise<PreparedClip | null> {
  if (Platform.OS !== "web") {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      throw new Error("Photo library permission is needed to choose a clip.");
    }
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["videos"],
    allowsEditing: true,
    videoMaxDuration: MEDIA_CAPS.clip.maxDurationSec,
    videoQuality: ImagePicker.UIImagePickerControllerQualityType.Low,
    videoExportPreset: ImagePicker.VideoExportPreset.H264_960x540,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  const rawDur = asset.duration;
  const durationSec =
    typeof rawDur === "number" && rawDur > 0 ? (rawDur > 300 ? rawDur / 1000 : rawDur) : undefined;
  const guessedMime =
    asset.mimeType ??
    (asset.fileName?.toLowerCase().endsWith(".mov") ? "video/quicktime" : undefined);
  return compressClipForUpload({
    uri: asset.uri,
    width: asset.width,
    height: asset.height,
    durationSec,
    mimeType: guessedMime,
  });
}

export async function pickDocumentForUpload(): Promise<PickedDocumentFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    copyToCacheDirectory: true,
    multiple: false,
    type: ["application/pdf", "text/plain", "image/*"],
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  const res = await fetch(asset.uri);
  const blob = await res.blob();
  if (blob.size > MEDIA_CAPS.file.maxUploadBytes) {
    throw new Error("File exceeds the 10 MB upload limit.");
  }
  const mimeType = asset.mimeType || blob.type || "application/pdf";
  const extMatch = /\.([a-zA-Z0-9]+)$/.exec(asset.name);
  return {
    uri: asset.uri,
    name: asset.name,
    mimeType,
    bytes: blob.size,
    extension: extMatch?.[1]?.toLowerCase() || "pdf",
  };
}
