import * as DocumentPicker from "expo-document-picker";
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

export async function pickAndCompressPhoto(
  keepOriginalQuality = false,
  cropSquare = false,
): Promise<PreparedPhoto | null> {
  if (Platform.OS !== "web") {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      throw new Error("Photo library permission is needed to choose a photo.");
    }
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: cropSquare,
    ...(cropSquare ? { aspect: [1, 1] as [number, number] } : {}),
    quality: 1,
    exif: false,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  return compressPhotoForUpload({
    uri: asset.uri,
    width: asset.width,
    height: asset.height,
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
    videoQuality: ImagePicker.UIImagePickerControllerQualityType.Medium,
    videoExportPreset: ImagePicker.VideoExportPreset.H264_1280x720,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  return compressClipForUpload({
    uri: asset.uri,
    width: asset.width,
    height: asset.height,
    durationSec: asset.duration ? asset.duration / 1000 : undefined,
    mimeType: asset.mimeType ?? undefined,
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
    throw new Error("File exceeds the 25 MB upload limit.");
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
