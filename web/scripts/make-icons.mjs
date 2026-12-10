// Generates the PWA icons into web/public using only built-in modules (zlib for PNG).
// Run: node web/scripts/make-icons.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const DEEP = [0x1f, 0x5f, 0x82];
const FROST = [0xea, 0xf3, 0xf8];
const ACCENT = [0x8f, 0xc3, 0xd6];

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const segDist = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};

/** Colour at unit coords (x, y). k scales the clock; maskable icons fill the whole square. */
function sample(x, y, k, maskable) {
  if (!maskable) {
    // Rounded square background, transparent outside.
    const r = 0.2;
    const cx = Math.min(Math.max(x, r), 1 - r), cy = Math.min(Math.max(y, r), 1 - r);
    if (Math.hypot(x - cx, y - cy) > r) return null;
  }
  let col = DEEP;
  const d = Math.hypot(x - 0.5, y - 0.5);
  if (Math.abs(d - 0.28 * k) < 0.035 * k) col = FROST;                       // clock ring
  if (segDist(x, y, 0.5, 0.5, 0.5, 0.5 - 0.17 * k) < 0.03 * k) col = FROST;   // minute hand
  if (segDist(x, y, 0.5, 0.5, 0.5 + 0.12 * k, 0.5) < 0.03 * k) col = ACCENT;  // hour hand
  if (d < 0.04 * k) col = FROST;                                              // hub
  return col;
}

function render(size, k, maskable) {
  const buf = Buffer.alloc(size * size * 4);
  const N = 3;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < N; sy++) for (let sx = 0; sx < N; sx++) {
      const c = sample((x + (sx + 0.5) / N) / size, (y + (sy + 0.5) / N) / size, k, maskable);
      if (c) { r += c[0]; g += c[1]; b += c[2]; a++; }
    }
    const i = (y * size + x) * 4;
    if (a) { buf[i] = r / a; buf[i + 1] = g / a; buf[i + 2] = b / a; buf[i + 3] = (255 * a) / (N * N); }
  }
  return png(size, buf);
}

writeFileSync(join(out, 'icon-192.png'), render(192, 1, false));
writeFileSync(join(out, 'icon-512.png'), render(512, 1, false));
writeFileSync(join(out, 'icon-maskable-512.png'), render(512, 0.8, true));
writeFileSync(join(out, 'apple-touch-icon.png'), render(180, 0.8, true));
console.log('icons written to', out);
