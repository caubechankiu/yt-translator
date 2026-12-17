// Sinh icon PNG cho PWA (không cần thư viện ngoài): nền đỏ bo góc, nút play trắng, hai vạch phụ đề.
// Dùng: node scripts/gen-icons.mjs
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

function png(size, { maskable }) {
  const px = Buffer.alloc(size * size * 4);
  const s = size / 512;
  const radius = maskable ? 0 : 96 * s;
  const inRoundRect = (x, y) => {
    const r = radius;
    const cx = x < r ? r : x > size - r ? size - r : x;
    const cy = y < r ? r : y > size - r ? size - r : y;
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  };
  // Vùng an toàn của icon maskable: nội dung thu nhỏ 80%.
  const k = maskable ? 0.8 : 1;
  const off = (size * (1 - k)) / 2;
  const tri = [[200, 120], [200, 290], [340, 205]].map(([x, y]) => [off + x * s * k, off + y * s * k]);
  const bars = [[120, 340, 392, 372], [170, 396, 342, 428]].map((b) => b.map((v) => off + v * s * k));
  const inTri = (x, y) => {
    const [[x1, y1], [x2, y2], [x3, y3]] = tri;
    const d = (ax, ay, bx, by, cx, cy) => (ax - cx) * (by - cy) - (bx - cx) * (ay - cy);
    const d1 = d(x, y, x1, y1, x2, y2), d2 = d(x, y, x2, y2, x3, y3), d3 = d(x, y, x3, y3, x1, y1);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      if (!inRoundRect(x + 0.5, y + 0.5)) continue;
      const white = inTri(x + 0.5, y + 0.5) || bars.some(([a, b, c, d]) => x >= a && x < c && y >= b && y < d);
      px.set(white ? [255, 255, 255, 255] : [204, 0, 0, 255], i);
    }
  }
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = new URL('../public/', import.meta.url);
writeFileSync(new URL('icon-192.png', out), png(192, { maskable: false }));
writeFileSync(new URL('icon-512.png', out), png(512, { maskable: false }));
writeFileSync(new URL('icon-maskable-512.png', out), png(512, { maskable: true }));
writeFileSync(new URL('apple-touch-icon.png', out), png(180, { maskable: true }));
console.log('đã sinh icon trong public/');
