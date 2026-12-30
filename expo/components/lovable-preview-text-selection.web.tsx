import { useEffect } from "react";
import { Platform } from "react-native";

// Applied in both production and preview web so long-pressing tabs, headers, buttons,
// cards, or photos never triggers Safari/Chrome accidental copy-paste selection callouts.
const NATIVE_SELECTION_CSS = `
html, body, #root, a, button, [role="button"], [role="tab"], img {
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
  cursor: default;
}
[role="button"], button, a {
  cursor: pointer;
}
input, textarea, [contenteditable="true"], [contenteditable="plaintext-only"], [data-selectable="true"] {
  -webkit-user-select: text !important;
  user-select: text !important;
  -webkit-touch-callout: default !important;
  cursor: text !important;
}
* {
  scrollbar-width: none;
}
*::-webkit-scrollbar {
  display: none;
}
`;

export function LovablePreviewTextSelection() {
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const style = document.createElement("style");
    style.setAttribute("data-us-native-selection", "true");
    style.textContent = NATIVE_SELECTION_CSS;
    document.head.appendChild(style);
    return () => style.remove();
  }, []);
  return null;
}
