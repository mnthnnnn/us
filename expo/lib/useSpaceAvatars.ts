import { useMemo } from "react";

import { usePreviewPhotoUri } from "@/features/local-preview-media";
import { useDemo } from "@/lib/demo-store";
import { useLiveUs } from "@/lib/useLiveUs";
import { useR2Urls } from "@/lib/useR2Urls";

export interface AvatarImageSource {
  uri: string;
}

/**
 * Resolves live signed R2 avatar URLs (with optimistic local preview and sample fallback)
 * so Manthan and Saee's profile photos stay synchronized across Home, Chat, Calls, Widgets, Diary, and Us.
 */
export function useSpaceAvatars(localSelfPreviewUri?: string) {
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state } = useDemo();

  const isSaee = isLive
    ? (live.selfName ?? "").toLowerCase().includes("saee")
    : state.viewer === "saee";
  const selfRole = isSaee ? "saee" : "manthan";
  const partnerRole = isSaee ? "manthan" : "saee";

  const selfLocal = state.profiles[selfRole];
  const partnerLocal = state.profiles[partnerRole];
  const previewSelf = usePreviewPhotoUri(selfRole);
  const previewPartner = usePreviewPhotoUri(partnerRole);

  const selfKey = live.spaceData?.profile?.avatarR2Key ?? live.warmSelfAvatarKey;
  const partnerKey =
    live.spaceData?.partner?.avatarR2Key ??
    live.spaceData?.partnerPreset?.avatarR2Key ??
    live.warmPartnerAvatarKey;

  const r2Urls = useR2Urls(
    live.spaceId,
    useMemo(() => [selfKey, partnerKey], [selfKey, partnerKey]),
  );

  const selfAvatarUrl = selfKey ? r2Urls[selfKey] : undefined;
  const partnerAvatarUrl = partnerKey ? r2Urls[partnerKey] : undefined;

  const selfAvatarSrc: AvatarImageSource | null = useMemo(() => {
    if (localSelfPreviewUri) return { uri: localSelfPreviewUri };
    if (isLive && selfAvatarUrl) return { uri: selfAvatarUrl };
    if (selfLocal.localAvatarUri) return { uri: selfLocal.localAvatarUri };
    if (!isLive && previewSelf.uri) return { uri: previewSelf.uri };
    return null;
  }, [isLive, localSelfPreviewUri, previewSelf.uri, selfAvatarUrl, selfLocal.localAvatarUri]);

  const partnerAvatarSrc: AvatarImageSource | null = useMemo(() => {
    if (isLive && partnerAvatarUrl) return { uri: partnerAvatarUrl };
    if (!isLive && partnerLocal.localAvatarUri) return { uri: partnerLocal.localAvatarUri };
    if (!isLive && previewPartner.uri) return { uri: previewPartner.uri };
    return null;
  }, [isLive, partnerAvatarUrl, partnerLocal.localAvatarUri, previewPartner.uri]);

  return {
    isLive,
    isSaee,
    selfAvatarSrc,
    partnerAvatarSrc,
    selfAvatarUrl,
    partnerAvatarUrl,
  };
}
