import { AudioModule, RecordingPresets, setAudioModeAsync } from "expo-audio";
import { Platform } from "react-native";

import { MEDIA_CAPS, normalizeWaveform } from "./mediaCaps";

export interface RecordedVoiceNote {
  uri: string;
  mimeType: "audio/mp4" | "audio/webm" | "audio/aac";
  extension: "m4a" | "webm" | "aac";
  bytes: number;
  durationSec: number;
  waveform: number[];
}

export const VOICE_COMPRESSION_PROFILE = {
  bitRate: MEDIA_CAPS.voice.bitrateBps,
  numberOfChannels: MEDIA_CAPS.voice.channels,
  sampleRate: 24_000,
} as const;

type DomAudioStream = {
  getTracks: () => { stop: () => void }[];
};

type WebBlob = {
  size: number;
  arrayBuffer?: () => Promise<ArrayBuffer>;
};

type WebMediaGlobals = {
  navigator?: { mediaDevices?: { getUserMedia: (c: { audio: unknown }) => Promise<DomAudioStream> } };
  Blob?: new (parts: unknown[], opts?: { type?: string }) => WebBlob;
  MediaRecorder?: {
    new (s: DomAudioStream, opts: { mimeType?: string; audioBitsPerSecond: number }): {
      start: (ms?: number) => void;
      stop: () => void;
      ondataavailable: ((e: { data: { size: number } }) => void) | null;
      onstop: (() => void) | null;
    };
    isTypeSupported?: (m: string) => boolean;
  };
  AudioContext?: new () => {
    decodeAudioData: (buf: ArrayBuffer) => Promise<{ getChannelData: (ch: number) => Float32Array }>;
    close: () => Promise<void>;
  };
  URL?: { createObjectURL: (b: unknown) => string };
};

export interface ActiveVoiceRecorder {
  stop: () => Promise<RecordedVoiceNote>;
  cancel: () => Promise<void>;
}

async function computeWaveformFromAudioBytes(buf: ArrayBuffer): Promise<number[]> {
  const g = globalThis as unknown as WebMediaGlobals;
  if (!g.AudioContext) return normalizeWaveform([]);
  const ctx = new g.AudioContext();
  try {
    const decoded = await ctx.decodeAudioData(buf.slice(0));
    const channel = decoded.getChannelData(0);
    const step = Math.max(1, Math.floor(channel.length / 48));
    const peaks: number[] = [];
    for (let i = 0; i < channel.length; i += step) {
      let max = 0;
      for (let j = i; j < Math.min(channel.length, i + step); j++) {
        const abs = Math.abs(channel[j] ?? 0);
        if (abs > max) max = abs;
      }
      peaks.push(max);
    }
    return normalizeWaveform(peaks, 24);
  } catch {
    return normalizeWaveform([], 24);
  } finally {
    void ctx.close().catch(() => {});
  }
}

/**
 * Starts mono 24-32 kbps compressed voice recording (Opus on Web/Android PWA, AAC on iOS/Android native).
 */
export async function startVoiceRecording(): Promise<ActiveVoiceRecorder> {
  const startedAt = Date.now();

  if (Platform.OS === "web") {
    const g = globalThis as unknown as WebMediaGlobals;
    if (!g.navigator?.mediaDevices?.getUserMedia || !g.MediaRecorder || !g.URL || !g.Blob) {
      throw new Error("Microphone recording is not available in this browser.");
    }
    const stream = await g.navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
    });
    const mime =
      g.MediaRecorder.isTypeSupported?.("audio/mp4")
        ? "audio/mp4"
        : g.MediaRecorder.isTypeSupported?.("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : "audio/webm";
    const chunks: unknown[] = [];
    const recorder = new g.MediaRecorder(stream, {
      mimeType: mime,
      audioBitsPerSecond: VOICE_COMPRESSION_PROFILE.bitRate,
    });
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.start(200);

    const stopTracks = () => stream.getTracks().forEach((t) => t.stop());
    const BlobCtor = g.Blob;

    return {
      cancel: async () => {
        try {
          recorder.stop();
        } catch {}
        stopTracks();
      },
      stop: async () => {
        const blob = await new Promise<WebBlob>((resolve) => {
          recorder.onstop = () => resolve(new BlobCtor(chunks, { type: mime.split(";")[0] }));
          recorder.stop();
        });
        stopTracks();
        const durationSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        const arrayBuf = blob.arrayBuffer ? await blob.arrayBuffer() : new ArrayBuffer(0);
        // Race waveform extraction against a fast 160ms cap so voice send starts immediately without decode stall.
        const waveform = await Promise.race<number[]>([
          computeWaveformFromAudioBytes(arrayBuf),
          new Promise<number[]>((resolve) =>
            setTimeout(() => resolve(normalizeWaveform([], 24)), 160),
          ),
        ]);
        const url = g.URL!.createObjectURL(blob);
        const isMp4 = mime.startsWith("audio/mp4");
        return {
          uri: url,
          mimeType: isMp4 ? "audio/mp4" : "audio/webm",
          extension: isMp4 ? "m4a" : "webm",
          bytes: blob.size,
          durationSec,
          waveform,
        };
      },
    };
  }

  const perms = await AudioModule.requestRecordingPermissionsAsync();
  if (!perms.granted) {
    throw new Error("Microphone permission is needed to record a voice note.");
  }
  await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });

  const recorder = new AudioModule.AudioRecorder({
    ...RecordingPresets.LOW_QUALITY,
    sampleRate: VOICE_COMPRESSION_PROFILE.sampleRate,
    numberOfChannels: VOICE_COMPRESSION_PROFILE.numberOfChannels,
    bitRate: VOICE_COMPRESSION_PROFILE.bitRate,
  });
  await recorder.prepareToRecordAsync();
  recorder.record();

  return {
    cancel: async () => {
      await recorder.stop().catch(() => {});
    },
    stop: async () => {
      await recorder.stop();
      const status = recorder.getStatus();
      const uri = status.url ?? recorder.uri;
      if (!uri) throw new Error("Voice recording URI unavailable.");
      const res = await fetch(uri);
      const blob = await res.blob();
      const durationSec = Math.max(
        1,
        Math.round((status.durationMillis || Date.now() - startedAt) / 1000),
      );
      return {
        uri,
        mimeType: "audio/mp4",
        extension: "m4a",
        bytes: blob.size,
        durationSec,
        waveform: normalizeWaveform([], 24),
      };
    },
  };
}
