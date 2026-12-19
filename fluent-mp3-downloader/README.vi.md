<div align="center">

<img src="assets/icon-512.png" width="128" alt="Biểu tượng Fluent MP3 Downloader">

# Fluent MP3 Downloader

**Dán link hoặc gõ tên bài hát — nhận file MP3 đầy đủ thông tin từ YouTube, TikTok và Spotify.**
Ứng dụng Windows miễn phí, **mã nguồn mở 100 %**, giao diện **Microsoft Fluent Design** chuẩn.

![Open source](https://img.shields.io/badge/m%C3%A3%20ngu%E1%BB%93n%20m%E1%BB%9F-100%25-0078D4?style=for-the-badge&logo=opensourceinitiative&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-2EA043?style=for-the-badge)
![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4?style=for-the-badge&logo=windows11&logoColor=white)
![Version](https://img.shields.io/badge/version-0.5.0-6B69D6?style=for-the-badge)

[English](README.md) · [**Tiếng Việt**](README.vi.md)

<img src="screenshots/01-download.png" alt="Fluent MP3 Downloader — trang Tải xuống" width="860">

</div>

---

## ✨ Điểm nổi bật

| | |
|---|---|
| 🎨 **Fluent Design** | Segoe UI Variable, NavigationView, control WinUI, InfoBar, hộp thoại, icon Lucide |
| 🪟 **Mica** | Nền Mica của Windows 11 do chính hệ điều hành áp dụng; tự dùng nền đặc kiểu Fluent trên Windows 10 |
| 🌈 **Màu nhấn Windows** | Tự động theo màu nhấn của Windows, hoặc chọn trong 48 màu Microsoft / mã hex bất kỳ |
| 🎵 **3 nguồn** | YouTube, TikTok, Spotify — link, playlist hoặc chỉ cần tên bài |
| 🏷️ **MP3 có thông tin** | Nhúng ảnh bìa, tên bài, nghệ sĩ, album, năm; sửa thông tin trước khi tải |
| ⚡ **Hàng đợi thông minh** | Tải song song 1–4, giới hạn tốc độ, tự thử lại, tiến độ trên thanh tác vụ |
| 🕘 **Lịch sử** | Gom theo ngày — phát, mở thư mục, tải lại, xoá |
| 🌐 **EN / VI** | Tiếng Anh và tiếng Việt, giao diện sáng / tối / hệ thống, 3 cỡ chữ |

## 🖼️ Ảnh chụp màn hình

| | |
|:---:|:---:|
| <img src="screenshots/02-history.png" alt="Lịch sử (nền tối)"> | <img src="screenshots/03-settings.png" alt="Cài đặt › Chung (nền tối)"> |
| **Lịch sử** — nền tối | **Cài đặt › Chung** — màu nhấn, cỡ chữ, ngôn ngữ |
| <img src="screenshots/04-downloads-settings.png" alt="Cài đặt › Tải xuống (nền sáng)"> | <img src="screenshots/01-download.png" alt="Hàng đợi tải (nền sáng)"> |
| **Cài đặt › Tải xuống** — mục gấp gọn | **Hàng đợi** — tiến độ trực tiếp |

> Ảnh được dựng với nền Mica giả lập; trên Windows 11, Mica thật lấy màu từ hình nền của bạn.

## 🧰 Công nghệ

<div align="center">

<img src="https://skillicons.dev/icons?i=tauri,rust,react,ts,vite,tailwind,nodejs,pnpm&perline=8" alt="Tauri, Rust, React, TypeScript, Vite, Tailwind CSS, Node.js, pnpm">

![Lucide](https://img.shields.io/badge/Lucide%20Icons-F56565?style=flat-square&logo=lucide&logoColor=white)
![Zustand](https://img.shields.io/badge/Zustand-433E38?style=flat-square)
![yt-dlp](https://img.shields.io/badge/yt--dlp-FF0000?style=flat-square&logo=youtube&logoColor=white)
![FFmpeg](https://img.shields.io/badge/FFmpeg-007808?style=flat-square&logo=ffmpeg&logoColor=white)
![Deno](https://img.shields.io/badge/Deno-000000?style=flat-square&logo=deno&logoColor=white)

</div>

| Lớp | Công nghệ |
|---|---|
| Vỏ | **Tauri 2** (Rust) — `window-vibrancy` cho Mica |
| Giao diện | **React 18**, **TypeScript**, **Vite**, **Tailwind CSS** |
| Thiết kế | Microsoft Fluent Design 2 (token WinUI 3), icon [Lucide](https://lucide.dev) |
| Engine | yt-dlp (tải) · ffmpeg (chuyển đổi + gắn thông tin) · Deno (tuỳ chọn, tránh lỗi 403 của YouTube) |

## 🚀 Bắt đầu

**Yêu cầu:** [Node.js 18+](https://nodejs.org), [pnpm](https://pnpm.io), [Rust](https://rustup.rs) và [điều kiện cần của Tauri](https://tauri.app/start/prerequisites/).

```bash
pnpm install        # cài dependency
pnpm dev            # chạy app desktop ở chế độ dev
pnpm build          # build trình cài đặt Windows (NSIS)
```

Dự án là thành viên của một **Cargo workspace** (`members = ["*/src-tauri"]`), nên mọi dự án Tauri trong thư mục cha dùng chung một bộ nhớ đệm `target/`. Trình cài đặt nằm ở `target/release/bundle/nsis/`.

Lần đầu mở app sẽ đề nghị tải **yt-dlp**, **ffmpeg** và (khuyên dùng) **Deno** giúp bạn. Nếu SmartScreen cảnh báo trình cài đặt chưa ký số, chọn **More info → Run anyway**.

Sinh lại toàn bộ icon: `pip install pillow numpy && python scripts/generate-icons.py`.

## ⌨️ Phím tắt

| Phím | Chức năng |
|---|---|
| `Ctrl` + `K` hoặc `/` | Chuyển tới ô tìm kiếm |
| `Ctrl` + `V` | Dán link ở bất kỳ đâu |
| `Ctrl` + `1` / `2` / `3` | Tải xuống / Lịch sử / Cài đặt |
| `?` | Xem toàn bộ phím tắt |

## 📁 Cấu trúc dự án

```
fluent-mp3-downloader/
├─ app/src/
│  ├─ components/        Control Fluent (Button, Select, Overlay, InfoBar…) + component tính năng
│  ├─ layout/            TitleBar, NavPane
│  ├─ pages/             Tải xuống, Lịch sử, Cài đặt
│  └─ lib/               theme (màu nhấn), effect (chất liệu), i18n, stores, queue, tools
├─ src-tauri/            Backend Rust, cấu hình, capabilities, icon
├─ store-assets/         Bộ logo cho Microsoft Store (xem README trong thư mục)
├─ scripts/              Trình sinh icon
└─ screenshots/
```

## 🤝 Mã nguồn mở

Fluent MP3 Downloader là phần mềm **mã nguồn mở hoàn toàn** theo [giấy phép MIT](LICENSE) — bạn có thể dùng, học hỏi, fork và cải tiến. Rất hoan nghênh issue và pull request.

> Chỉ tải nội dung bạn sở hữu hoặc được phép sử dụng.

## 👤 Ghi công

- **Tác giả:** `minhtrong67`
- **AI hỗ trợ:** Claude Sonnet 5.5 (Anthropic)
- Xây dựng trên [Tauri](https://tauri.app), [yt-dlp](https://github.com/yt-dlp/yt-dlp), [FFmpeg](https://ffmpeg.org), [Lucide](https://lucide.dev)
