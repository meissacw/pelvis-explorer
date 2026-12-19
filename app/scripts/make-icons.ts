/** Writes app/static/icons/{icon.svg, icon-192.png, icon-512.png, icon-512-maskable.png}. Pure Node (zlib), no deps. */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = resolve(dirname(fileURLToPath(import.meta.url)), '../static/icons');
mkdirSync(out, { recursive: true });

const BG = [0x1c, 0x1d, 0x22];
const BONE = [0xe9, 0xe3, 0xd3];
const PINK = [0xcc, 0x79, 0xa7];

function crc32(buf: Buffer) {
  let c = ~0;
  for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return ~c >>> 0;
}
function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

/** Shape in unit coords (-1..1): pelvic "bowl" ring + central uterus ellipse. Returns colour or null. */
function shade(x: number, y: number, scale: number): number[] | null {
  x /= scale; y /= scale;
  const pear = Math.hypot(x / 0.24, (y + 0.05) / 0.3);
  if (pear < 1) return PINK;
  const r = Math.hypot(x, (y - 0.05) * 1.15);
  if (r > 0.5 && r < 0.72 && y > -0.35) return BONE; // bowl
  if (Math.hypot(x, y + 0.62) < 0.1) return BONE; // pubic symphysis
  return null;
}

function png(size: number, scale: number, rounded: boolean) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const SS = 3;
  for (let py = 0; py < size; py++) {
    raw[py * (size * 4 + 1)] = 0;
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const x = ((px + (sx + 0.5) / SS) / size) * 2 - 1;
        const y = -(((py + (sy + 0.5) / SS) / size) * 2 - 1);
        const inside = !rounded || Math.max(Math.abs(x), Math.abs(y)) < 0.8 || Math.hypot(Math.abs(x) - 0.8, Math.abs(y) - 0.8) < 0.2;
        if (!inside) continue;
        const c = shade(x, y, scale) ?? BG;
        r += c[0]; g += c[1]; b += c[2]; a += 255;
      }
      const n = SS * SS;
      const o = py * (size * 4 + 1) + 1 + px * 4;
      raw[o] = a ? r / (a / 255) : 0; raw[o + 1] = a ? g / (a / 255) : 0; raw[o + 2] = a ? b / (a / 255) : 0; raw[o + 3] = a / n;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

writeFileSync(resolve(out, 'icon-192.png'), png(192, 1, true));
writeFileSync(resolve(out, 'icon-512.png'), png(512, 1, true));
writeFileSync(resolve(out, 'icon-512-maskable.png'), png(512, 0.75, false));
writeFileSync(resolve(out, 'icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 2 2"><rect x="-1" y="-1" width="2" height="2" rx="0.36" fill="#1C1D22"/><path d="M-0.72 -0.05 A0.72 0.63 0 0 0 0.72 -0.05 L0.5 -0.05 A0.5 0.43 0 0 1 -0.5 -0.05 Z" fill="#E9E3D3" transform="scale(1,-1) translate(0,0.1)"/><circle cx="0" cy="0.62" r="0.1" fill="#E9E3D3"/><ellipse cx="0" cy="0.05" rx="0.24" ry="0.3" fill="#CC79A7"/></svg>`);
console.log('icons written to', out);
