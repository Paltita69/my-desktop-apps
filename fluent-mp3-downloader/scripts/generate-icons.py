#!/usr/bin/env python3
"""Sinh toàn bộ bộ icon của Fluent MP3 theo phong cách Microsoft Fluent Design (Windows 11).

Chạy:  pip install pillow numpy && python scripts/generate-icons.py

Ngôn ngữ thiết kế: ô vuông bo góc kiểu Windows 11, nền gradient xanh "Windows blue",
viền sáng mảnh phía trên, bóng đổ mềm, nốt nhạc trắng và huy hiệu "tải xuống" bằng kính mờ.
"""
import io
import math
import os
import struct

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ICONS = os.path.join(ROOT, "src-tauri", "icons")
S = 2048            # vẽ ở 2048 rồi thu nhỏ để viền mượt
K = S / 1024        # hệ toạ độ thiết kế: 1024 × 1024

BLUE = ((0x5F, 0xCB, 0xFF), (0x00, 0x78, 0xD4), (0x00, 0x3F, 0x92))      # sáng → chuẩn → đậm
SLATE = ((0xA3, 0xB1, 0xC2), (0x5E, 0x6E, 0x82), (0x2F, 0x3A, 0x49))     # trình gỡ cài đặt
ACCENT_ON_WHITE = (0x00, 0x5F, 0xB8)
WHITE = (255, 255, 255, 255)


def sc(v):
    return v * K


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def diagonal_gradient(colors):
    """Gradient chéo (trên-trái → dưới-phải) 3 điểm dừng."""
    c0, c1, c2 = (np.array(c, dtype=np.float32) for c in colors)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    t = (xx + yy) / (2 * (S - 1))
    a = np.clip(t / 0.55, 0, 1)[..., None]
    b = np.clip((t - 0.55) / 0.45, 0, 1)[..., None]
    lo = c0 + (c1 - c0) * a
    hi = c1 + (c2 - c1) * b
    rgb = np.where((t < 0.55)[..., None], lo, hi)
    out = np.dstack([rgb, np.full((S, S), 255, dtype=np.float32)])
    return Image.fromarray(out.astype(np.uint8), "RGBA")


def tile_mask(inset=70, radius=206):
    m = Image.new("L", (S, S), 0)
    ImageDraw.Draw(m).rounded_rectangle([sc(inset), sc(inset), S - sc(inset), S - sc(inset)], radius=sc(radius), fill=255)
    return m


def blur(img, r):
    return img.filter(ImageFilter.GaussianBlur(sc(r)))


def tinted_shadow(alpha_mask, dy, r, alpha, color=(0, 20, 70)):
    """Bóng đổ mềm từ một mặt nạ alpha."""
    a = alpha_mask.point(lambda v: v * alpha // 255)
    layer = Image.new("RGBA", (S, S), color + (0,))
    layer.putalpha(a)
    layer = ImageChops.offset(layer, 0, int(sc(dy)))
    return blur(layer, r)


def brush(d, pts, width, fill, taper=None):
    """Nét vẽ tròn đầu: nối các điểm bằng chuỗi hình tròn."""
    for i, (x, y) in enumerate(pts):
        w = width if taper is None else width * (1 + (taper - 1) * i / max(1, len(pts) - 1))
        r = sc(w) / 2
        d.ellipse([sc(x) - r, sc(y) - r, sc(x) + r, sc(y) + r], fill=fill)


def bezier(p0, p1, p2, p3, n=90):
    out = []
    for i in range(n + 1):
        t = i / n
        u = 1 - t
        out.append((
            u ** 3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t ** 3 * p3[0],
            u ** 3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t ** 3 * p3[1],
        ))
    return out


def line_pts(a, b, n=40):
    return [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n + 1)]


def note_layer(dx=0, dy=0):
    """Nốt móc đơn màu trắng."""
    lay = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    cx, cy, rx, ry, ang = 352 + dx, 650 + dy, 124, 96, math.radians(-24)
    pts = []
    for i in range(240):
        t = i / 240 * math.tau
        x, y = rx * math.cos(t), ry * math.sin(t)
        pts.append((sc(cx + x * math.cos(ang) - y * math.sin(ang)), sc(cy + x * math.sin(ang) + y * math.cos(ang))))
    d.polygon(pts, fill=WHITE)                                                                  # thân nốt
    d.rounded_rectangle([sc(430 + dx), sc(246 + dy), sc(482 + dx), sc(660 + dy)], radius=sc(24), fill=WHITE)  # cán
    flag = bezier((456 + dx, 262 + dy), (560 + dx, 318 + dy), (676 + dx, 372 + dy), (652 + dx, 510 + dy))
    brush(d, flag, 54, WHITE, taper=0.62)                                                       # cờ nốt
    return lay


def badge_layer(arrow, cx=706, cy=706, r=176, simple=False):
    lay = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    d.ellipse([sc(cx - r), sc(cy - r), sc(cx + r), sc(cy + r)], fill=(255, 255, 255, 246))
    col = tuple(arrow) + (255,)
    w = 40
    brush(d, line_pts((cx, cy - 78), (cx, cy + 40)), w, col)
    brush(d, line_pts((cx - 62, cy - 22), (cx, cy + 46)), w, col)
    brush(d, line_pts((cx + 62, cy - 22), (cx, cy + 46)), w, col)
    if not simple:
        brush(d, line_pts((cx - 70, cy + 92), (cx + 70, cy + 92)), 34, col)
    return lay


def zoom(layer, k, ox=0, oy=0, pivot=(512, 512)):
    """Phóng to/thu nhỏ một lớp quanh điểm pivot (toạ độ lưới 1024) rồi dịch (ox, oy)."""
    px, py = sc(pivot[0]), sc(pivot[1])
    return layer.transform(layer.size, Image.AFFINE, (1 / k, 0, px - px / k - sc(ox) / k, 0, 1 / k, py - py / k - sc(oy) / k), resample=Image.BICUBIC)


def draw_icon(colors=BLUE, arrow=ACCENT_ON_WHITE, tier="full"):
    """tier: full (≥64px, có bóng + đủ chi tiết) · mid (32–48px, gọn) · small (≤24px, ô to hơn, chi tiết lớn hơn)."""
    inset = {"full": 70, "mid": 40, "small": 22}[tier]
    mask = tile_mask(inset=inset, radius=206 * (1024 - 2 * inset) / 884)
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    if tier == "full":
        img = Image.alpha_composite(img, tinted_shadow(mask, dy=22, r=26, alpha=95))

    tile = diagonal_gradient(colors)
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse([sc(40), sc(-220), sc(760), sc(420)], fill=(255, 255, 255, 70))
    tile = Image.alpha_composite(tile, blur(glow, 70))                       # ánh sáng mềm như Mica
    clipped = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    clipped.paste(tile, (0, 0), mask)
    img = Image.alpha_composite(img, clipped)

    # viền sáng mảnh: đậm ở trên, mờ dần xuống dưới (chỉ khi đủ lớn để nhìn thấy)
    if tier != "small":
        edge = ImageChops.subtract(mask, mask.filter(ImageFilter.MinFilter(9)))
        fade = ImageChops.invert(Image.linear_gradient("L").resize((S, S))).point(lambda v: int(v * 0.55))
        rim = Image.new("RGBA", (S, S), (255, 255, 255, 0))
        rim.putalpha(ImageChops.multiply(edge, fade))
        img = Image.alpha_composite(img, rim)

    note = note_layer(dx=8, dy=-26)
    badge = badge_layer(arrow, simple=tier != "full", r=176 if tier == "full" else 188)
    if tier == "small":
        note = zoom(note, 1.22, ox=-10, oy=-6)           # nốt nhạc lớn hơn cho dễ đọc ở 16–24px
        badge = zoom(badge, 0.98, ox=22, oy=22)
    elif tier == "mid":
        note = zoom(note, 1.08, ox=-4, oy=-2)
        badge = zoom(badge, 1.0, ox=12, oy=12)
    if tier == "full":
        img = Image.alpha_composite(img, tinted_shadow(note.split()[3], dy=14, r=16, alpha=100))
    img = Image.alpha_composite(img, note)
    if tier == "full":
        img = Image.alpha_composite(img, tinted_shadow(badge.split()[3], dy=14, r=16, alpha=120))
    img = Image.alpha_composite(img, badge)
    return img


def padded(img, content=0.8):
    """Thu nhỏ biểu tượng vào giữa canvas trong suốt (cho ô Start / Store có lề an toàn)."""
    k = int(S * content)
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    out.alpha_composite(img.resize((k, k), Image.LANCZOS), ((S - k) // 2, (S - k) // 2))
    return out


def save_png(img, path, size):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.resize((size, size), Image.LANCZOS).save(path, optimize=True)


def _dib(im):
    """Khung ICO dạng bitmap (DIB 32 bit + mặt nạ AND) — tương thích tốt nhất với shell Windows, NSIS và rc.exe."""
    arr = np.array(im.convert("RGBA"))
    h, w = arr.shape[:2]
    bgra = arr[::-1][..., [2, 1, 0, 3]].tobytes()                 # bottom-up, BGRA
    mask = b"\x00" * (((w + 31) // 32) * 4 * h)
    hdr = struct.pack("<IiiHHIIiiII", 40, w, h * 2, 1, 32, 0, len(bgra) + len(mask), 0, 0, 0, 0)
    return hdr + bgra + mask


def save_ico(frames_by_size, path):
    """Ghi ICO thủ công: ≤128px dùng DIB, 256px dùng PNG (đúng chuẩn Windows Vista+)."""
    sizes = sorted(frames_by_size)
    blobs = []
    for n in sizes:
        im = frames_by_size[n]
        if n >= 256:
            buf = io.BytesIO(); im.save(buf, format="PNG", optimize=True); blobs.append(buf.getvalue())
        else:
            blobs.append(_dib(im))
    out = bytearray(struct.pack("<HHH", 0, 1, len(sizes)))
    offset = 6 + 16 * len(sizes)
    for n, blob in zip(sizes, blobs):
        out += struct.pack("<BBBBHHII", n % 256, n % 256, 0, 0, 1, 32, len(blob), offset)
        offset += len(blob)
    for blob in blobs:
        out += blob
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(out)


def nsis_header(icon, path):
    """150×57: nền sáng kiểu Mica, biểu tượng ở bên phải."""
    w, h = 150, 57
    bg = Image.new("RGB", (w, h))
    px = bg.load()
    for y in range(h):
        for x in range(w):
            px[x, y] = lerp((250, 250, 250), (226, 238, 250), x / (w - 1))
    ic = icon.resize((44, 44), Image.LANCZOS)
    bg.paste(ic, (w - 52, (h - 44) // 2), ic)
    bg.save(path, format="BMP")


def nsis_sidebar(icon, path):
    """164×314: gradient xanh đậm với vầng sáng, biểu tượng ở phía trên."""
    w, h = 164, 314
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    t = np.clip(yy / (h - 1) * 0.8 + xx / (w - 1) * 0.2, 0, 1)[..., None]
    a, b = np.array((0x00, 0x78, 0xD4), np.float32), np.array((0x00, 0x2A, 0x66), np.float32)
    bg = Image.fromarray((a + (b - a) * t).astype(np.uint8), "RGB").convert("RGBA")
    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse([-60, -80, 150, 120], fill=(255, 255, 255, 40))
    bg = Image.alpha_composite(bg, glow.filter(ImageFilter.GaussianBlur(24)))
    bg.alpha_composite(icon.resize((96, 96), Image.LANCZOS), ((w - 96) // 2, 36))
    bg.convert("RGB").save(path, format="BMP")


ICO_SIZES = (16, 20, 24, 32, 40, 48, 64, 96, 128, 256)        # đủ mọi mức DPI 100–400% của Windows 10/11
TIER = lambda n: "small" if n <= 24 else "mid" if n <= 48 else "full"


def main():
    variants = {t: draw_icon(BLUE, tier=t) for t in ("full", "mid", "small")}
    slate = {t: draw_icon(SLATE, arrow=(0x4A, 0x58, 0x6A), tier=t) for t in ("full", "mid", "small")}
    pick = lambda v, n: v[TIER(n)].resize((n, n), Image.LANCZOS)
    full = variants["full"]

    # --- Tauri / bundler ---
    save_png(full, os.path.join(ICONS, "icon.png"), 512)
    save_png(full, os.path.join(ICONS, "128x128@2x.png"), 256)
    save_png(full, os.path.join(ICONS, "128x128.png"), 128)
    save_png(full, os.path.join(ICONS, "64x64.png"), 64)
    save_png(variants["mid"], os.path.join(ICONS, "32x32.png"), 32)
    save_ico({n: pick(variants, n) for n in ICO_SIZES}, os.path.join(ICONS, "icon.ico"))
    save_ico({n: pick(variants, n) for n in ICO_SIZES}, os.path.join(ICONS, "installer.ico"))
    save_ico({n: pick(slate, n) for n in ICO_SIZES}, os.path.join(ICONS, "uninstaller.ico"))
    full.resize((1024, 1024), Image.LANCZOS).save(os.path.join(ICONS, "icon.icns"))

    # --- Logo Windows (Square*Logo) mà `tauri icon` thường sinh ra, dùng cho Microsoft Store / MSIX ---
    for n in (30, 44, 71, 89, 107, 142, 150, 284, 310):
        save_png(padded(full, 0.86), os.path.join(ICONS, f"Square{n}x{n}Logo.png"), n)
    save_png(padded(full, 0.9), os.path.join(ICONS, "StoreLogo.png"), 50)

    # --- Gói tài nguyên cho Microsoft Store (xem store-assets/README.md) ---
    st = os.path.join(ROOT, "store-assets")
    save_png(padded(full, 0.9), os.path.join(st, "StoreLogo-300x300.png"), 300)           # logo 1:1 của Partner Center
    save_png(padded(full, 0.9), os.path.join(st, "StoreLogo-150x150.png"), 150)
    for n in (16, 24, 32, 48, 256):                                                      # Square44x44Logo.targetsize-*
        for suffix in ("", "_altform-unplated", "_altform-lightunplated"):
            pick(variants, n).save(os.path.join(st, f"Square44x44Logo.targetsize-{n}{suffix}.png"), optimize=True)
    for name, w, h, fill in (("Square150x150Logo", 150, 150, 0.82), ("Square310x310Logo", 310, 310, 0.82),
                             ("Wide310x150Logo", 310, 150, 0.62), ("SplashScreen", 620, 300, 0.5)):
        side = int(min(w, h) * fill)
        canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        canvas.alpha_composite(full.resize((side, side), Image.LANCZOS), ((w - side) // 2, (h - side) // 2))
        os.makedirs(st, exist_ok=True)
        canvas.save(os.path.join(st, f"{name}.png"), optimize=True)

    nsis_header(full, os.path.join(ICONS, "nsis-header.bmp"))
    nsis_sidebar(full, os.path.join(ICONS, "nsis-sidebar.bmp"))
    nsis_header(slate["full"], os.path.join(ICONS, "nsis-uninstall-header.bmp"))   # trình gỡ cài đặt
    save_png(full, os.path.join(ROOT, "app", "public", "app-icon.png"), 256)   # dùng trong giao diện
    save_png(full, os.path.join(ROOT, "assets", "icon-512.png"), 512)          # dùng trong README
    # favicon cho trình duyệt dev
    print("OK — icons generated in", ICONS)


if __name__ == "__main__":
    main()
