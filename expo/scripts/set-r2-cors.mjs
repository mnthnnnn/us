#!/usr/bin/env node
/**
 * Configure CORS on the private Cloudflare R2 bucket (`us-media`) using S3 SigV4 `PutBucketCors`,
 * so your deployed Cloudflare Pages web/PWA domain can upload compressed photos, clips & voice notes
 * directly to signed R2 PUT URLs.
 *
 * Usage:
 *   $env:R2_ENDPOINT="https://<account>.r2.cloudflarestorage.com"
 *   $env:R2_ACCESS_KEY_ID="..."
 *   $env:R2_SECRET_ACCESS_KEY="..."
 *   node scripts/set-r2-cors.mjs --origin https://us-for-us.pages.dev
 */
import crypto from "node:crypto";

function parseArgs(argv) {
  const out = { origins: ["http://localhost:8081", "http://localhost:3000"] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--origin" && argv[i + 1]) {
      out.origins.push(argv[i + 1].replace(/\/+$/, ""));
      i++;
    } else if (argv[i] === "--bucket" && argv[i + 1]) {
      out.bucket = argv[i + 1];
      i++;
    }
  }
  return out;
}

function hmac(key, msg) {
  return crypto.createHmac("sha256", key).update(msg).digest();
}

function sha256Hex(data) {
  return crypto.createHash("sha256").update(data).digest("hex");
}

async function signedS3Request({ method, endpoint, bucket, query, body = "", contentType, contentMd5, accessKeyId, secretAccessKey }) {
  const url = new URL(`${endpoint.replace(/\/+$/, "")}/${bucket}?${query}`);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(body);

  const headers = {
    host: url.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (contentType) headers["content-type"] = contentType;
  if (contentMd5) headers["content-md5"] = contentMd5;

  const sortedKeys = Object.keys(headers).sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${headers[k]}\n`).join("");
  const signedHeaders = sortedKeys.join(";");
  const canonicalQuery = [...url.searchParams.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");

  const canonicalRequest = [
    method,
    url.pathname,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const scope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");
  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, "auto");
  const kService = hmac(kRegion, "s3");
  const kSign = hmac(kService, "aws4_request");
  const sig = crypto.createHmac("sha256", kSign).update(stringToSign).digest("hex");

  headers.authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${sig}`;

  const res = await fetch(url.toString(), {
    method,
    headers,
    body: body || undefined,
  });
  return { status: res.status, text: await res.text() };
}

const args = parseArgs(process.argv.slice(2));
const endpoint = process.env.R2_ENDPOINT;
const accessKeyId = process.env.R2_ACCESS_KEY_ID;
const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
const bucket = args.bucket || process.env.R2_MEDIA_BUCKET || "us-media";

if (!endpoint || !accessKeyId || !secretAccessKey) {
  console.error("Missing R2_ENDPOINT / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY env vars.");
  process.exit(1);
}

const uniqueOrigins = [...new Set(args.origins)];
const corsXml = `<CORSConfiguration>
  <CORSRule>
    ${uniqueOrigins.map((o) => `<AllowedOrigin>${o}</AllowedOrigin>`).join("\n    ")}
    <AllowedMethod>GET</AllowedMethod>
    <AllowedMethod>PUT</AllowedMethod>
    <AllowedMethod>HEAD</AllowedMethod>
    <AllowedHeader>*</AllowedHeader>
    <ExposeHeader>ETag</ExposeHeader>
    <MaxAgeSeconds>3600</MaxAgeSeconds>
  </CORSRule>
</CORSConfiguration>`;

const contentMd5 = crypto.createHash("md5").update(corsXml).digest("base64");
const putRes = await signedS3Request({
  method: "PUT",
  endpoint,
  bucket,
  query: "cors=",
  body: corsXml,
  contentType: "application/xml",
  contentMd5,
  accessKeyId,
  secretAccessKey,
});

console.log(`PutBucketCors(${bucket}) HTTP ${putRes.status}`);
if (putRes.status >= 300) {
  console.error(putRes.text);
  process.exit(1);
}

const getRes = await signedS3Request({
  method: "GET",
  endpoint,
  bucket,
  query: "cors=",
  accessKeyId,
  secretAccessKey,
});
console.log(`Verified CORS for ${uniqueOrigins.join(", ")} (HTTP ${getRes.status})`);
