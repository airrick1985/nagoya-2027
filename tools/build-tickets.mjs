#!/usr/bin/env node
// Packs 票券預約/ (ticket files + tickets.json) into one encrypted file, tickets.enc, that the page can open.
// Each sub-folder is one category in "我的票券"; tickets.json lists the tickets and what to show for each.
// PDFs and QR codes are prepared first by tools/prepare-tickets.py (see there).
// The source folder holds names and working QR codes and is git-ignored; only tickets.enc is published.
//
//   TICKET_PASS='密碼' node tools/build-tickets.mjs      (asks for the password when TICKET_PASS is not set)
//
// Needs cwebp (brew install webp). Re-running keeps the salt of the existing tickets.enc, so phones that
// already unlocked with the same password stay unlocked; pass --new-salt after changing the password.
//
// File layout: "NGT1" | PBKDF2 iterations (u32) | salt (16) | iv (12) | AES-256-GCM ciphertext + tag
// Plain text:  manifest length (u32) | manifest JSON | image bytes, addressed by manifest.files[{off,len,type}]
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pbkdf2Sync, randomBytes, createCipheriv } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, '票券預約');
const out = path.join(root, 'tickets.enc');
const ITER = 3000000;

let pass = process.env.TICKET_PASS;
if (!pass) {
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  pass = await rl.question('票券密碼：');
  rl.close();
}
pass = (pass || '').trim();
if (!pass) { console.error('沒有密碼，未產生檔案。'); process.exit(1); }

const man = JSON.parse(readFileSync(path.join(src, 'tickets.json'), 'utf8'));
const tmp = mkdtempSync(path.join(tmpdir(), 'tickets-'));
const blobs = [], files = [], done = new Map();
let off = 0;
function add(args) {
  const k = args.join('\u0000');
  if (done.has(k)) return done.get(k);
  const f = path.join(tmp, blobs.length + '.webp');
  execFileSync('cwebp', ['-quiet', ...args, '-o', f]);
  const b = readFileSync(f);
  blobs.push(b); files.push({ off, len: b.length, type: 'image/webp' }); off += b.length;
  done.set(k, files.length - 1);
  return files.length - 1;
}
// pages rendered from PDFs by tools/prepare-tickets.py; identical pages point at one file
const pagesFile = path.join(src, '.rendered', 'pages.json');
const pages = existsSync(pagesFile) ? JSON.parse(readFileSync(pagesFile, 'utf8')) : {};
function find(rel) {
  const m = /^\.rendered\/([^/]+)$/.exec(rel);
  const f = path.join(src, m && pages[m[1]] ? '.rendered/' + pages[m[1]] : rel);
  if (!existsSync(f)) throw new Error('找不到檔案：' + rel + (rel.startsWith('.rendered/') ? '（先執行 tools/prepare-tickets.py）' : ''));
  return f;
}
try {
  for (const it of man.items) {
    if (it.docs) it.docs = it.docs.map(d => ({ label: d.label, imgs: d.files.map(f => add(['-q', /\.png$/i.test(f) ? '82' : '88', '-sharp_yuv', find(f)])) }));
    if (it.qr) {
      // a redrawn code (checked module by module against the ticket) scans best; otherwise cut the code out of the image, losslessly
      const clean = path.join(src, '.rendered', 'qr', it.id + '.png');
      it.qrClean = existsSync(clean);
      it.qrImg = it.qrClean ? add(['-lossless', clean]) : add(['-lossless', '-crop', ...it.qr.rect.map(String), find(it.qr.file)]);
      delete it.qr;
    }
  }
} finally { rmSync(tmp, { recursive: true, force: true }); }
man.files = files;

const mj = Buffer.from(JSON.stringify(man), 'utf8');
const len = Buffer.alloc(4); len.writeUInt32BE(mj.length);
const plain = Buffer.concat([len, mj, ...blobs]);

let salt = randomBytes(16), iter = ITER;
if (existsSync(out) && !process.argv.includes('--new-salt')) {
  const old = readFileSync(out);
  if (old.subarray(0, 4).toString('latin1') === 'NGT1') { iter = old.readUInt32BE(4); salt = Buffer.from(old.subarray(8, 24)); }
}
const key = pbkdf2Sync(pass, salt, iter, 32, 'sha256');
const iv = randomBytes(12);
const c = createCipheriv('aes-256-gcm', key, iv);
const ct = Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]);
const head = Buffer.alloc(8); head.write('NGT1', 'latin1'); head.writeUInt32BE(iter, 4);
writeFileSync(out, Buffer.concat([head, salt, iv, ct]));
console.log(`tickets.enc：${man.items.length} 筆、${files.length} 張圖、${(ct.length / 1024).toFixed(0)} KB`);
