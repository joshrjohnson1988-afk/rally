#!/usr/bin/env python3
"""Draw the Rally app icons. No third-party image libraries."""

import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "icons"
BG = (16, 20, 16, 255)
LIME = (223, 242, 90, 255)


def png(width: int, height: int, rgba: bytes) -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    raw = b"".join(b"\x00" + rgba[y * width * 4 : (y + 1) * width * 4] for y in range(height))
    return b"".join(
        [
            b"\x89PNG\r\n\x1a\n",
            chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)),
            chunk(b"IDAT", zlib.compress(raw, 9)),
            chunk(b"IEND", b""),
        ]
    )


def draw(size: int, pad: float) -> bytes:
    scale = 4
    big = size * scale
    pixels = bytearray(big * big * 4)
    cx = cy = big / 2
    radius = big * (0.5 - pad)
    stroke = big * 0.075

    def set_px(x: int, y: int, color: tuple[int, int, int, int]) -> None:
        if x < 0 or y < 0 or x >= big or y >= big:
            return
        i = (y * big + x) * 4
        pixels[i : i + 4] = bytes(color)

    for y in range(big):
        for x in range(big):
            set_px(x, y, BG)
            dist = ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2) ** 0.5
            ring = abs(dist - radius) <= stroke / 2
            # Check mark in the ring's coordinate space.
            px = (x + 0.5 - cx) / radius
            py = (y + 0.5 - cy) / radius
            on_check = False
            if -0.42 <= px <= -0.02:
                line = -0.05 + (px + 0.42) * 0.9
                on_check = abs(py - line) <= 0.11
            elif -0.02 <= px <= 0.48:
                line = 0.31 - (px + 0.02) * 1.15
                on_check = abs(py - line) <= 0.11
            if ring or on_check:
                set_px(x, y, LIME)

    out = bytearray(size * size * 4)
    for y in range(size):
        for x in range(size):
            acc = [0, 0, 0, 0]
            for sy in range(scale):
                for sx in range(scale):
                    i = ((y * scale + sy) * big + (x * scale + sx)) * 4
                    for c in range(4):
                        acc[c] += pixels[i + c]
            samples = scale * scale
            o = (y * size + x) * 4
            out[o : o + 4] = bytes(channel // samples for channel in acc)
    return png(size, size, bytes(out))


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "icon-192.png").write_bytes(draw(192, 0.18))
    (OUT / "icon-512.png").write_bytes(draw(512, 0.18))
    (OUT / "apple-touch-icon.png").write_bytes(draw(180, 0.16))
    (OUT / "icon-maskable-512.png").write_bytes(draw(512, 0.28))
    print("wrote icons")


if __name__ == "__main__":
    main()
