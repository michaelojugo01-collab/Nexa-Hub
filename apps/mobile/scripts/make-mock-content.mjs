#!/usr/bin/env node
/**
 * Writes the small sample files the mock library serves (F5), into assets/mock-content/:
 * - sample.pdf    12 A5 pages of text, written by hand (no PDF library), ~10 KB
 * - page-1.jpg    a picture of page 1 (the "first page" shown while the PDF loads)
 * - sample.m4a    20 s mono AAC tone sequence, ~80 KB          (needs ffmpeg)
 * - sample.mp4    10 s 320×180 H.264 test pattern + tone, ~150 KB (needs ffmpeg)
 * - sample.zip    a tiny ZIP for "file" items (stored, no compression)
 *
 * The files are committed, so nobody needs to run this. Run: node scripts/make-mock-content.mjs
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'mock-content');
mkdirSync(out, { recursive: true });

// ── PDF ──────────────────────────────────────────────────────────────────────
const PAGES = 12;
const W = 420; // A5 in points
const H = 595;
const esc = (s) => s.replace(/[\\()]/g, (c) => `\\${c}`);
const lorem =
  'This sample page stands in for a real product in mock mode. It has enough text to check ' +
  'zoom, the page indicator, jump to page and the buyer watermark drawn on top by the app.';

function wrap(text, width) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    if ((line + ' ' + word).trim().length > width) {
      lines.push(line.trim());
      line = word;
    } else line += ' ' + word;
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

function pageContent(n) {
  const ops = [
    '0.95 0.95 0.95 rg 0 0 420 595 re f',
    '0 0 0 rg BT /F1 28 Tf 40 520 Td',
    `(Page ${n} of ${PAGES}) Tj ET`,
    `BT /F1 12 Tf 40 480 Td 16 TL`,
  ];
  for (const l of [...wrap(lorem, 52), '', ...wrap(`Chapter ${Math.ceil(n / 3)}. ${lorem}`, 52)])
    ops.push(`(${esc(l)}) '`);
  ops.push('ET', `BT /F1 10 Tf 190 30 Td (- ${n} -) Tj ET`);
  return ops.join('\n');
}

const objects = [];
const add = (body) => objects.push(body) && objects.length;
const catalog = add('');
const pagesObj = add('');
const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
const kids = [];
for (let n = 1; n <= PAGES; n++) {
  const content = pageContent(n);
  const stream = add(`<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`);
  kids.push(
    add(
      `<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${W} ${H}] ` +
        `/Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${stream} 0 R >>`,
    ),
  );
}
objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
objects[pagesObj - 1] =
  `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${PAGES} >>`;

let pdf = '%PDF-1.4\n';
const offsets = [];
objects.forEach((body, i) => {
  offsets.push(Buffer.byteLength(pdf));
  pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
});
const xref = Buffer.byteLength(pdf);
pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
for (const o of offsets) pdf += `${String(o).padStart(10, '0')} 00000 n \n`;
pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
writeFileSync(join(out, 'sample.pdf'), pdf);

// ── ZIP (one stored file) ────────────────────────────────────────────────────
function crc32(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
const name = Buffer.from('README.txt');
const data = Buffer.from('Sample file for the Nexa Hub mock library.\n');
const crc = crc32(data);
const local = Buffer.alloc(30);
local.writeUInt32LE(0x04034b50, 0);
local.writeUInt16LE(10, 4);
local.writeUInt32LE(crc, 14);
local.writeUInt32LE(data.length, 18);
local.writeUInt32LE(data.length, 22);
local.writeUInt16LE(name.length, 26);
const central = Buffer.alloc(46);
central.writeUInt32LE(0x02014b50, 0);
central.writeUInt16LE(10, 4);
central.writeUInt16LE(10, 6);
central.writeUInt32LE(crc, 16);
central.writeUInt32LE(data.length, 20);
central.writeUInt32LE(data.length, 24);
central.writeUInt16LE(name.length, 28);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(1, 8);
end.writeUInt16LE(1, 10);
end.writeUInt32LE(46 + name.length, 12);
end.writeUInt32LE(30 + name.length + data.length, 16);
writeFileSync(join(out, 'sample.zip'), Buffer.concat([local, name, data, central, name, end]));

// ── Media (ffmpeg) ───────────────────────────────────────────────────────────
const ff = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]);
ff([
  '-f',
  'lavfi',
  '-i',
  'sine=frequency=440:duration=20',
  '-f',
  'lavfi',
  '-i',
  'sine=frequency=660:duration=20',
  '-filter_complex',
  '[0][1]amix=inputs=2,volume=0.5',
  '-ac',
  '1',
  '-c:a',
  'aac',
  '-b:a',
  '32k',
  join(out, 'sample.m4a'),
]);
ff([
  '-f',
  'lavfi',
  '-i',
  'testsrc2=size=320x180:rate=24:duration=10',
  '-f',
  'lavfi',
  '-i',
  'sine=frequency=330:duration=10',
  '-c:v',
  'libx264',
  '-profile:v',
  'baseline',
  '-pix_fmt',
  'yuv420p',
  '-b:v',
  '100k',
  '-c:a',
  'aac',
  '-b:a',
  '24k',
  '-ac',
  '1',
  '-movflags',
  '+faststart',
  '-shortest',
  join(out, 'sample.mp4'),
]);
// "First page" picture: a plain page-like image with the page number.
ff([
  '-f',
  'lavfi',
  '-i',
  'color=c=0xf2f2f2:size=420x595:duration=1',
  '-vf',
  'drawbox=x=40:y=60:w=260:h=30:color=black@0.85:t=fill,drawbox=x=40:y=120:w=340:h=8:color=gray:t=fill,drawbox=x=40:y=140:w=320:h=8:color=gray:t=fill,drawbox=x=40:y=160:w=330:h=8:color=gray:t=fill',
  '-frames:v',
  '1',
  '-q:v',
  '6',
  join(out, 'page-1.jpg'),
]);
console.log('Wrote', out);
