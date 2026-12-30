export function subscribeAppLockVisibility(onActiveChange: (isActive: boolean) => void): () => void {
  if (typeof document === "undefined") return () => {};
  const onVis = () => {
    onActiveChange(document.visibilityState === "visible");
  };
  document.addEventListener("visibilitychange", onVis);
  return () => document.removeEventListener("visibilitychange", onVis);
}
