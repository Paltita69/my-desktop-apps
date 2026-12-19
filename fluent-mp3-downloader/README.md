<div align="center">

<img src="assets/icon-512.png" width="128" alt="Fluent MP3 Downloader icon">

# Fluent MP3 Downloader

**Paste a link or type a song name — get a tagged MP3 from YouTube, TikTok and Spotify.**
A free, 100 % open-source Windows app with a native **Microsoft Fluent Design** look.

![Open source](https://img.shields.io/badge/open%20source-100%25-0078D4?style=for-the-badge&logo=opensourceinitiative&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-2EA043?style=for-the-badge)
![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4?style=for-the-badge&logo=windows11&logoColor=white)
![Version](https://img.shields.io/badge/version-0.5.0-6B69D6?style=for-the-badge)

[**English**](README.md) · [Tiếng Việt](README.vi.md)

<img src="screenshots/01-download.png" alt="Fluent MP3 Downloader — Download page" width="860">

</div>

---

## ✨ Highlights

| | |
|---|---|
| 🎨 **Fluent Design** | Segoe UI Variable, NavigationView, WinUI controls, InfoBars, content dialogs, Lucide icons |
| 🪟 **Mica** | Windows 11 Mica backdrop applied by the OS itself; a solid Fluent background is used on Windows 10 |
| 🌈 **Windows accent** | Follows your Windows accent color automatically, or pick from the 48 Microsoft colors / any hex |
| 🎵 **3 sources** | YouTube, TikTok, Spotify — links, playlists or just a song name |
| 🏷️ **Tagged MP3** | Cover art, title, artist, album and year embedded; edit tags before downloading |
| ⚡ **Smart queue** | 1–4 parallel downloads, speed limit, auto retry, taskbar progress |
| 🕘 **History** | Grouped by day — play, show in folder, download again, delete |
| 🌐 **EN / VI** | English and Vietnamese, light / dark / system theme, 3 text sizes |

## 🖼️ Screenshots

| | |
|:---:|:---:|
| <img src="screenshots/02-history.png" alt="History (dark)"> | <img src="screenshots/03-settings.png" alt="Settings › General (dark)"> |
| **History** — dark theme | **Settings › General** — accent color, text size, language |
| <img src="screenshots/04-downloads-settings.png" alt="Settings › Downloads (light)"> | <img src="screenshots/01-download.png" alt="Download queue (light)"> |
| **Settings › Downloads** — tidy expanders | **Queue** — live progress |

> Screenshots use a simulated Mica backdrop; on Windows 11 the real Mica takes its color from your wallpaper.

## 🧰 Tech stack

<div align="center">

<img src="https://skillicons.dev/icons?i=tauri,rust,react,ts,vite,tailwind,nodejs,pnpm&perline=8" alt="Tauri, Rust, React, TypeScript, Vite, Tailwind CSS, Node.js, pnpm">

![Lucide](https://img.shields.io/badge/Lucide%20Icons-F56565?style=flat-square&logo=lucide&logoColor=white)
![Zustand](https://img.shields.io/badge/Zustand-433E38?style=flat-square)
![yt-dlp](https://img.shields.io/badge/yt--dlp-FF0000?style=flat-square&logo=youtube&logoColor=white)
![FFmpeg](https://img.shields.io/badge/FFmpeg-007808?style=flat-square&logo=ffmpeg&logoColor=white)
![Deno](https://img.shields.io/badge/Deno-000000?style=flat-square&logo=deno&logoColor=white)

</div>

| Layer | Technology |
|---|---|
| Shell | **Tauri 2** (Rust) — `window-vibrancy` for Mica |
| UI | **React 18**, **TypeScript**, **Vite**, **Tailwind CSS** |
| Design | Microsoft Fluent Design 2 (WinUI 3 tokens), [Lucide](https://lucide.dev) icons |
| Engines | yt-dlp (download) · ffmpeg (convert + tags) · Deno (optional, avoids YouTube 403) |

## 🚀 Getting started

**Requirements:** [Node.js 18+](https://nodejs.org), [pnpm](https://pnpm.io), [Rust](https://rustup.rs) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/).

```bash
pnpm install        # install dependencies
pnpm dev            # run the desktop app in dev mode
pnpm build          # build the Windows installer (NSIS)
```

This project is a member of a **Cargo workspace** (`members = ["*/src-tauri"]`), so all Tauri projects in the parent folder share one `target/` cache. The installer is written to `target/release/bundle/nsis/`.

On first launch the app offers to download **yt-dlp**, **ffmpeg** and (recommended) **Deno** for you. If SmartScreen warns about the unsigned installer, choose **More info → Run anyway**.

Regenerate every icon with `pip install pillow numpy && python scripts/generate-icons.py`.

## ⌨️ Shortcuts

| Keys | Action |
|---|---|
| `Ctrl` + `K` or `/` | Focus the search box |
| `Ctrl` + `V` | Paste a link anywhere |
| `Ctrl` + `1` / `2` / `3` | Download / History / Settings |
| `?` | Show all shortcuts |

## 📁 Project structure

```
fluent-mp3-downloader/
├─ app/src/
│  ├─ components/        Fluent controls (Button, Select, Overlay, InfoBar…) + feature components
│  ├─ layout/            TitleBar, NavPane
│  ├─ pages/             Download, History, Settings
│  └─ lib/               theme (accent), effect (Mica), i18n, stores, queue, tools
├─ src-tauri/            Rust backend, config, capabilities, icons
├─ store-assets/         Microsoft Store logo set (see its README)
├─ scripts/              Icon generator
└─ screenshots/
```

## 🤝 Open source

Fluent MP3 Downloader is **fully open source** under the [MIT License](LICENSE) — use it, learn from it, fork it, improve it. Issues and pull requests are welcome.

> Only download content you own or have permission to use.

## 👤 Credits

- **Author:** `minhtrong67`
- **AI support:** Claude Sonnet 5.5 (Anthropic)
- Built on [Tauri](https://tauri.app), [yt-dlp](https://github.com/yt-dlp/yt-dlp), [FFmpeg](https://ffmpeg.org), [Lucide](https://lucide.dev)
