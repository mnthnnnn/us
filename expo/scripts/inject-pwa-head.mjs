import fs from "node:fs";
import path from "node:path";

const distIndex = path.resolve("dist", "index.html");
if (!fs.existsSync(distIndex)) {
  throw new Error(`dist/index.html not found at ${distIndex}`);
}

let html = fs.readFileSync(distIndex, "utf8");

// Ensure viewport includes viewport-fit=cover & interactive-widget=resizes-content so iOS/Android PWA keeps top headers fixed when the keyboard opens.
html = html.replace(
  /<meta\s+name="viewport"\s+content="[^"]*"\s*\/?>/i,
  '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover, shrink-to-fit=no, interactive-widget=resizes-content" />',
);

html = html.replace(
  /<title>[^<]*<\/title>/i,
  "<title>US — Made by Manthan. Only for us.</title>",
);

const pwaHeadTags = `
  <meta name="theme-color" content="#FFF8F0" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="default" />
  <meta name="apple-mobile-web-app-title" content="US" />
  <link rel="manifest" href="/manifest.webmanifest" />
  <link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png" />
  <link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png" />
  <link rel="apple-touch-startup-image" href="/splash/apple-splash.png" />
  <style id="us-pwa-reset">
    html, body, #root {
      width: 100%;
      height: 100%;
      margin: 0;
      overflow: hidden;
      background-color: #FFF8F0;
      transition: background-color 220ms ease-out;
      overscroll-behavior: none;
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
    }
    html.dark, html.dark body, html.dark #root {
      background-color: #190E22;
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        transition-duration: 0.01ms !important;
      }
    }
  </style>
`;

if (!html.includes('rel="manifest"')) {
  html = html.replace("</head>", `${pwaHeadTags}</head>`);
}

fs.writeFileSync(distIndex, html, "utf8");
console.log("Injected iOS/Android PWA manifest and standalone meta tags into dist/index.html");
