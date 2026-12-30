import { Platform } from "react-native";

type PwaNavigator = {
  userAgent?: string;
  standalone?: boolean;
  serviceWorker?: {
    register: (url: string) => Promise<PwaRegistration>;
    addEventListener: (ev: string, cb: (e: { data?: unknown }) => void) => void;
    removeEventListener: (ev: string, cb: (e: { data?: unknown }) => void) => void;
  };
  setAppBadge?: (count?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

export type PwaSubscriptionResult = {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
};

type PwaPushSubscription = {
  endpoint: string;
  toJSON: () => { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
};

export type PwaRegistration = {
  waiting?: { postMessage: (msg: unknown) => void } | null;
  installing?: { state: string; addEventListener: (ev: string, cb: () => void) => void } | null;
  addEventListener: (ev: string, cb: () => void) => void;
  pushManager?: {
    getSubscription: () => Promise<PwaPushSubscription | null>;
    subscribe: (opts: { userVisibleOnly: boolean; applicationServerKey: Uint8Array }) => Promise<PwaPushSubscription>;
  };
};

type DomWindow = {
  navigator?: PwaNavigator;
  matchMedia?: (q: string) => { matches: boolean };
  PushManager?: unknown;
  Notification?: {
    permission: "default" | "granted" | "denied";
    requestPermission: () => Promise<"default" | "granted" | "denied">;
  };
  atob?: (str: string) => string;
  location?: { reload: () => void };
};

export function isIosSafariBrowser(): boolean {
  if (Platform.OS !== "web") return false;
  const g = globalThis as unknown as DomWindow;
  const ua = g.navigator?.userAgent ?? "";
  return /iPhone|iPad|iPod/i.test(ua);
}

export function isStandalonePwa(): boolean {
  if (Platform.OS !== "web") return false;
  const g = globalThis as unknown as DomWindow;
  if (g.navigator?.standalone === true) return true;
  return Boolean(g.matchMedia?.("(display-mode: standalone)").matches);
}

export function isWebPushSupported(): boolean {
  if (Platform.OS !== "web") return false;
  const g = globalThis as unknown as DomWindow;
  return Boolean(g.navigator?.serviceWorker && g.PushManager && g.Notification);
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const g = globalThis as unknown as DomWindow;
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = g.atob ? g.atob(base64) : "";
  const out = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    out[i] = rawData.charCodeAt(i);
  }
  return out;
}

export async function subscribeToWebPushFromUserTap(
  vapidPublicKey: string,
): Promise<PwaSubscriptionResult> {
  if (!isWebPushSupported()) {
    throw new Error("On iPhone, tap Share -> Add to Home Screen first, then open US from your Home Screen.");
  }
  const g = globalThis as unknown as DomWindow;
  const permission = await g.Notification!.requestPermission();
  if (permission !== "granted") {
    throw new Error("Notification permission was not granted.");
  }
  const reg = await g.navigator!.serviceWorker!.register("/sw.js");
  if (!reg.pushManager) {
    throw new Error("Push manager is only active once US is opened from the iPhone Home Screen.");
  }
  const existing = await reg.pushManager.getSubscription();
  const sub =
    existing ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    }));
  const json = sub.toJSON();
  const endpoint = json.endpoint ?? sub.endpoint;
  const p256dh = json.keys?.p256dh ?? "";
  const auth = json.keys?.auth ?? "";
  if (!endpoint || !p256dh || !auth) {
    throw new Error("Incomplete push subscription keys returned by browser.");
  }
  return {
    endpoint,
    p256dh,
    auth,
    userAgent: g.navigator?.userAgent,
  };
}

export async function syncDirectAppBadge(directUnreadCount: number): Promise<void> {
  if (Platform.OS !== "web") return;
  const g = globalThis as unknown as DomWindow;
  try {
    if (directUnreadCount > 0 && g.navigator?.setAppBadge) {
      await g.navigator.setAppBadge(directUnreadCount);
    } else if (directUnreadCount <= 0 && g.navigator?.clearAppBadge) {
      await g.navigator.clearAppBadge();
    }
  } catch {
    // Ignore unsupported platforms quietly
  }
}
