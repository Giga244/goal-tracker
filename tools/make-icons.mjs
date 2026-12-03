// Draws the app icon (a progress ring with a tick) and saves it as PNG files:  node tools/make-icons.mjs
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const BG_TOP = [22, 27, 40];
const BG_BOTTOM = [9, 11, 16];
const TRACK = [38, 45, 63];
const GREEN = [94, 230, 168];
const TEAL = [56, 201, 214];
const WHITE = [243, 245, 249];

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

// Colour of one point; x and y run from 0 to 1.
function colourAt(x, y) {
  let c = mix(BG_TOP, BG_BOTTOM, y);
  const dx = x - 0.5, dy = y - 0.5;
  const r = Math.hypot(dx, dy);
  const R = 0.3, W = 0.075;
  if (Math.abs(r - R) < W / 2) {
    let angle = Math.atan2(dx, -dy);            // 0 at the top, clockwise
    if (angle < 0) angle += Math.PI * 2;
    const part = angle / (Math.PI * 2);
    c = part < 0.8 ? mix(GREEN, TEAL, part / 0.8) : TRACK;
  }
  // round ends of the coloured arc
  const endAngle = 0.8 * Math.PI * 2;
  const caps = [[0.5, 0.5 - R, GREEN], [0.5 + Math.sin(endAngle) * R, 0.5 - Math.cos(endAngle) * R, TEAL]];
  for (const [cx, cy, col] of caps) if (Math.hypot(x - cx, y - cy) < W / 2) c = col;
  // the tick
  const tick = Math.min(
    distToSegment(x, y, 0.395, 0.51, 0.47, 0.585),
    distToSegment(x, y, 0.47, 0.585, 0.615, 0.425),
  );
  if (tick < 0.036) c = WHITE;
  return c;
}

function png(size) {
  const S = 4; // samples per pixel side, for smooth edges
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let py = 0; py < size; py += 1) {
    const row = py * (size * 4 + 1);
    raw[row] = 0;
    for (let px = 0; px < size; px += 1) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < S; sy += 1) {
        for (let sx = 0; sx < S; sx += 1) {
          const c = colourAt((px + (sx + 0.5) / S) / size, (py + (sy + 0.5) / S) / size);
          r += c[0]; g += c[1]; b += c[2];
        }
      }
      const o = row + 1 + px * 4;
      raw[o] = Math.round(r / (S * S));
      raw[o + 1] = Math.round(g / (S * S));
      raw[o + 2] = Math.round(b / (S * S));
      raw[o + 3] = 255;
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4);
  head[8] = 8; head[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = new URL('../icons/', import.meta.url);
for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
  writeFileSync(new URL(name, out), png(size));
  console.log('made', name);
}
