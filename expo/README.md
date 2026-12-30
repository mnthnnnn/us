# US — Made by Manthan. Only for us.

A private two-person app for **Manthan** (iOS Home-Screen PWA) and **Saee** (Android APK + OTA updates), built with **Expo + React Native + TypeScript**, **Convex** (database, auth, realtime queries, crons), and **Cloudflare R2** (`us-media`, `us-backups`, short-lived signed URLs only).

---

## Quick Start

```bash
npm install
cp .env.example .env
npx convex dev --once
npm run typecheck
npm run lint
npm test
npx expo export --platform web
```

---

## Environment Variables (Names Only — Never Commit Values)

### Client (`.env` / `.env.local` — gitignored)
- `EXPO_PUBLIC_CONVEX_URL` — Your Convex deployment URL (`https://pastel-antelope-235.convex.cloud`)
- `EXPO_PUBLIC_APP_ENV` — `development` | `preview` | `production`
- `EXPO_PUBLIC_INVITE_HOST` — Optional custom domain host for universal invite links

### Server (`npx convex env set` / Convex Dashboard -> Environment Variables)
- `R2_ENDPOINT` — Cloudflare R2 jurisdiction-specific S3 endpoint
- `R2_MEDIA_BUCKET` — Private media bucket (`us-media`)
- `R2_BACKUPS_BUCKET` — Private JSON/ZIP backup bucket (`us-backups`)
- `R2_ACCESS_KEY_ID` — R2 API token access key ID
- `R2_SECRET_ACCESS_KEY` — R2 API token secret access key
- `VAPID_PUBLIC_KEY` — Public Web Push VAPID key
- `VAPID_PRIVATE_KEY` — Private Web Push VAPID key (never placed in `.env` or client code)
- `VAPID_SUBJECT` — `mailto:` contact URI for Web Push
- `TURN_KEY_ID` & `TURN_KEY_API_TOKEN` *(or `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL`)* — Optional Cloudflare Calls / Metered TURN relay credentials for cellular-to-cellular symmetric NAT calls
- `SITE_URL` — App redirect/auth URL (`pab296a2210ab4b388cff717c2aa35f70://` or HTTPS domain)
- `EXPO_ACCESS_TOKEN` — Optional Expo Push access token for production EAS push throughput

---

## Private Media Import (Personal Photos Never Committed to Git/APK/dist)

- Local preview media lives only in `assets-local/` (listed in `.gitignore`).
- Before importing to your real two-person space in R2 (`us-media`), keep your repo private and never bundle raw personal photos into `dist/` or APKs.
- Configure R2 CORS whenever adding or changing your Cloudflare Pages domain:

```bash
node scripts/set-r2-cors.mjs
```

---

## Deployment Checklist

### 1. Convex Backend
```bash
npx convex deploy
```

### 2. Web & iPhone PWA (Vercel or Cloudflare Pages)
**Vercel (`vercel.json` included)**:
```bash
npx expo export --platform web
npx vercel --prod
```
In Vercel Project Settings: set `EXPO_PUBLIC_CONVEX_URL=https://pastel-antelope-235.convex.cloud` and turn **Deployment Protection OFF** so iPhone Safari PWA & `/sw.js` push work without SSO gating.

**Or Cloudflare Pages**:
```bash
npx expo export --platform web
npx wrangler pages deploy dist --project-name us-private
```
After deploying on either host, add your live `https://...` origin to `us-media` CORS (`node scripts/set-r2-cors.mjs --origin https://<your-domain>`) and open `/download.html` on iPhone Safari (`Share -> Add to Home Screen`) to enable Web Push.

### 3. Android APK & OTA Updates (Saee — EAS)
```bash
npx eas-cli login
npx eas-cli build --platform android --profile preview
```
Paste the resulting direct `.apk` download link into `public/download.html` (`#android-apk-btn`) and push lightweight OTA updates between APK rebuilds:
```bash
npx eas-cli update --branch preview --message "UI or bugfix update"
```
*(Note: native code/permission/SDK upgrades still require rebuilding the APK.)*

---

## Launch Rehearsal Checklist (Before Handing to Saee)
1. **Make the repository private** and rotate/delete any temporary test API keys or throwaway test accounts.
2. Create your real two-person space on Manthan's account, customize your **Welcome Letter for Saee** in **Us -> Settings -> Our Space**, and set `Our anniversary` (`12 Aug 2026`), birthdays (`22 Oct 2006` / `12 Jun 2009`), and days start date (`29 June 2026`).
3. Generate the single-use invite code (`Us -> Settings -> Our Space -> Invite & Space Setup`).
4. Install the Android APK on Saee's phone (`Settings -> Notifications` & Android Widget setup in `Settings -> Home Screen Widgets`).
5. Have Saee enter the invite code, merge the two circles on `/lock`, read her **Surprise Welcome Envelope**, and verify one photo upload, one text message, and one audio/video call end-to-end.
