import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { getR2Config, getR2ObjectBytes } from "./lib/r2";

const ALLOWED_POLAROID_KEYS: Record<string, string> = {
  "1": "site/polaroid-1.webp",
  "2": "site/polaroid-2.webp",
};

const http = httpRouter();

http.route({
  path: "/polaroid",
  method: "GET",
  handler: httpAction(async (_ctx, request) => {
    const url = new URL(request.url);
    const slot = url.searchParams.get("slot") ?? "";
    const objectKey = ALLOWED_POLAROID_KEYS[slot];
    if (!objectKey) {
      return new Response("Not found", { status: 404 });
    }
    try {
      const cfg = getR2Config();
      const bytes = await getR2ObjectBytes({
        bucket: cfg.mediaBucket,
        objectKey,
        config: cfg,
      });
      const body = new Uint8Array(bytes.byteLength);
      body.set(bytes);
      return new Response(body.buffer, {
        status: 200,
        headers: {
          "Content-Type": "image/webp",
          "Cache-Control": "public, max-age=86400, s-maxage=86400",
          "Access-Control-Allow-Origin": "*",
        },
      });
    } catch {
      return new Response("Polaroid unavailable", { status: 404 });
    }
  }),
});

export default http;
