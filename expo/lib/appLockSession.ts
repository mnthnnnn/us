let sessionUnlocked = false;

export function isAppLockSessionUnlocked(): boolean {
  return sessionUnlocked;
}

export function markAppLockSessionUnlocked(): void {
  sessionUnlocked = true;
}

export function resetAppLockSession(): void {
  sessionUnlocked = false;
}
