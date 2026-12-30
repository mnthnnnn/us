import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

export type UsSoundCue =
  | "ping"
  | "message"
  | "petal"
  | "seal"
  | "pageTurn"
  | "reveal"
  | "call"
  | "success"
  | "general";

type OscillatorShape = "sine" | "triangle" | "square" | "sawtooth";

type WebAudioWindow = {
  AudioContext?: new () => {
    state: "suspended" | "running" | "closed";
    currentTime: number;
    destination: unknown;
    resume: () => Promise<void>;
    createOscillator: () => {
      type: OscillatorShape;
      frequency: {
        value: number;
        setValueAtTime: (value: number, time: number) => void;
        exponentialRampToValueAtTime?: (value: number, time: number) => void;
      };
      connect: (node: unknown) => void;
      start: (when?: number) => void;
      stop: (when?: number) => void;
    };
    createGain: () => {
      gain: {
        value: number;
        setValueAtTime: (value: number, time: number) => void;
        exponentialRampToValueAtTime: (value: number, time: number) => void;
      };
      connect: (node: unknown) => void;
    };
  };
  webkitAudioContext?: WebAudioWindow["AudioContext"];
  addEventListener?: (type: string, cb: () => void, opts?: unknown) => void;
  removeEventListener?: (type: string, cb: () => void) => void;
  navigator?: {
    vibrate?: (pattern: number | number[]) => boolean;
    userActivation?: { hasBeenActive?: boolean };
  };
  document?: { title: string; hidden?: boolean };
};

let sharedCtx: InstanceType<NonNullable<WebAudioWindow["AudioContext"]>> | null = null;
let armed = false;

interface SoundRuntimeConfig {
  enabled: boolean;
  volume: number; // 0..1
  inQuietHours: boolean;
  callsBreakQuietHours: boolean;
}

let soundCfg: SoundRuntimeConfig = {
  enabled: true,
  volume: 0.78,
  inQuietHours: false,
  callsBreakQuietHours: true,
};

export function setSoundPreferences(next: Partial<SoundRuntimeConfig>) {
  soundCfg = { ...soundCfg, ...next };
}

export function getSoundPreferences(): SoundRuntimeConfig {
  return soundCfg;
}

function getAudioContext(): InstanceType<NonNullable<WebAudioWindow["AudioContext"]>> | null {
  if (Platform.OS !== "web") return null;
  const g = globalThis as unknown as WebAudioWindow;
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx || sharedCtx.state === "closed") {
    try {
      sharedCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedCtx.state === "suspended") {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

/**
 * Unlocks Web Audio on the user's first pointer/key interaction so incoming
 * messages and calls can play soft chimes immediately without autoplay blocking.
 */
export function armWebAudio(): () => void {
  if (Platform.OS !== "web" || armed) return () => {};
  const g = globalThis as unknown as WebAudioWindow;
  if (typeof g.addEventListener !== "function") return () => {};
  armed = true;

  const unlock = () => {
    const ctx = getAudioContext();
    if (ctx && ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
  };

  g.addEventListener("pointerdown", unlock, { passive: true });
  g.addEventListener("keydown", unlock, { passive: true });
  g.addEventListener("touchstart", unlock, { passive: true });

  return () => {
    armed = false;
    g.removeEventListener?.("pointerdown", unlock);
    g.removeEventListener?.("keydown", unlock);
    g.removeEventListener?.("touchstart", unlock);
  };
}

function scheduleTone(
  ctx: NonNullable<ReturnType<typeof getAudioContext>>,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  peakGain = 0.08,
  type: OscillatorShape = "sine",
  glideToFreq?: number,
) {
  const vol = Math.max(0, Math.min(1, soundCfg.volume));
  if (vol <= 0.01) return;
  const scaledGain = Math.max(0.0002, peakGain * vol);
  const startAt = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startAt);
  if (glideToFreq && osc.frequency.exponentialRampToValueAtTime) {
    osc.frequency.exponentialRampToValueAtTime(glideToFreq, startAt + durationSec);
  }

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(scaledGain, startAt + Math.min(0.025, durationSec * 0.35));
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + durationSec + 0.03);
}

/**
 * Plays any cue from US's soft custom audio palette while honoring user volume,
 * mute toggle, quiet hours, and never leaking private content.
 */
export function playSoundCue(cue: UsSoundCue, bypassMuteCheck = false): void {
  if (!bypassMuteCheck) {
    if (!soundCfg.enabled) return;
    if (soundCfg.inQuietHours && !(cue === "call" && soundCfg.callsBreakQuietHours)) {
      return;
    }
  }

  if (Platform.OS !== "web") {
    void Haptics.selectionAsync().catch(() => {});
    return;
  }

  const g = globalThis as unknown as WebAudioWindow;
  if (g.document?.hidden && cue !== "call" && cue !== "message" && cue !== "ping") {
    return;
  }

  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    switch (cue) {
      case "ping":
        // Two-beat warm heartbeat thump
        scheduleTone(ctx, 88, 0, 0.14, 0.13, "sine", 54);
        scheduleTone(ctx, 76, 0.18, 0.16, 0.11, "sine", 46);
        break;
      case "message":
        // Soft liquid-glass pop
        scheduleTone(ctx, 659.25, 0, 0.18, 0.085, "sine");
        scheduleTone(ctx, 880, 0.09, 0.28, 0.09, "sine");
        break;
      case "petal":
        // Gentle petal heart chime
        scheduleTone(ctx, 783.99, 0, 0.24, 0.065, "sine");
        scheduleTone(ctx, 987.77, 0.08, 0.26, 0.065, "sine");
        scheduleTone(ctx, 1174.66, 0.16, 0.34, 0.055, "triangle");
        break;
      case "seal":
        // Wax-seal crack + paper slide
        scheduleTone(ctx, 320, 0, 0.09, 0.075, "triangle", 110);
        scheduleTone(ctx, 480, 0.11, 0.26, 0.045, "sine", 240);
        break;
      case "pageTurn":
        // Scrapbook paper brush
        scheduleTone(ctx, 390, 0, 0.14, 0.035, "sine", 210);
        scheduleTone(ctx, 290, 0.07, 0.16, 0.03, "triangle", 170);
        break;
      case "reveal":
        // Daily reveal warm light sweep
        scheduleTone(ctx, 523.25, 0, 0.24, 0.065, "sine");
        scheduleTone(ctx, 659.25, 0.1, 0.28, 0.07, "sine");
        scheduleTone(ctx, 783.99, 0.2, 0.34, 0.075, "sine");
        scheduleTone(ctx, 1046.5, 0.32, 0.42, 0.055, "triangle");
        break;
      case "call":
        // Warm marimba two-circles motif
        scheduleTone(ctx, 698.46, 0, 0.26, 0.095, "sine"); // F5
        scheduleTone(ctx, 880, 0.14, 0.32, 0.1, "sine"); // A5
        scheduleTone(ctx, 1046.5, 0.28, 0.36, 0.08, "triangle"); // C6
        break;
      case "success":
        // Crisp petal tick
        scheduleTone(ctx, 880, 0, 0.12, 0.06, "sine", 1046.5);
        break;
      case "general":
      default:
        scheduleTone(ctx, 587.33, 0, 0.22, 0.07, "sine");
        scheduleTone(ctx, 880, 0.11, 0.26, 0.07, "sine");
        break;
    }
  } catch {
    // Autoplay may still be gated before first tap
  }
}

export function playNotificationChime(
  kind: "message" | "ping" | "call" | "general" = "message",
): void {
  playSoundCue(kind);
}

/**
 * Plays an immediate + looping gentle marimba two-circles ringtone for incoming/outgoing calls.
 */
export function startGentleRingtone(
  kind: "incoming" | "outgoing",
  callerLabel?: string,
): () => void {
  if (Platform.OS !== "web") {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    return () => {};
  }

  const g = globalThis as unknown as WebAudioWindow;
  const origTitle = g.document?.title ?? "US";
  let titleFlip = false;

  const ringOnce = () => {
    if (!soundCfg.enabled) return;
    if (soundCfg.inQuietHours && !soundCfg.callsBreakQuietHours) return;
    const ctx = getAudioContext();
    if (ctx) {
      try {
        if (kind === "incoming") {
          scheduleTone(ctx, 698.46, 0, 0.3, 0.1, "sine");
          scheduleTone(ctx, 880.0, 0.16, 0.36, 0.11, "sine");
          scheduleTone(ctx, 1046.5, 0.34, 0.34, 0.07, "triangle");
          scheduleTone(ctx, 880.0, 0.72, 0.36, 0.095, "sine");
        } else {
          scheduleTone(ctx, 440, 0, 0.42, 0.045, "sine");
          scheduleTone(ctx, 480, 0, 0.42, 0.035, "sine");
        }
      } catch {}
    }
    if (kind === "incoming") {
      try {
        if (!g.navigator?.userActivation || g.navigator.userActivation.hasBeenActive) {
          g.navigator?.vibrate?.([220, 120, 220]);
        }
      } catch {}
      if (g.document) {
        titleFlip = !titleFlip;
        g.document.title = titleFlip
          ? `Incoming call · ${callerLabel || "US"}`
          : origTitle;
      }
    }
  };

  ringOnce();
  const interval = setInterval(ringOnce, kind === "incoming" ? 2100 : 2400);

  return () => {
    clearInterval(interval);
    if (g.document) {
      g.document.title = origTitle;
    }
  };
}

/**
 * Plays one warm multi-harmonic lub-dub heartbeat sound audible clearly even on small phone speakers,
 * whose warmth scales gently with hold duration. Honors sound mute, volume setting, and quiet hours.
 */
export function playHeartbeatLubDub(intensity = 0.5): void {
  if (!soundCfg.enabled || soundCfg.inQuietHours) return;
  if (Platform.OS !== "web") {
    return;
  }
  const ctx = getAudioContext();
  if (!ctx) return;
  const clamped = Math.max(0.3, Math.min(1, intensity));
  try {
    // Lub (phone-speaker audible chest thump: 122->76Hz + warm 185Hz overtone)
    scheduleTone(ctx, 122, 0, 0.13, 0.22 + clamped * 0.12, "sine", 74);
    scheduleTone(ctx, 185, 0.005, 0.09, 0.09 + clamped * 0.05, "triangle", 118);
    // Dub (softer resonant second beat ~175ms later)
    scheduleTone(ctx, 98, 0.175, 0.14, 0.18 + clamped * 0.09, "sine", 62);
    scheduleTone(ctx, 152, 0.18, 0.09, 0.07 + clamped * 0.04, "triangle", 96);
  } catch {
    // Ignore audio context autoplay gating safely
  }
}
