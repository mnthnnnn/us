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
  id?: string;
  kind: "audio" | "video" | string;
  enabled: boolean;
  readyState?: string;
  stop: () => void;
}

type RtcReceiverHandle = {
  track?: RtcTrackHandle | null;
  playoutDelayHint?: number;
  jitterBufferTarget?: number;
};

export interface RtcPeerHandle {
  iceConnectionState: string;
  connectionState: string;
  signalingState?: string;
  localDescription: { type: string; sdp: string } | null;
  remoteDescription: { type: string; sdp: string } | null;
  addTrack: (track: RtcTrackHandle, stream: RtcStreamHandle) => void;
  getSenders?: () => { track?: RtcTrackHandle | null; replaceTrack?: (t: RtcTrackHandle | null) => Promise<void> }[];
  getReceivers?: () => RtcReceiverHandle[];
  createOffer: (opts?: { iceRestart?: boolean }) => Promise<{ type: string; sdp: string }>;
  createAnswer: () => Promise<{ type: string; sdp: string }>;
  setLocalDescription: (desc: { type: string; sdp: string }) => Promise<void>;
  setRemoteDescription: (desc: { type: string; sdp: string }) => Promise<void>;
  addIceCandidate: (cand: unknown) => Promise<void>;
  setConfiguration?: (cfg: { iceServers: IceServerConfig[]; iceTransportPolicy?: "all" | "relay" }) => void;
  getStats?: () => Promise<Iterable<{ type?: string; state?: string; nominated?: boolean; remoteCandidateId?: string; candidateType?: string }>>;
  close: () => void;
  onicecandidate: ((ev: { candidate: unknown }) => void) | null;
  ontrack: ((ev: { track?: RtcTrackHandle; receiver?: RtcReceiverHandle; streams?: RtcStreamHandle[] }) => void) | null;
  onconnectionstatechange: (() => void) | null;
  oniceconnectionstatechange: (() => void) | null;
}

export type IceServerConfig = IceServerItem;

type RtcMediaStreamCtor = new (tracks?: RtcTrackHandle[]) => RtcStreamHandle & {
  addTrack?: (track: RtcTrackHandle) => void;
};

type RtcGlobal = {
  RTCPeerConnection?: new (cfg: {
    iceServers: IceServerItem[];
    iceTransportPolicy?: "all" | "relay";
    iceCandidatePoolSize?: number;
    bundlePolicy?: "balanced" | "max-compat" | "max-bundle";
    rtcpMuxPolicy?: "require";
  }) => RtcPeerHandle;
  MediaStream?: RtcMediaStreamCtor;
  navigator?: {
    mediaDevices?: {
      getUserMedia: (c: {
        audio:
          | boolean
          | {
              echoCancellation?: boolean;
              noiseSuppression?: boolean;
              autoGainControl?: boolean;
              channelCount?: number;
              latency?: number;
            };
        video:
          | boolean
          | { facingMode: string; width?: { ideal: number }; height?: { ideal: number } };
      }) => Promise<RtcStreamHandle>;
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

export async function detectIceTransportRoute(
  pc: RtcPeerHandle,
): Promise<"direct" | "relay" | null> {
  if (!pc.getStats) return null;
  try {
    const stats = await pc.getStats();
    let nominatedRemoteId: string | undefined;
    const remoteTypes = new Map<string, string>();
    for (const report of stats) {
      if (report.type === "remote-candidate" && report.candidateType) {
        const key = (report as unknown as { id?: string }).id;
        if (key) remoteTypes.set(key, report.candidateType);
      }
      if (
        report.type === "candidate-pair" &&
        (report.nominated || report.state === "succeeded") &&
        report.remoteCandidateId
      ) {
        nominatedRemoteId = report.remoteCandidateId;
      }
    }
    if (!nominatedRemoteId) return null;
    const candType = remoteTypes.get(nominatedRemoteId);
    if (!candType) return null;
    return candType === "relay" ? "relay" : "direct";
  } catch {
    return null;
  }
}

export async function createPeerSession(params: {
  iceServers: IceServerItem[];
  iceTransportPolicy?: "all" | "relay";
  mode: "audio" | "video";
  facingMode?: "user" | "environment";
  onIceCandidate: (candidateJson: string) => void;
  onRemoteStream: (stream: RtcStreamHandle) => void;
  onConnectionState: (state: string) => void;
  onRouteDetected?: (route: "direct" | "relay") => void;
}): Promise<{
  pc: RtcPeerHandle;
  localStream: RtcStreamHandle;
  cameraUnavailableReason?: string;
}> {
  const g = globalThis as unknown as RtcGlobal;
  if (!g.RTCPeerConnection || !g.navigator?.mediaDevices?.getUserMedia) {
    throw new Error(
      Platform.OS === "web"
        ? "WebRTC is unavailable in this browser."
        : "Native WebRTC media requires the custom dev/APK build.",
    );
  }

  const audioConstraints = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    channelCount: 1,
    latency: 0.01,
  };

  let localStream: RtcStreamHandle;
  let cameraUnavailableReason: string | undefined;

  if (params.mode === "video") {
    try {
      localStream = await g.navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
        video: {
          facingMode: params.facingMode ?? "user",
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
    } catch (camErr) {
      // Camera may be held by another tab/device or permission declined — still connect crystal-clear audio.
      cameraUnavailableReason =
        camErr instanceof Error ? camErr.message : "Camera unavailable — connected with audio.";
      localStream = await g.navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
        video: false,
      });
    }
  } else {
    localStream = await g.navigator.mediaDevices.getUserMedia({
      audio: audioConstraints,
      video: false,
    });
  }

  const pc = new g.RTCPeerConnection({
    iceServers: params.iceServers,
    iceTransportPolicy: params.iceTransportPolicy ?? "all",
    iceCandidatePoolSize: 6,
    bundlePolicy: "max-bundle",
    rtcpMuxPolicy: "require",
  });
  for (const track of localStream.getTracks()) {
    pc.addTrack(track, localStream);
  }

  const collectedTracks: RtcTrackHandle[] = [];

  pc.onicecandidate = (ev) => {
    if (ev.candidate) {
      params.onIceCandidate(JSON.stringify(ev.candidate));
    }
  };
  pc.ontrack = (ev) => {
    // Request minimal live audio playout delay so voice feels instant instead of buffering 2-3s.
    try {
      const rx = ev.receiver;
      if (rx && rx.track?.kind === "audio") {
        if ("playoutDelayHint" in rx) rx.playoutDelayHint = 0;
        if ("jitterBufferTarget" in rx) rx.jitterBufferTarget = 0;
      }
      for (const r of pc.getReceivers?.() ?? []) {
        if (r.track?.kind === "audio") {
          if ("playoutDelayHint" in r) r.playoutDelayHint = 0;
          if ("jitterBufferTarget" in r) r.jitterBufferTarget = 0;
        }
      }
    } catch {
      // Browser may not expose playout hints; safe no-op.
    }
    const incomingTrack = ev.track;
    if (incomingTrack) {
      const exists = collectedTracks.some((t) =>
        incomingTrack.id ? t.id === incomingTrack.id : t === incomingTrack,
      );
      if (!exists) collectedTracks.push(incomingTrack);
      if (g.MediaStream) {
        params.onRemoteStream(new g.MediaStream(collectedTracks));
        return;
      }
    }
    if (ev.streams?.[0]) {
      params.onRemoteStream(ev.streams[0]);
    }
  };
  const notifyConnState = () => {
    const st = pc.connectionState || pc.iceConnectionState;
    params.onConnectionState(st);
    if ((st === "connected" || st === "completed") && params.onRouteDetected) {
      void detectIceTransportRoute(pc).then((route) => {
        if (route) params.onRouteDetected?.(route);
      });
    }
  };
  pc.onconnectionstatechange = notifyConnState;
  pc.oniceconnectionstatechange = notifyConnState;

  return { pc, localStream, cameraUnavailableReason };
}

function mergeAudioAndVideoStream(
  currentStream: RtcStreamHandle | null,
  newVideoTrack: RtcTrackHandle,
): RtcStreamHandle {
  const g = globalThis as unknown as RtcGlobal;
  const audioTracks = currentStream?.getAudioTracks() ?? [];
  if (g.MediaStream) {
    return new g.MediaStream([...audioTracks, newVideoTrack]);
  }
  return currentStream!;
}

export async function enableCameraOnPeer(
  pc: RtcPeerHandle,
  currentStream: RtcStreamHandle | null,
  facing: "user" | "environment" = "user",
): Promise<{ stream: RtcStreamHandle; needsRenegotiation: boolean }> {
  const g = globalThis as unknown as RtcGlobal;
  if (!g.navigator?.mediaDevices?.getUserMedia) {
    throw new Error("Camera access is unavailable in this runtime.");
  }

  const newVideoStream = await g.navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } },
  });
  const newTrack = newVideoStream.getVideoTracks()[0];
  if (!newTrack) throw new Error("No camera video track returned.");

  for (const old of currentStream?.getVideoTracks() ?? []) {
    old.stop();
  }

  const merged = mergeAudioAndVideoStream(currentStream, newTrack);
  const existingVideoSender = pc.getSenders?.().find((s) => s.track?.kind === "video");
  if (existingVideoSender?.replaceTrack) {
    await existingVideoSender.replaceTrack(newTrack);
    return { stream: merged, needsRenegotiation: false };
  }

  pc.addTrack(newTrack, merged);
  return { stream: merged, needsRenegotiation: true };
}

export async function switchCameraFacing(
  pc: RtcPeerHandle,
  currentStream: RtcStreamHandle | null,
  nextFacing: "user" | "environment",
): Promise<RtcStreamHandle | null> {
  const { stream } = await enableCameraOnPeer(pc, currentStream, nextFacing);
  return stream;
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
