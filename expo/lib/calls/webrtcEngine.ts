import { Platform } from "react-native";
import { startGentleRingtone } from "@/lib/sound";

export interface IceServerItem {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface RtcStreamHandle {
  getTracks: () => RtcTrackHandle[];
  getAudioTracks: () => RtcTrackHandle[];
  getVideoTracks: () => RtcTrackHandle[];
  toURL?: () => string;
}

export interface RtcTrackHandle {
  kind: "audio" | "video" | string;
  enabled: boolean;
  stop: () => void;
}

interface RtcPeerHandle {
  iceConnectionState: string;
  connectionState: string;
  localDescription: { type: string; sdp: string } | null;
  remoteDescription: { type: string; sdp: string } | null;
  addTrack: (track: RtcTrackHandle, stream: RtcStreamHandle) => void;
  getSenders?: () => { track?: RtcTrackHandle | null; replaceTrack?: (t: RtcTrackHandle | null) => Promise<void> }[];
  createOffer: (opts?: { iceRestart?: boolean }) => Promise<{ type: string; sdp: string }>;
  createAnswer: () => Promise<{ type: string; sdp: string }>;
  setLocalDescription: (desc: { type: string; sdp: string }) => Promise<void>;
  setRemoteDescription: (desc: { type: string; sdp: string }) => Promise<void>;
  addIceCandidate: (cand: unknown) => Promise<void>;
  close: () => void;
  onicecandidate: ((ev: { candidate: unknown }) => void) | null;
  ontrack: ((ev: { streams?: RtcStreamHandle[] }) => void) | null;
  onconnectionstatechange: (() => void) | null;
  oniceconnectionstatechange: (() => void) | null;
}

type RtcGlobal = {
  RTCPeerConnection?: new (cfg: { iceServers: IceServerItem[] }) => RtcPeerHandle;
  navigator?: {
    mediaDevices?: {
      getUserMedia: (c: { audio: boolean; video: boolean | { facingMode: string } }) => Promise<RtcStreamHandle>;
    };
  };
  AudioContext?: new () => {
    createOscillator: () => {
      type: string;
      frequency: { value: number };
      connect: (d: unknown) => void;
      start: () => void;
      stop: () => void;
    };
    createGain: () => { gain: { value: number }; connect: (d: unknown) => void };
    destination: unknown;
    close: () => Promise<void>;
  };
  document?: {
    hidden?: boolean;
    addEventListener?: (ev: string, cb: () => void) => void;
    removeEventListener?: (ev: string, cb: () => void) => void;
  };
};

export function isWebRtcAvailable(): boolean {
  const g = globalThis as unknown as RtcGlobal;
  return Boolean(g.RTCPeerConnection && g.navigator?.mediaDevices?.getUserMedia);
}

export async function createPeerSession(params: {
  iceServers: IceServerItem[];
  mode: "audio" | "video";
  facingMode?: "user" | "environment";
  onIceCandidate: (candidateJson: string) => void;
  onRemoteStream: (stream: RtcStreamHandle) => void;
  onConnectionState: (state: string) => void;
}): Promise<{
  pc: RtcPeerHandle;
  localStream: RtcStreamHandle;
}> {
  const g = globalThis as unknown as RtcGlobal;
  if (!g.RTCPeerConnection || !g.navigator?.mediaDevices?.getUserMedia) {
    throw new Error(
      Platform.OS === "web"
        ? "WebRTC is unavailable in this browser."
        : "Native WebRTC media requires the custom dev/APK build.",
    );
  }

  const localStream = await g.navigator.mediaDevices.getUserMedia({
    audio: true,
    video: params.mode === "video" ? { facingMode: params.facingMode ?? "user" } : false,
  });

  const pc = new g.RTCPeerConnection({ iceServers: params.iceServers });
  for (const track of localStream.getTracks()) {
    pc.addTrack(track, localStream);
  }

  pc.onicecandidate = (ev) => {
    if (ev.candidate) {
      params.onIceCandidate(JSON.stringify(ev.candidate));
    }
  };
  pc.ontrack = (ev) => {
    if (ev.streams?.[0]) {
      params.onRemoteStream(ev.streams[0]);
    }
  };
  pc.onconnectionstatechange = () => {
    params.onConnectionState(pc.connectionState || pc.iceConnectionState);
  };
  pc.oniceconnectionstatechange = () => {
    params.onConnectionState(pc.connectionState || pc.iceConnectionState);
  };

  return { pc, localStream };
}

export async function switchCameraFacing(
  pc: RtcPeerHandle,
  currentStream: RtcStreamHandle | null,
  nextFacing: "user" | "environment",
): Promise<RtcStreamHandle | null> {
  const g = globalThis as unknown as RtcGlobal;
  if (!g.navigator?.mediaDevices?.getUserMedia) return null;

  const newVideoStream = await g.navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: nextFacing },
  });
  const newTrack = newVideoStream.getVideoTracks()[0];
  if (!newTrack) return null;

  const sender = pc.getSenders?.().find((s) => s.track?.kind === "video");
  if (sender?.replaceTrack) {
    await sender.replaceTrack(newTrack);
  }
  for (const old of currentStream?.getVideoTracks() ?? []) {
    old.stop();
  }
  return newVideoStream;
}

/**
 * Plays a gentle warm chime loop on Web Audio for incoming/outgoing ringing, stopping cleanly on dispose.
 */
export function startGentleRingChime(
  kind: "outgoing" | "incoming",
  callerLabel?: string,
): () => void {
  return startGentleRingtone(kind, callerLabel);
}
