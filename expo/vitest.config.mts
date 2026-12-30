import fs from "node:fs";
import { defineConfig, type Plugin } from "vitest/config";

function convexWasmModulePlugin(): Plugin {
  return {
    name: "convex-wasm-module",
    enforce: "pre",
    load(id) {
      if (!id.endsWith(".wasm")) return null;
      const base64 = fs.readFileSync(id).toString("base64");
      return `const bytes = Uint8Array.from(atob("${base64}"), (c) => c.charCodeAt(0));
export default new WebAssembly.Module(bytes);`;
    },
  };
}

export default defineConfig({
  plugins: [convexWasmModulePlugin()],
  test: {
    environment: "edge-runtime",
    env: {
      CONVEX_CLOUD_URL: "https://pastel-antelope-235.convex.cloud",
    },
    server: {
      deps: {
        inline: [
          "convex-test",
          "@convex-dev/auth",
          "@convex-dev/rate-limiter",
          "password-hash-wasm",
        ],
      },
    },
  },
});
