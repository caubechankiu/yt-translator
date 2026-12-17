// Sinh icon cho web (PWA, favicon) và extension từ một nguồn SVG duy nhất.
// Thiết kế: nền đỏ gradient bo góc, nút play trắng, ngôi sao vàng (gợi cờ Việt Nam)
// và hai dải phụ đề (trắng = gốc, vàng = bản dịch).
// Dùng: node scripts/gen-icons.mjs  (render bằng sharp — dependency có sẵn của next)
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(createRequire(import.meta.url).resolve('next/package.json'));
const sharp = require('sharp');

/**
 * @param {object} o
 * @param {boolean} [o.maskable] full-bleed, nội dung thu vào vùng an toàn 80%
 * @param {boolean} [o.small]    bản đơn giản cho 16–32px: bỏ sao, nét dày hơn
 */
function svg({ maskable = false, small = false } = {}) {
  const k = maskable ? 0.78 : 1;
  const t = (256 * (1 - k)).toFixed(2);
  const rx = maskable ? 0 : 112;
  const content = small
    ? `
    <path d="M196 112 L196 292 Q196 312 214 302 L350 218 Q366 208 350 198 L214 114 Q196 104 196 112Z" fill="#fff"/>
    <rect x="96" y="340" width="320" height="52" rx="26" fill="#fff"/>
    <rect x="156" y="414" width="200" height="52" rx="26" fill="#ffd23f"/>`
    : `
    <circle cx="256" cy="206" r="122" fill="#000" opacity=".14"/>
    <circle cx="256" cy="200" r="122" fill="#fff"/>
    <path d="M226 142 L226 258 Q226 274 240 266 L328 210 Q340 200 328 190 L240 134 Q226 126 226 142Z" fill="url(#bg)"/>
    <path d="M410 70 l11.8 24 26.4 3.8 -19.1 18.6 4.5 26.3 -23.6 -12.4 -23.6 12.4 4.5 -26.3 -19.1 -18.6 26.4 -3.8z" fill="#ffd23f"/>
    <rect x="104" y="356" width="304" height="36" rx="18" fill="#fff" opacity=".95"/>
    <rect x="152" y="412" width="208" height="36" rx="18" fill="#ffd23f"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ff4545"/>
      <stop offset="1" stop-color="#b3001b"/>
    </linearGradient>
    <linearGradient id="gloss" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".18"/>
      <stop offset=".5" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="${rx}" fill="url(#bg)"/>
  <rect width="512" height="512" rx="${rx}" fill="url(#gloss)"/>
  <g transform="translate(${t} ${t}) scale(${k})">${content}
  </g>
</svg>
`;
}

const render = (source, size) => sharp(Buffer.from(source), { density: 72 * Math.max(1, size / 512) * 4 })
  .resize(size, size)
  .png({ compressionLevel: 9 })
  .toBuffer();

const root = new URL('../../', import.meta.url);
const web = new URL('web/public/', root);
const ext = new URL('extension/public/icon/', root);
mkdirSync(ext, { recursive: true });

const full = svg();
const small = svg({ small: true });
const maskable = svg({ maskable: true });

writeFileSync(new URL('icon.svg', web), full);
const jobs = [
  [web, 'icon-192.png', full, 192],
  [web, 'icon-512.png', full, 512],
  [web, 'icon-maskable-512.png', maskable, 512],
  [web, 'apple-touch-icon.png', maskable, 180],
  [web, 'favicon-32.png', small, 32],
  [ext, '16.png', small, 16],
  [ext, '32.png', small, 32],
  [ext, '48.png', full, 48],
  [ext, '96.png', full, 96],
  [ext, '128.png', full, 128],
];
for (const [dir, name, source, size] of jobs) writeFileSync(new URL(name, dir), await render(source, size));
console.log('đã sinh icon cho apps/web/public và apps/extension/public/icon');
