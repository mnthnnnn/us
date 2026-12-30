# US — Free-Tier Discipline, Dashboard Checklist & R2 Backup Restore

## 1. Free-Tier Usage Discipline (Convex + Cloudflare R2)

| Resource | Free Tier Limit | How US Stays Safely Inside |
| --- | --- | --- |
| **Convex Function Calls** | 1,000,000 / month | All feeds (`chat.listMessages`, `memories.listMemories`, `letters.listLetters`, `days.listHistory`, `notifications.listNotifications`) use `paginationOptsValidator`. Signed read URLs batch up to 30 R2 keys in one `getSignedReadUrls` call. Crons run hourly (daily reminder) and every 5 minutes (only checking indexed `by_status_unlock` where `status === "sealed"`). |
| **Convex Database** | 0.5 GB | **Zero media stored in Convex.** Every photo, thumbnail, clip, voice note, and file is stored in Cloudflare R2 and referenced only by a short `r2Key` string + small metadata. Estimated DB footprint for 2 people over 3 years is < 15 MB. |
| **Convex Bandwidth / Egress** | 1 GB / month | Media bytes never cross Convex! Photos (`~150–400 KB` WebP) and clips (`<= 100 MB`) flow directly between the phone and Cloudflare R2 via short-lived signed URLs. |
| **Cloudflare R2 (`us-media` + `us-backups`)** | 10 GB storage / month, **0 egress fees** | Photos compress on-device to WebP (`max 2048px`, `~150–400 KB`) + `400px` thumbnail (`~20–50 KB`). Clips cap at 720p H.264 (`1.5–2.5 Mbps`, <= 2 min). Voice notes cap at `24–32 kbps` AAC/Opus mono. |

**Expected monthly usage for 2 people:** ~40,000–90,000 Convex calls/month (< 10% of free limit), < 5 MB DB growth/month, and < 200 MB R2 storage/month.

---

## 2. WebRTC Calls & TURN Decision (Deferred to Calls Step)

- `convex/calls.ts` already implements reactive WebRTC signaling (`startCall`, `sendSignal`, `updateCallState`, `listCallHistory`).
- **TURN decision:** Direct peer-to-peer WebRTC fails on restrictive mobile carrier NATs (~15–25% of calls). In the Calls build step, add short-lived server-issued TURN credentials via Cloudflare Calls / Metered TURN inside a Convex action so TURN secrets never ship in the mobile app.

---

## 3. Exact Ordered Checklist — Convex & Cloudflare Dashboards

### A. Cloudflare R2 Dashboard
1. Log in to **Cloudflare Dashboard → R2 Object Storage**.
2. Verify both buckets exist and remain **Private** (do **NOT** enable R2.dev public access or custom public domains):
   - `us-media`
   - `us-backups`
3. Open `us-media` → **Settings → CORS Policy** and add a rule allowing `PUT` and `GET` from your Expo/web origins with `AllowedHeaders: ["Content-Type"]` and `ExposeHeaders: ["ETag"]` (needed for browser uploads; native iOS/Android ignore CORS).
4. In **R2 → Manage R2 API Tokens**, ensure your S3 API Token (`Access Key ID` + `Secret Access Key`) has **Object Read & Write** scoped only to `us-media` and `us-backups`. *(Note: since credentials were pasted in chat during setup, consider rotating the R2 API token after testing and storing only the fresh key in Convex.)*

### B. Convex Dashboard (Deployment: `pastel-antelope-235`)
1. From `expo/`, authenticate Convex CLI and push your schema & functions:
   ```sh
   cd expo
   npx convex dev --once
   ```
   *(Or `npx convex deploy` for production once verified.)*
2. Generate `JWT_PRIVATE_KEY` & `JWKS` for `@convex-dev/auth` (per Convex Auth docs) and set **all server-side secrets** in **Convex Dashboard → Settings → Environment Variables** (or via `npx convex env set`):
   - `R2_ENDPOINT` = `https://2efa878e8439b6eea9dc412557389da1.r2.cloudflarestorage.com`
   - `R2_MEDIA_BUCKET` = `us-media`
   - `R2_BACKUPS_BUCKET` = `us-backups`
   - `R2_ACCESS_KEY_ID` = `<your R2 Access Key ID>`
   - `R2_SECRET_ACCESS_KEY` = `<your R2 Secret Access Key>`
   - `JWT_PRIVATE_KEY` = `<PKCS#8 private key>`
   - `JWKS` = `<public JWKS JSON>`
   - `SITE_URL` = `pab296a2210ab4b388cff717c2aa35f70://`
   - `EXPO_ACCESS_TOKEN` = `<optional Expo Push access token>`
3. In **Convex Dashboard → Schedules / Crons**, verify all 4 scheduled jobs appear:
   - `unlock due letters` (every 5m)
   - `expire voluntary presence` (every 15m)
   - `gentle daily question reminder` (every 1h)
   - `daily space backup to R2` (daily 21:00 UTC / 2:30 AM IST)

---

## 4. R2 Backup & Restore Procedure (`us-backups`)

1. **Automated & On-Demand Backups:** `exports.runScheduledBackups` runs daily and uploads a sanitized JSON snapshot (`backups/<spaceId>/daily-YYYY-MM-DD.json`) to `us-backups`. Either member can also tap **Run backup to R2 us-backups** in **Us → Export & backup** (`exports.runSpaceBackup`) to get a 15-minute signed download URL.
2. **Restore Drill:**
   - Download the latest `daily-YYYY-MM-DD.json` from `us-backups` (never contains sealed letters prior to unlock or private moods).
   - Verify JSON parses cleanly (`schemaVersion: 1`, `memories`, `revealedAnswers`, `letters`, `plans`, `futureGoals`).
   - To restore into a new Convex deployment, create a new space and run an import script/internal mutation inserting each table's records while preserving the existing `r2Key` pointers against `us-media`.
