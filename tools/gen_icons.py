#!/usr/bin/env python3
"""Asılılıqsız PNG ikon generatoru (GitHub Actions-da işləyir)."""
import struct, zlib, os

TEAL = (13, 92, 99); YELLOW = (242, 181, 68); INK = (16, 32, 31)

def png(path, size, bg, scale):
    c = size / 2; r = size * scale / 2; rad = r * 0.45
    w = r * 1.1; h = r * 0.9
    rows = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            px = bg
            dx = max(abs(x - c) - (r - rad), 0); dy = max(abs(y - c) - (r - rad), 0)
            if abs(x - c) <= r and abs(y - c) <= r and dx * dx + dy * dy <= rad * rad:
                px = YELLOW + (255,)
                # ev: dam üçbucağı + gövdə, qapı
                top = c - h * 0.6; base = c - h * 0.05
                if top <= y <= base and abs(x - c) <= (y - top) / (base - top) * (w / 2):
                    px = INK + (255,)
                if base <= y <= c + h * 0.55 and abs(x - c) <= w * 0.36:
                    px = INK + (255,)
                if c + h * 0.15 <= y <= c + h * 0.55 and abs(x - c) <= w * 0.1:
                    px = YELLOW + (255,)
            row.extend(px)
        rows.append(bytes(row))
    raw = zlib.compress(b"".join(rows), 9)
    def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    data = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)) + chunk(b"IDAT", raw) + chunk(b"IEND", b"")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "wb").write(data)

png("assets/icon.png", 1024, TEAL + (255,), 0.62)
png("assets/adaptive-icon.png", 1024, (0, 0, 0, 0), 0.5)
png("assets/splash.png", 1242, TEAL + (255,), 0.3)
print("ikonlar hazırdır")
