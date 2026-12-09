#!/usr/bin/env node
// @ts-check
/**
 * 构建产物检查：npm run build && npm run verify
 *
 * 1. 网址前缀：dist/ 里所有站内链接和资源都以 /photos/ 开头，并且指向真实存在的文件。
 * 2. 隐私：dist/ 和 src/assets/photos/（会进公开仓库）里的每张图片都没有任何元数据。
 * 3. 统计：输出图片的格式、尺寸和体积。
 *
 * 有问题时退出码为 1，可以放进自动部署流程，挡住有问题的版本。
 */
import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import exifr from 'exifr';
import sharp from 'sharp';
import { BASE_PATH, SITE_URL } from '../site.config.mjs';
import { PHOTO_ASSET_DIR } from '../src/lib/content-model.mjs';
import { findMetadata } from './lib/pipeline.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const BASE = `${BASE_PATH}/`; // "/photos/"
/** 允许出现的跨站链接（见 docs/INTEGRATION.md 第 4 节）。 */
const CROSS_SITE = new Set(['/', '/blog/']);
const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.gif']);

/** @type {string[]} */
const problems = [];

/** @param {string} dir @returns {Promise<string[]>} */
async function walk(dir) {
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries.filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)).sort();
}

/** @param {number} bytes */
const kb = (bytes) => `${(bytes / 1024).toFixed(0)} KB`;
/** @param {number} bytes */
const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;

/** 从 HTML / XML / CSS 里取出所有网址。 @param {string} text @param {string} ext */
function extractUrls(text, ext) {
  /** @type {string[]} */
  const urls = [];
  if (ext === '.html') {
    for (const m of text.matchAll(/\s(?:href|src|poster|action|data-src)\s*=\s*"([^"]*)"/g)) urls.push(m[1]);
    for (const m of text.matchAll(/\ssrcset\s*=\s*"([^"]*)"/g)) {
      for (const part of m[1].split(',')) urls.push(part.trim().split(/\s+/)[0]);
    }
    for (const m of text.matchAll(/<meta[^>]+content\s*=\s*"((?:https?:\/\/|\/)[^"]*)"/g)) urls.push(m[1]);
  }
  if (ext === '.xml') for (const m of text.matchAll(/<loc>([^<]+)<\/loc>/g)) urls.push(m[1]);
  if (ext === '.css' || ext === '.html') {
    for (const m of text.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) urls.push(m[1]);
  }
  return urls.filter(Boolean);
}

/** 站内网址 → dist 里的文件。 @param {string} pathname */
function distFileFor(pathname) {
  const rel = decodeURIComponent(pathname.slice(BASE.length));
  return path.join(DIST, rel.endsWith('/') || rel === '' ? `${rel}index.html` : rel);
}

async function checkUrls() {
  const files = (await walk(DIST)).filter((f) => ['.html', '.xml', '.css'].includes(path.extname(f)));
  const site = new URL(SITE_URL);
  let checked = 0;
  for (const file of files) {
    const where = path.relative(ROOT, file);
    const text = await readFile(file, 'utf8');
    for (const url of extractUrls(text, path.extname(file))) {
      if (/^(data:|mailto:|tel:|javascript:|#)/.test(url)) continue;
      let pathname;
      if (/^https?:\/\//.test(url)) {
        const u = new URL(url);
        if (u.origin !== site.origin) continue; // 外部网站
        pathname = u.pathname;
      } else if (url.startsWith('//')) {
        continue;
      } else if (url.startsWith('/')) {
        pathname = url.split(/[?#]/)[0];
      } else {
        problems.push(`${where}：用了相对路径 ${url}，应该用以 ${BASE} 开头的路径`);
        continue;
      }
      checked += 1;
      if (CROSS_SITE.has(pathname)) continue;
      if (!pathname.startsWith(BASE)) {
        problems.push(`${where}：${url} 没有 ${BASE} 前缀`);
        continue;
      }
      if (!existsSync(distFileFor(pathname))) problems.push(`${where}：${url} 指向的文件不存在`);
    }
  }
  console.log(`1. 网址前缀：检查了 ${files.length} 个文件里的 ${checked} 个站内网址`);
}

/** @param {Buffer} buffer */
function rawMarkers(buffer) {
  /** @type {string[]} */
  const found = [];
  if (buffer.includes(Buffer.from('Exif\0\0'))) found.push('Exif 段');
  if (buffer.includes(Buffer.from('http://ns.adobe.com/xap/1.0/'))) found.push('XMP 段');
  if (buffer.includes(Buffer.from('<x:xmpmeta'))) found.push('XMP 内容');
  return found;
}

/**
 * @param {Buffer} buffer
 * @param {string} label
 */
async function checkImageMetadata(buffer, label) {
  const found = [...(await findMetadata(buffer)), ...rawMarkers(buffer)];
  try {
    const gps = await exifr.gps(buffer);
    if (gps) found.push(`GPS ${gps.latitude},${gps.longitude}`);
  } catch {
    // exifr 不认识的格式（例如 WebP），由上面的 sharp 和字节扫描负责
  }
  if (found.length) problems.push(`${label}：发现元数据 ${[...new Set(found)].join('、')}`);
  return found.length === 0;
}

async function checkImages() {
  /** @type {Map<string, { count: number, bytes: number, widths: number[] }>} */
  const stats = new Map();
  let clean = 0;
  let total = 0;

  const distImages = (await walk(DIST)).filter((f) => IMAGE_EXT.has(path.extname(f).toLowerCase()));
  for (const file of distImages) {
    const buffer = await readFile(file);
    total += 1;
    if (await checkImageMetadata(buffer, path.relative(ROOT, file))) clean += 1;
    const meta = await sharp(buffer).metadata();
    const width = meta.width ?? 0;
    // sharp 把 AVIF 报成 heif，用编码方式区分
    const format = meta.format === 'heif' && meta.compression === 'av1' ? 'avif' : (meta.format ?? 'unknown');
    const s = stats.get(format) ?? { count: 0, bytes: 0, widths: [] };
    s.count += 1;
    s.bytes += buffer.length;
    s.widths.push(width);
    stats.set(format, s);
  }

  // HTML 里内嵌的占位图
  let inline = 0;
  for (const file of (await walk(DIST)).filter((f) => f.endsWith('.html'))) {
    const html = await readFile(file, 'utf8');
    for (const m of html.matchAll(/data:image\/[a-z]+;base64,([A-Za-z0-9+/=]+)/g)) {
      inline += 1;
      total += 1;
      if (await checkImageMetadata(Buffer.from(m[1], 'base64'), `${path.relative(ROOT, file)} 里的内嵌图`)) clean += 1;
    }
  }

  // 母版图会进公开仓库，也必须干净
  const masters = (await walk(path.join(ROOT, PHOTO_ASSET_DIR))).filter((f) =>
    IMAGE_EXT.has(path.extname(f).toLowerCase()),
  );
  let masterBytes = 0;
  for (const file of masters) {
    const buffer = await readFile(file);
    masterBytes += buffer.length;
    total += 1;
    if (await checkImageMetadata(buffer, path.relative(ROOT, file))) clean += 1;
  }

  console.log(
    `2. 元数据：检查了 ${total} 张图（dist ${distImages.length} 张 + 内嵌占位图 ${inline} 张 + 母版图 ${masters.length} 张），${clean} 张没有任何元数据`,
  );

  console.log('3. 输出图片统计（dist）：');
  console.log('   格式   数量   总体积      平均     宽度');
  let allBytes = 0;
  let allCount = 0;
  for (const [format, s] of [...stats].sort()) {
    allBytes += s.bytes;
    allCount += s.count;
    const widths = [...new Set(s.widths)].sort((a, b) => a - b).join('/');
    console.log(
      `   ${format.padEnd(6)} ${String(s.count).padStart(4)}   ${mb(s.bytes).padStart(9)}   ${kb(s.bytes / s.count).padStart(6)}   ${widths}`,
    );
  }
  console.log(`   合计   ${String(allCount).padStart(4)}   ${mb(allBytes).padStart(9)}`);
  let distBytes = 0;
  for (const f of await walk(DIST)) distBytes += (await stat(f)).size;
  console.log(`   整个 dist/：${mb(distBytes)}；母版图 ${masters.length} 张共 ${mb(masterBytes)}（进仓库）`);
}

async function main() {
  if (!existsSync(DIST)) {
    console.error('没有 dist/，先运行 npm run build');
    process.exit(1);
  }
  await checkUrls();
  await checkImages();
  if (problems.length) {
    console.error(`\n✗ 发现 ${problems.length} 个问题：\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    process.exitCode = 1;
  } else {
    console.log('\n✓ 全部通过');
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
