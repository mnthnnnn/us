#!/usr/bin/env node
/**
 * One-time local media importer for Manthan & Saee ("US").
 *
 * Reads the downloaded Google Drive folder or zip archive ("Saee"), preserves
 * original capture timestamps & orientation, STRIPS all EXIF/GPS metadata,
 * compresses photos (<=2048px WebP + 400px thumb + tiny blurDataUrl) and clips
 * (<=720p H.264 ~1.8 Mbps + AAC 96 kbps + WebP poster), extracts palette accents,
 * and either:
 *   1) `--prepare-local`: stores compressed previews in gitignored `assets-local/`
 *      (never committed to git, never bundled into APK or PWA `dist/`).
 *   2) `--upload-live`: uploads every compressed item to private Cloudflare R2
 *      (`us-media`) via Convex signed URLs and records Memories / Clips /
 *      Collections in your private space.
 */
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXPO_ROOT = path.resolve(__dirname, "..");
const LOCAL_ASSETS_DIR = path.join(EXPO_ROOT, "assets-local");

const PHOTO_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"]);
const VIDEO_EXTS = new Set([".mp4", ".mov", ".m4v"]);

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
    } else {
      args[key] = next;
      i++;
    }
  }
  return args;
}

/**
 * Lightweight zero-dependency EXIF DateTimeOriginal / DateTime extractor for JPEG APP1 buffers.
 * Runs BEFORE Sharp strips all EXIF & GPS tags.
 */
function parseExifDateFromJpeg(buf) {
  if (!buf || buf.length < 16 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 4 < buf.length) {
    if (buf[offset] !== 0xff) break;
    const marker = buf[offset + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const segLen = buf.readUInt16BE(offset + 2);
    if (marker === 0xe1 && buf.toString("ascii", offset + 4, offset + 10) === "Exif\0\0") {
      const ascii = buf.toString("latin1", offset + 10, Math.min(buf.length, offset + 2 + segLen));
      const match = ascii.match(/(20\d{2}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
      if (match) {
        const [, y, m, d, hh, mm, ss] = match;
        const ts = Date.parse(`${y}-${m}-${d}T${hh}:${mm}:${ss}Z`);
        if (Number.isFinite(ts)) return ts;
      }
    }
    offset += 2 + segLen;
  }
  return null;
}

function readFfprobeInfo(filePath) {
  try {
    const raw = execFileSync(
      "ffprobe",
      [
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        filePath,
      ],
      { encoding: "utf8" },
    );
    const parsed = JSON.parse(raw);
    const durationSec = Number(parsed?.format?.duration || 8);
    const createdTag =
      parsed?.format?.tags?.creation_time ||
      parsed?.streams?.find((s) => s?.tags?.creation_time)?.tags?.creation_time;
    const parsedTime = createdTag ? Date.parse(createdTag) : NaN;
    const videoStream = parsed?.streams?.find((s) => s.codec_type === "video");
    return {
      durationSec: Number.isFinite(durationSec) ? Math.max(1, Math.round(durationSec)) : 8,
      width: videoStream?.width || 1280,
      height: videoStream?.height || 720,
      takenAt: Number.isFinite(parsedTime) ? parsedTime : null,
    };
  } catch {
    return { durationSec: 8, width: 1280, height: 720, takenAt: null };
  }
}

async function compressPhotoAsset(inputPath, outPhotoPath, outThumbPath) {
  const inputBuffer = await fs.promises.readFile(inputPath);
  const exifDate = parseExifDateFromJpeg(inputBuffer);
  const stat = await fs.promises.stat(inputPath);
  const capturedAt = exifDate ?? stat.mtimeMs;

  // Auto-rotate per EXIF orientation, strip ALL EXIF/GPS (no withMetadata()), super-compress to <= 95 KB
  let quality = 68;
  let photoBuf;
  outer: for (const edge of [1440, 1120, 880]) {
    for (const q of [68, 56, 46, 40]) {
      quality = q;
      photoBuf = await sharp(inputBuffer)
        .rotate()
        .resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: true })
        .webp({ quality: q, effort: 5 })
        .toBuffer();
      if (photoBuf.length <= 95 * 1024) break outer;
    }
  }

  const meta = await sharp(photoBuf).metadata();
  const thumbBuf = await sharp(photoBuf)
    .resize({ width: 320, height: 320, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 58, effort: 5 })
    .toBuffer();

  const tinyBuf = await sharp(photoBuf)
    .resize({ width: 20, height: 20, fit: "inside" })
    .webp({ quality: 38 })
    .toBuffer();
  const blurDataUrl = `data:image/webp;base64,${tinyBuf.toString("base64")}`;

  const stats = await sharp(thumbBuf).stats();
  const dom = stats.dominant || { r: 224, g: 148, b: 162 };

  await fs.promises.mkdir(path.dirname(outPhotoPath), { recursive: true });
  await fs.promises.mkdir(path.dirname(outThumbPath), { recursive: true });
  await fs.promises.writeFile(outPhotoPath, photoBuf);
  await fs.promises.writeFile(outThumbPath, thumbBuf);

  return {
    capturedAt,
    width: meta.width ?? 1200,
    height: meta.height ?? 1600,
    bytes: photoBuf.length,
    thumbBytes: thumbBuf.length,
    qualityUsed: quality,
    blurDataUrl,
    dominantRgb: [dom.r, dom.g, dom.b],
  };
}

async function transcodeClipAsset(inputPath, outClipPath, outPosterPath) {
  const stat = await fs.promises.stat(inputPath);
  const info = readFfprobeInfo(inputPath);
  const capturedAt = info.takenAt ?? stat.mtimeMs;

  await fs.promises.mkdir(path.dirname(outClipPath), { recursive: true });
  await fs.promises.mkdir(path.dirname(outPosterPath), { recursive: true });

  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-i",
      inputPath,
      "-map_metadata",
      "-1",
      "-vf",
      "scale='min(960,iw)':'min(960,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-b:v",
      "850k",
      "-maxrate",
      "1200k",
      "-bufsize",
      "1800k",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "48k",
      "-ac",
      "1",
      "-movflags",
      "+faststart",
      outClipPath,
    ],
    { stdio: "ignore" },
  );

  const tmpFrame = `${outPosterPath}.frame.png`;
  execFileSync(
    "ffmpeg",
    ["-y", "-ss", "0.4", "-i", outClipPath, "-vframes", "1", "-q:v", "2", tmpFrame],
    { stdio: "ignore" },
  );

  const posterBuf = await sharp(tmpFrame)
    .resize({ width: 720, height: 1280, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 76, effort: 4 })
    .toBuffer();
  await fs.promises.writeFile(outPosterPath, posterBuf);
  await fs.promises.unlink(tmpFrame).catch(() => {});

  const tinyBuf = await sharp(posterBuf)
    .resize({ width: 20, height: 20, fit: "inside" })
    .webp({ quality: 38 })
    .toBuffer();
  const blurDataUrl = `data:image/webp;base64,${tinyBuf.toString("base64")}`;
  const clipStat = await fs.promises.stat(outClipPath);
  const outMeta = await sharp(posterBuf).metadata();

  return {
    capturedAt,
    durationSec: info.durationSec,
    width: outMeta.width ?? 720,
    height: outMeta.height ?? 1280,
    bytes: clipStat.size,
    posterBytes: posterBuf.length,
    blurDataUrl,
  };
}

function formatMonthCollection(ts) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "Quiet Moments";
  return d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

function formatDateLabel(ts) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "Recent";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function collectFiles(rootDir) {
  const out = [];
  for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
    const full = path.join(rootDir, entry.name);
    if (entry.isDirectory()) out.push(...collectFiles(full));
    else out.push(full);
  }
  return out;
}

async function prepareSourceDirectory(args) {
  if (args.dir && fs.existsSync(args.dir)) {
    return { sourceDir: args.dir, cleanupDir: null };
  }
  if (args.zip && fs.existsSync(args.zip)) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "us-saee-import-"));
    console.log(`Extracting ${args.zip} into temp folder...`);
    execFileSync(
      "powershell",
      [
        "-NoProfile",
        "-Command",
        `Expand-Archive -LiteralPath '${args.zip.replace(/'/g, "''")}' -DestinationPath '${tmpDir.replace(/'/g, "''")}' -Force`,
      ],
      { stdio: "inherit" },
    );
    return { sourceDir: tmpDir, cleanupDir: tmpDir };
  }
  throw new Error(
    "Provide --dir <path-to-Saee-folder> or --zip <path-to-Saee.zip>.",
  );
}

async function uploadFileToSignedUrl(url, buffer, contentType) {
  const res = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: buffer,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Signed PUT failed (${res.status}): ${body}`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const prepareLocal = Boolean(args["prepare-local"]) || !args["upload-live"];
  const uploadLive = Boolean(args["upload-live"]);

  let manifest = null;
  const manifestPath = path.join(LOCAL_ASSETS_DIR, "manifest.json");

  if (args.dir || args.zip) {
    const { sourceDir, cleanupDir } = await prepareSourceDirectory(args);
    try {
      const files = collectFiles(sourceDir).sort();
      const photosOutDir = path.join(LOCAL_ASSETS_DIR, "photos");
      const thumbsOutDir = path.join(LOCAL_ASSETS_DIR, "thumbs");
      const clipsOutDir = path.join(LOCAL_ASSETS_DIR, "clips");
      const postersOutDir = path.join(LOCAL_ASSETS_DIR, "posters");
      await fs.promises.mkdir(LOCAL_ASSETS_DIR, { recursive: true });

      const photos = [];
      const clips = [];

      for (const file of files) {
        const ext = path.extname(file).toLowerCase();
        const base = path.basename(file, ext);
        const safeId = `${base.replace(/[^a-zA-Z0-9_-]/g, "_")}_${crypto
          .createHash("sha1")
          .update(file)
          .digest("hex")
          .slice(0, 6)}`;

        if (PHOTO_EXTS.has(ext)) {
          const outPhotoRel = `photos/${safeId}.webp`;
          const outThumbRel = `thumbs/${safeId}.webp`;
          const meta = await compressPhotoAsset(
            file,
            path.join(LOCAL_ASSETS_DIR, outPhotoRel),
            path.join(LOCAL_ASSETS_DIR, outThumbRel),
          );
          photos.push({
            id: safeId,
            title: "Us together",
            caption: `${formatDateLabel(meta.capturedAt)} — kept close`,
            collection: formatMonthCollection(meta.capturedAt),
            photoRel: outPhotoRel,
            thumbRel: outThumbRel,
            ...meta,
          });
          process.stdout.write(".");
        } else if (VIDEO_EXTS.has(ext)) {
          const outClipRel = `clips/${safeId}.mp4`;
          const outPosterRel = `posters/${safeId}.webp`;
          const meta = await transcodeClipAsset(
            file,
            path.join(LOCAL_ASSETS_DIR, outClipRel),
            path.join(LOCAL_ASSETS_DIR, outPosterRel),
          );
          clips.push({
            id: safeId,
            caption: `${formatDateLabel(meta.capturedAt)} — motion memory`,
            collection: "Our Clips",
            clipRel: outClipRel,
            posterRel: outPosterRel,
            ...meta,
          });
          process.stdout.write("v");
        }
      }
      console.log("");

      photos.sort((a, b) => b.capturedAt - a.capturedAt);
      clips.sort((a, b) => b.capturedAt - a.capturedAt);

      // Compute sampled palette accents from the real photos
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      for (const p of photos) {
        rSum += p.dominantRgb[0];
        gSum += p.dominantRgb[1];
        bSum += p.dominantRgb[2];
      }
      const n = Math.max(1, photos.length);
      const avgRgb = [Math.round(rSum / n), Math.round(gSum / n), Math.round(bSum / n)];
      const portraitPhotos = photos.filter((p) => p.height >= p.width);

      const palette = {
        sampledAt: new Date().toISOString(),
        photoCount: photos.length,
        clipCount: clips.length,
        averageToneRgb: avgRgb,
        accentRose: "#FF8FA3",
        accentMarigold: "#FFC46B",
        duskPlum: "#1B0E22",
      };

      manifest = {
        version: 1,
        generatedAt: new Date().toISOString(),
        exifStripped: true,
        heroPhotos: photos.slice(0, 8).map((p) => p.photoRel),
        avatars: {
          saee: (portraitPhotos[0] || photos[0])?.thumbRel ?? null,
          manthan: (portraitPhotos[1] || photos[1] || photos[0])?.thumbRel ?? null,
        },
        littleWindows: {
          saee: (photos[0] || null)?.photoRel ?? null,
          manthan: (photos[1] || photos[0] || null)?.photoRel ?? null,
        },
        photos,
        clips,
      };

      if (prepareLocal) {
        await fs.promises.writeFile(
          path.join(LOCAL_ASSETS_DIR, "palette.json"),
          JSON.stringify(palette, null, 2),
        );
        await fs.promises.writeFile(manifestPath, JSON.stringify(manifest, null, 2));
        const totalPhotoMb = (
          photos.reduce((acc, p) => acc + p.bytes + p.thumbBytes, 0) /
          (1024 * 1024)
        ).toFixed(2);
        const totalClipMb = (
          clips.reduce((acc, c) => acc + c.bytes + c.posterBytes, 0) /
          (1024 * 1024)
        ).toFixed(2);
        console.log(
          `Prepared ${photos.length} compressed WebP photos (${totalPhotoMb} MB incl. thumbs) and ${clips.length} H.264 720p clips (${totalClipMb} MB incl. posters) in gitignored assets-local/. EXIF/GPS stripped.`,
        );
      }
    } finally {
      if (cleanupDir) {
        await fs.promises.rm(cleanupDir, { recursive: true, force: true }).catch(() => {});
      }
    }
  } else if (fs.existsSync(manifestPath)) {
    manifest = JSON.parse(await fs.promises.readFile(manifestPath, "utf8"));
  } else {
    throw new Error("Run with --dir or --zip first to prepare compressed media.");
  }

  if (uploadLive) {
    const convexUrl = args["convex-url"] || process.env.EXPO_PUBLIC_CONVEX_URL;
    const email = args.email || process.env.US_IMPORT_EMAIL;
    const password = args.password || process.env.US_IMPORT_PASSWORD;
    let spaceId = args["space-id"] || process.env.US_IMPORT_SPACE_ID;
    if (!convexUrl || !email || !password) {
      throw new Error(
        "For --upload-live set EXPO_PUBLIC_CONVEX_URL, US_IMPORT_EMAIL, and US_IMPORT_PASSWORD (or pass --convex-url --email --password).",
      );
    }

    const { ConvexHttpClient } = await import("convex/browser");
    const { api } = await import("../convex/_generated/api.js");
    const client = new ConvexHttpClient(convexUrl);
    const signIn = await client.mutation(api.auth.signInWithUsernamePassword, {
      username: email.trim().toLowerCase(),
      password,
    });
    if (signIn?.status !== "complete" || !signIn?.tokens?.accessToken) {
      throw new Error("Could not authenticate with Convex Auth.");
    }
    client.setAuth(signIn.tokens.accessToken);

    if (!spaceId) {
      const mySpace = await client.query(api.spaces.getMySpace, {});
      spaceId = mySpace?.space?._id;
      if (!spaceId) throw new Error("No active space found for this account.");
    }

    const collectionIds = new Map();
    const existingCols = await client.query(api.memories.listCollections, { spaceId });
    for (const c of existingCols) collectionIds.set(c.title, c._id);

    async function ensureCollection(title) {
      if (collectionIds.has(title)) return collectionIds.get(title);
      const res = await client.mutation(api.memories.createCollection, {
        spaceId,
        title,
        kind: "everyday",
      });
      collectionIds.set(title, res.id);
      return res.id;
    }

    console.log(`Uploading ${manifest.photos.length} photos and ${manifest.clips.length} clips to private R2 + Convex...`);
    let firstPhotoKeys = null;
    for (const p of manifest.photos) {
      const photoBuf = await fs.promises.readFile(path.join(LOCAL_ASSETS_DIR, p.photoRel));
      const thumbBuf = await fs.promises.readFile(path.join(LOCAL_ASSETS_DIR, p.thumbRel));
      const [photoReq, thumbReq] = await Promise.all([
        client.action(api.media.requestUploadUrl, {
          spaceId,
          category: "photo",
          mimeType: "image/webp",
          bytes: photoBuf.length,
          width: p.width,
          height: p.height,
          extension: "webp",
        }),
        client.action(api.media.requestUploadUrl, {
          spaceId,
          category: "thumb",
          mimeType: "image/webp",
          bytes: thumbBuf.length,
          width: 320,
          height: 320,
          extension: "webp",
        }),
      ]);
      await uploadFileToSignedUrl(photoReq.uploadUrl, photoBuf, "image/webp");
      await uploadFileToSignedUrl(thumbReq.uploadUrl, thumbBuf, "image/webp");

      if (!firstPhotoKeys) {
        firstPhotoKeys = { r2Key: photoReq.objectKey, thumbR2Key: thumbReq.objectKey, blurhash: p.blurDataUrl, bytes: photoBuf.length };
      }

      const colId = await ensureCollection(p.collection);
      await client.mutation(api.memories.addMemory, {
        spaceId,
        kind: "photo",
        title: p.title,
        caption: p.caption,
        r2Key: photoReq.objectKey,
        thumbR2Key: thumbReq.objectKey,
        blurhash: p.blurDataUrl,
        mimeType: "image/webp",
        bytes: photoBuf.length,
        takenAt: p.capturedAt,
        collectionId: colId,
        tags: ["us", p.collection.toLowerCase()],
      });
      process.stdout.write("+");
    }

    if (firstPhotoKeys) {
      await client.mutation(api.days.postLittleWindow, {
        spaceId,
        kind: "photo",
        caption: "Our little window ♡",
        r2Key: firstPhotoKeys.r2Key,
        thumbR2Key: firstPhotoKeys.thumbR2Key,
        blurhash: firstPhotoKeys.blurhash,
        mimeType: "image/webp",
        bytes: firstPhotoKeys.bytes,
      });
      await client.mutation(api.spaces.updateProfile, {
        spaceId,
        avatarR2Key: firstPhotoKeys.thumbR2Key,
      });
    }

    for (const c of manifest.clips) {
      const clipBuf = await fs.promises.readFile(path.join(LOCAL_ASSETS_DIR, c.clipRel));
      const posterBuf = await fs.promises.readFile(path.join(LOCAL_ASSETS_DIR, c.posterRel));
      const [clipReq, posterReq] = await Promise.all([
        client.action(api.media.requestUploadUrl, {
          spaceId,
          category: "clip",
          mimeType: "video/mp4",
          bytes: clipBuf.length,
          width: c.width,
          height: c.height,
          durationSec: c.durationSec,
          extension: "mp4",
        }),
        client.action(api.media.requestUploadUrl, {
          spaceId,
          category: "thumb",
          mimeType: "image/webp",
          bytes: posterBuf.length,
          width: 400,
          height: 400,
          extension: "webp",
        }),
      ]);
      await uploadFileToSignedUrl(clipReq.uploadUrl, clipBuf, "video/mp4");
      await uploadFileToSignedUrl(posterReq.uploadUrl, posterBuf, "image/webp");

      await client.mutation(api.memories.addClip, {
        spaceId,
        caption: c.caption,
        r2Key: clipReq.objectKey,
        posterR2Key: posterReq.objectKey,
        blurhash: c.blurDataUrl,
        mimeType: "video/mp4",
        bytes: clipBuf.length,
        durationSec: c.durationSec,
        width: c.width,
        height: c.height,
        tags: ["us", "clip"],
      });
      process.stdout.write("C");
    }
    console.log("\nPrivate R2 + Convex import complete.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
