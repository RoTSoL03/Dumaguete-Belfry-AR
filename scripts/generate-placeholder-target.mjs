/**
 * Generates public/targets/source-images/belfry-target.png — a placeholder
 * reference image with the properties good MindAR targets need: strong
 * high-contrast detail spread across the whole frame, minimal repetition,
 * and no large blank areas.
 *
 * Replace it with a real photograph of the Dumaguete Belfry (or a printed
 * poster/plaque design) and re-run `npm run compile-target` — see README.
 *
 * Usage: node scripts/generate-placeholder-target.mjs
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const SIZE = 640;
const outPath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'public',
  'targets',
  'source-images',
  'belfry-target.png',
);

// Deterministic PRNG so the compiled .mind always matches the shipped image.
let seed = 0x5b31f00d;
function rand() {
  seed ^= seed << 13; seed >>>= 0;
  seed ^= seed >> 17;
  seed ^= seed << 5; seed >>>= 0;
  return seed / 0xffffffff;
}

// RGB canvas, warm sandstone base.
const px = new Uint8Array(SIZE * SIZE * 3);
for (let i = 0; i < SIZE * SIZE; i++) {
  px[i * 3] = 214; px[i * 3 + 1] = 196; px[i * 3 + 2] = 164;
}

function put(x, y, r, g, b) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
  const i = (y * SIZE + x) * 3;
  px[i] = r; px[i + 1] = g; px[i + 2] = b;
}

function rect(x0, y0, w, h, r, g, b) {
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++) put(x, y, r, g, b);
}

function disc(cx, cy, radius, r, g, b) {
  for (let y = cy - radius; y <= cy + radius; y++)
    for (let x = cx - radius; x <= cx + radius; x++)
      if ((x - cx) ** 2 + (y - cy) ** 2 <= radius * radius) put(x, y, r, g, b);
}

// Irregular grid of cells; each cell gets a random distinct glyph so features
// are distributed everywhere with minimal repetition.
const CELLS = 8;
const cell = SIZE / CELLS;
const palette = [
  [62, 42, 26], [122, 82, 40], [176, 141, 63], [40, 30, 20],
  [90, 60, 90], [35, 70, 90], [140, 50, 40], [70, 90, 45],
];

for (let cy = 0; cy < CELLS; cy++) {
  for (let cx = 0; cx < CELLS; cx++) {
    const ox = Math.floor(cx * cell + rand() * cell * 0.3);
    const oy = Math.floor(cy * cell + rand() * cell * 0.3);
    const s = Math.floor(cell * (0.35 + rand() * 0.4));
    const [r, g, b] = palette[Math.floor(rand() * palette.length)];
    const kind = Math.floor(rand() * 4);
    if (kind === 0) {
      rect(ox, oy, s, s, r, g, b);
      rect(ox + 4, oy + 4, Math.max(2, s - 8), Math.max(2, s - 8), 240, 232, 210);
    } else if (kind === 1) {
      disc(ox + s / 2, oy + s / 2, Math.floor(s / 2), r, g, b);
      disc(ox + s / 2, oy + s / 2, Math.max(2, Math.floor(s / 4)), 245, 238, 220);
    } else if (kind === 2) {
      // diagonal stripes
      for (let d = 0; d < s; d += 5) {
        for (let t = 0; t < 3; t++) {
          for (let k = 0; k < s; k++) put(ox + k, oy + ((d + t + k) % s), r, g, b);
        }
      }
    } else {
      // cross / corner marks
      rect(ox, oy + Math.floor(s / 2) - 2, s, 5, r, g, b);
      rect(ox + Math.floor(s / 2) - 2, oy, 5, s, r, g, b);
    }
  }
}

// Bold border frame (helps detection and printing alignment).
rect(0, 0, SIZE, 12, 62, 42, 26);
rect(0, SIZE - 12, SIZE, 12, 62, 42, 26);
rect(0, 0, 12, SIZE, 62, 42, 26);
rect(SIZE - 12, 0, 12, SIZE, 62, 42, 26);

// --------------------------- PNG encoding ----------------------------------
function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4);
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8;  // bit depth
ihdr[9] = 2;  // colour type: truecolour RGB
ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;

const raw = Buffer.alloc(SIZE * (SIZE * 3 + 1));
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 3 + 1)] = 0; // filter: none
  Buffer.from(px.buffer, y * SIZE * 3, SIZE * 3).copy(raw, y * (SIZE * 3 + 1) + 1);
}

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, png);
console.log(`Wrote ${outPath} (${png.length} bytes)`);
