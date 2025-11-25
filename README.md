# BBC Gallery Viewer PWA

This repo hosts a standalone progressive web app that recreates the BBC "Your Pictures" gallery experience with a mobile-first layout, caption overlays, and swipe navigation.

## Features
- Paste a BBC article URL or raw HTML to hydrate the gallery locally (no server round-trip after load).
- Full-screen hero image that scales to the viewport while maintaining aspect ratio.
- Overlay captions with image count, accessible keyboard navigation, and swipe gestures.
- Installable via browser (manifest + service worker) with offline caching of core assets.
- Demo dataset to showcase the UI without a live BBC page.

## Getting Started
1. Install dependencies: _none_; this is a pure frontend app.
2. Serve the folder via any static server, for example:
   ```powershell
   npx http-server . -p 4173
   ```
3. Open `http://localhost:4173` in a modern browser.
4. Paste a BBC article URL or HTML, or tap **Try demo images**.

## Development Notes
- Core UI logic lives in `app.js`; styles in `app.css`.
- The service worker uses a cache-first strategy for the app shell and a network-first fallback for remote images.
- Icons under `icons/` are the same as the Chrome extension, reused here for install banners.

## Creating a New Repo
To publish these files to a fresh git repository:
```powershell
cd pwa-app
rm -r .git  # only if a git folder already exists
git init
git add .
git commit -m "feat: bootstrap BBC gallery PWA"
git remote add origin <your-new-repo-url>
git push -u origin main
```
Replace `<your-new-repo-url>` with the remote you created on GitHub (or elsewhere).
