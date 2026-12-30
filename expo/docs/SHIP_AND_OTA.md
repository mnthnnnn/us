# US — Ship Free & OTA Guide (Cloudflare Pages + EAS Android APK)

## 1. Web / PWA Deployment (Cloudflare Pages — Free, Never Pauses)

1. Build the static PWA bundle from `expo/`:
   ```sh
   npx expo export --platform web
   ```
   This writes `expo/dist/` containing `index.html`, `manifest.webmanifest`, `sw.js`, `offline.html`, `download.html`, `_redirects`, and all iOS/PWA icons.
2. Deploy `expo/dist/` to Cloudflare Pages:
   ```sh
   npx wrangler pages deploy dist --project-name us-private
   ```
   *(Or drag-and-drop `expo/dist/` in Cloudflare Dashboard → Workers & Pages → Create → Pages → Upload assets.)*
3. Copy your `https://us-private.pages.dev` URL into **Cloudflare R2 → `us-media` → Settings → CORS Policy** `AllowedOrigins` so browser photo/clip uploads work on your live PWA URL.

---

## 2. Android APK + EAS Update OTA (Saee — Free Tier)

1. Log in to Expo EAS CLI from `expo/`:
   ```sh
   npx eas login
   npx eas init
   ```
2. Add `EXPO_PUBLIC_CONVEX_URL=https://pastel-antelope-235.convex.cloud` inside **Expo Dashboard → Project → Environment variables** (`preview` & `production`).
3. Build Saee's installable Android `.apk` cleanly on EAS free tier:
   ```sh
   npx eas build --platform android --profile preview
   ```
4. Once built, copy the direct `.apk` download link into `public/download.html` (`#android-apk-btn`) and redeploy `dist/` so both Android APK download and iPhone install guide live on `/download.html`.
5. Push future updates over-the-air (reaches Saee automatically on next app open):
   ```sh
   npx eas update --branch preview --message "Gentle update"
   ```

### When Saee DOES vs DOES NOT need to reinstall the `.apk`
- **No reinstall needed (OTA updates on next open):** UI tweaks, copy changes, new screens inside existing routes/components, styling, motion timings, bug fixes in TypeScript/React, and Convex schema/function updates.
- **APK reinstall IS needed:** Changing `"version"` in `app.json` (which sets `runtimeVersion` via `appVersion`), adding/upgrading native Expo SDK modules/C++/Java code, changing `app.json` Android permissions (`CAMERA`, `RECORD_AUDIO`, `POST_NOTIFICATIONS`, `USE_BIOMETRIC`), changing the app icon/package ID, or linking native WebRTC (`react-native-webrtc`) in a fresh build.
