import { encodeUtf8, getWebCrypto } from "./webcrypto";

/**
 * Pure WebCrypto AWS SigV4 presigner and S3-compatible REST client for Cloudflare R2.
 * Runs in Convex's default runtime AND in Node/Vitest tests with zero native SDK dependency.
 *
 * All R2 credentials live strictly in Convex server environment variables:
 *   R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_MEDIA_BUCKET, R2_BACKUPS_BUCKET
 */

export const MEDIA_LIMITS = {
  photo: { maxBytes: 4 * 1024 * 1024, maxEdgePx: 2048, allowedMime: ["image/webp", "image/jpeg", "image/png"] },
  thumb: { maxBytes: 128 * 1024, maxEdgePx: 480, allowedMime: ["image/webp", "image/jpeg"] },
  clip: { maxBytes: 12 * 1024 * 1024, maxShortEdgePx: 720, maxLongEdgePx: 1280, maxDurationSec: 120, allowedMime: ["video/mp4", "video/quicktime", "video/webm"] },
  voice: { maxBytes: 3 * 1024 * 1024, maxDurationSec: 300, allowedMime: ["audio/mp4", "audio/aac", "audio/ogg", "audio/webm", "audio/mpeg", "audio/x-m4a"] },
  file: { maxBytes: 10 * 1024 * 1024, allowedMime: ["application/pdf", "text/plain", "image/webp", "image/jpeg", "image/png", "application/zip"] },
} as const;

export type MediaCategory = keyof typeof MEDIA_LIMITS;

export interface R2Config {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  mediaBucket: string;
  backupsBucket: string;
}

export function readConvexEnv(name: string): string | undefined {
  const proc = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env?.[name];
}

export function getR2Config(): R2Config {
  const endpoint = readConvexEnv("R2_ENDPOINT")?.trim();
  const accessKeyId = readConvexEnv("R2_ACCESS_KEY_ID")?.trim();
  const secretAccessKey = readConvexEnv("R2_SECRET_ACCESS_KEY")?.trim();
  const mediaBucket = readConvexEnv("R2_MEDIA_BUCKET")?.trim() || "us-media";
  const backupsBucket = readConvexEnv("R2_BACKUPS_BUCKET")?.trim() || "us-backups";

  if (!endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error(
      "R2 configuration missing: set R2_ENDPOINT, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY in Convex environment variables.",
    );
  }

  return { endpoint: endpoint.replace(/\/+$/, ""), accessKeyId, secretAccessKey, mediaBucket, backupsBucket };
}

export function validateMediaUploadRequest(input: {
  category: MediaCategory;
  mimeType: string;
  bytes: number;
  width?: number;
  height?: number;
  durationSec?: number;
}): void {
  const policy = MEDIA_LIMITS[input.category];
  if (!policy) {
    throw new Error("Unsupported media category.");
  }
  if (!(policy.allowedMime as readonly string[]).includes(input.mimeType)) {
    throw new Error(`Unsupported MIME type ${input.mimeType} for ${input.category}.`);
  }
  if (!Number.isFinite(input.bytes) || input.bytes <= 0 || input.bytes > policy.maxBytes) {
    throw new Error(`Media size ${input.bytes} exceeds allowed limit (${policy.maxBytes} bytes).`);
  }
  if ("maxEdgePx" in policy) {
    if (
      (input.width && input.width > policy.maxEdgePx) ||
      (input.height && input.height > policy.maxEdgePx)
    ) {
      throw new Error(
        `Image dimensions must be compressed to <= ${policy.maxEdgePx}px before upload.`,
      );
    }
  }
  if ("maxShortEdgePx" in policy && input.width && input.height) {
    const shortEdge = Math.min(input.width, input.height);
    const longEdge = Math.max(input.width, input.height);
    if (shortEdge > policy.maxShortEdgePx || longEdge > policy.maxLongEdgePx) {
      throw new Error(
        `Clip resolution must be transcoded to <= ${policy.maxShortEdgePx}p (max 1280x720) before upload.`,
      );
    }
  }
  if ("maxDurationSec" in policy && input.durationSec !== undefined) {
    if (input.durationSec <= 0 || input.durationSec > policy.maxDurationSec) {
      throw new Error(`Duration exceeds cap of ${policy.maxDurationSec} seconds.`);
    }
  }
}

export function assertSpaceObjectKey(spaceId: string, objectKey: string): void {
  const expectedPrefix = `spaces/${spaceId}/`;
  if (!objectKey.startsWith(expectedPrefix) || objectKey.includes("..")) {
    throw new Error("Forbidden: object key does not belong to this space.");
  }
}

function toHex(buffer: ArrayBuffer | Uint8Array): string {
  const view = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return Array.from(view)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === "string" ? encodeUtf8(data) : data;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await getWebCrypto().subtle.digest("SHA-256", copy.buffer);
  return toHex(digest);
}

async function hmacSha256(key: ArrayBuffer | Uint8Array, msg: string): Promise<ArrayBuffer> {
  const keyBytes = key instanceof Uint8Array ? key : new Uint8Array(key);
  const keyCopy = new Uint8Array(keyBytes.byteLength);
  keyCopy.set(keyBytes);
  const subtle = getWebCrypto().subtle;
  const cryptoKey = await subtle.importKey(
    "raw",
    keyCopy.buffer,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const msgBytes = encodeUtf8(msg);
  return subtle.sign("HMAC", cryptoKey, msgBytes);
}

async function deriveSigningKey(secretKey: string, dateStamp: string, region = "auto", service = "s3"): Promise<ArrayBuffer> {
  const kDate = await hmacSha256(encodeUtf8(`AWS4${secretKey}`), dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, service);
  return hmacSha256(kService, "aws4_request");
}

function encodeRfc3986Path(path: string): string {
  return path
    .split("/")
    .map((segment) =>
      encodeURIComponent(segment).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`),
    )
    .join("/");
}

/**
 * Generates an AWS SigV4 presigned URL for Cloudflare R2 (`PUT` or `GET`) with bounded expiry (<= 900s).
 */
export async function createSignedR2Url(params: {
  method: "GET" | "PUT" | "HEAD";
  bucket: string;
  objectKey: string;
  expiresInSec?: number;
  contentType?: string;
  extraQuery?: Record<string, string>;
  now?: Date;
  config?: R2Config;
}): Promise<{ url: string; expiresAt: number }> {
  const cfg = params.config ?? getR2Config();
  const expiresIn = Math.min(Math.max(30, params.expiresInSec ?? 300), 900);
  const now = params.now ?? new Date();

  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const region = "auto";
  const service = "s3";

  const parsed = new URL(cfg.endpoint);
  const host = parsed.host;
  const canonicalUri = params.objectKey
    ? `/${encodeRfc3986Path(params.bucket)}/${encodeRfc3986Path(params.objectKey)}`
    : `/${encodeRfc3986Path(params.bucket)}`;
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

  const signedHeadersList = params.method === "PUT" && params.contentType ? ["content-type", "host"] : ["host"];
  const signedHeaders = signedHeadersList.join(";");

  const queryParams: [string, string][] = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${cfg.accessKeyId}/${credentialScope}`],
    ["X-Amz-Date", amzDate],
    ["X-Amz-Expires", String(expiresIn)],
    ["X-Amz-SignedHeaders", signedHeaders],
  ];
  if (params.extraQuery) {
    for (const [k, v] of Object.entries(params.extraQuery)) {
      queryParams.push([k, v]);
    }
  }
  queryParams.sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalQuery = queryParams
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");

  const canonicalHeaders =
    params.method === "PUT" && params.contentType
      ? `content-type:${params.contentType}\nhost:${host}\n`
      : `host:${host}\n`;

  const canonicalRequest = [
    params.method,
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    "UNSIGNED-PAYLOAD",
  ].join("\n");

  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join("\n");

  const signingKey = await deriveSigningKey(cfg.secretAccessKey, dateStamp, region, service);
  const signature = toHex(await hmacSha256(signingKey, stringToSign));

  const url = `${parsed.origin}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
  return {
    url,
    expiresAt: now.getTime() + expiresIn * 1000,
  };
}

/**
 * Uploads an object directly from a Convex action (e.g., JSON space backup to `us-backups`).
 */
export async function putR2Object(params: {
  bucket: string;
  objectKey: string;
  body: string | Uint8Array;
  contentType: string;
  config?: R2Config;
}): Promise<void> {
  const { url } = await createSignedR2Url({
    method: "PUT",
    bucket: params.bucket,
    objectKey: params.objectKey,
    expiresInSec: 120,
    contentType: params.contentType,
    config: params.config,
  });

  const payloadBytes =
    typeof params.body === "string" ? encodeUtf8(params.body) : params.body;
  const bodyCopy = new Uint8Array(payloadBytes.byteLength);
  bodyCopy.set(payloadBytes);

  const response = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": params.contentType },
    body: bodyCopy.buffer,
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`R2 upload failed (${response.status}): ${errText}`);
  }
}

async function signedS3Fetch(params: {
  method: "POST" | "DELETE" | "GET" | "HEAD";
  bucket: string;
  objectKey: string;
  queryString?: string;
  body?: string;
  contentType?: string;
  config?: R2Config;
}): Promise<Response> {
  const cfg = params.config ?? getR2Config();
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const parsed = new URL(cfg.endpoint);
  const host = parsed.host;
  const canonicalUri = params.objectKey
    ? `/${encodeRfc3986Path(params.bucket)}/${encodeRfc3986Path(params.objectKey)}`
    : `/${encodeRfc3986Path(params.bucket)}`;
  const canonicalQuery = params.queryString ?? "";
  const payloadHash = await sha256Hex(params.body ?? "");

  const headers: Record<string, string> = {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (params.contentType) headers["content-type"] = params.contentType;

  const sortedHeaderKeys = Object.keys(headers).sort();
  const canonicalHeaders = sortedHeaderKeys.map((k) => `${k}:${headers[k]}\n`).join("");
  const signedHeaders = sortedHeaderKeys.join(";");

  const canonicalRequest = [
    params.method,
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join("\n");

  const signingKey = await deriveSigningKey(cfg.secretAccessKey, dateStamp);
  const signature = toHex(await hmacSha256(signingKey, stringToSign));

  const authorization = `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  const reqHeaders: Record<string, string> = {
    Authorization: authorization,
    "x-amz-date": amzDate,
    "x-amz-content-sha256": payloadHash,
  };
  if (params.contentType) reqHeaders["Content-Type"] = params.contentType;

  const url = `${parsed.origin}${canonicalUri}${canonicalQuery ? `?${canonicalQuery}` : ""}`;
  return fetch(url, {
    method: params.method,
    headers: reqHeaders,
    body: params.body,
  });
}

export async function initiateR2MultipartUpload(params: {
  bucket: string;
  objectKey: string;
  contentType: string;
  config?: R2Config;
}): Promise<{ uploadId: string }> {
  const res = await signedS3Fetch({
    method: "POST",
    bucket: params.bucket,
    objectKey: params.objectKey,
    queryString: "uploads=",
    contentType: params.contentType,
    config: params.config,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`R2 multipart init failed (${res.status}): ${text}`);
  }
  const match = /<UploadId>([^<]+)<\/UploadId>/.exec(text);
  if (!match?.[1]) throw new Error("R2 multipart init missing UploadId.");
  return { uploadId: match[1] };
}

export async function completeR2MultipartUpload(params: {
  bucket: string;
  objectKey: string;
  uploadId: string;
  parts: { partNumber: number; etag: string }[];
  config?: R2Config;
}): Promise<void> {
  const sorted = [...params.parts].sort((a, b) => a.partNumber - b.partNumber);
  const xmlParts = sorted
    .map(
      (p) =>
        `<Part><PartNumber>${p.partNumber}</PartNumber><ETag>${p.etag.replace(/&/g, "&amp;")}</ETag></Part>`,
    )
    .join("");
  const body = `<CompleteMultipartUpload>${xmlParts}</CompleteMultipartUpload>`;
  const res = await signedS3Fetch({
    method: "POST",
    bucket: params.bucket,
    objectKey: params.objectKey,
    queryString: `uploadId=${encodeURIComponent(params.uploadId)}`,
    body,
    contentType: "application/xml",
    config: params.config,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`R2 multipart complete failed (${res.status}): ${text}`);
  }
}

export async function getR2ObjectBytes(params: {
  bucket: string;
  objectKey: string;
  config?: R2Config;
}): Promise<Uint8Array> {
  const { url } = await createSignedR2Url({
    method: "GET",
    bucket: params.bucket,
    objectKey: params.objectKey,
    expiresInSec: 120,
    config: params.config,
  });
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`R2 object fetch failed (${res.status}) for ${params.objectKey}`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

export async function deleteR2Object(params: {
  bucket: string;
  objectKey: string;
  config?: R2Config;
}): Promise<void> {
  await signedS3Fetch({
    method: "DELETE",
    bucket: params.bucket,
    objectKey: params.objectKey,
    config: params.config,
  });
}

export async function listR2Objects(params: {
  bucket: string;
  prefix?: string;
  maxKeys?: number;
  config?: R2Config;
}): Promise<{ key: string; bytes: number; lastModified?: string }[]> {
  const queryParts = ["list-type=2", `max-keys=${params.maxKeys ?? 1000}`];
  if (params.prefix) queryParts.push(`prefix=${encodeURIComponent(params.prefix)}`);
  queryParts.sort();

  const res = await signedS3Fetch({
    method: "GET",
    bucket: params.bucket,
    objectKey: "",
    queryString: queryParts.join("&"),
    config: params.config,
  });
  const xml = await res.text();
  if (!res.ok) {
    throw new Error(`R2 list failed (${res.status}): ${xml}`);
  }
  const items: { key: string; bytes: number; lastModified?: string }[] = [];
  const contentsRegex = /<Contents>([\s\S]*?)<\/Contents>/g;
  let match: RegExpExecArray | null;
  while ((match = contentsRegex.exec(xml)) !== null) {
    const block = match[1];
    const keyMatch = /<Key>([^<]+)<\/Key>/.exec(block);
    const sizeMatch = /<Size>(\d+)<\/Size>/.exec(block);
    const modMatch = /<LastModified>([^<]+)<\/LastModified>/.exec(block);
    if (keyMatch?.[1]) {
      items.push({
        key: keyMatch[1],
        bytes: Number(sizeMatch?.[1] ?? 0),
        lastModified: modMatch?.[1],
      });
    }
  }
  return items;
}
