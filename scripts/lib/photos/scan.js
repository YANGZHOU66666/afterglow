// @ts-check
/**
 * 扫描 originals/（ARCHITECTURE.md 5.1）：找出所有照片，算出照片 id、原图指纹，读白名单里的拍摄参数。
 * 不处理图片，不看配置。
 *
 * - 照片可以放在任何一层文件夹里，文件夹没有含义（系列由配置决定）；
 * - 以 _ 或 . 开头的文件夹不读（_模板/、.git/）；以 . 开头的文件不读（.DS_Store）。
 *   以 _ 开头的文件照常读：佳能、索尼在 Adobe RGB 模式下拍的照片就叫 _MG_1234.JPG、_DSC1234.JPG；
 * - 照片 id 由文件名决定，所以全部照片的文件名（去掉扩展名、不分大小写）不能重复；
 * - RAW、视频、其他图片格式跳过并提示；配置文件、文字文件等其他文件不管。
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { photoIdFromFilename } from '../../../src/core/ids.js';
import { HEIC_EXTENSIONS } from './heic.js';
import { extractExif } from './exif.js';
import { sha256 } from './cache.js';

/** @typedef {import('../problems.js').Problem} Problem */
/** @typedef {import('./cache.js').SourceCache} SourceCache */
/** @typedef {import('./cache.js').Exif} Exif */

/**
 * @typedef {object} PhotoFile originals/ 里的一张照片（还没处理）
 * @property {string} id 照片 id
 * @property {string} source 相对 originals/ 的路径，用 / 分隔
 * @property {string} hash 原图内容的 sha256
 * @property {number} size
 * @property {number} mtimeMs
 * @property {Exif} [exif] 照片里记的拍摄参数（白名单）
 */

/** 照片格式。HEIC/HEIF 在 Mac 上自动转换 */
export const PHOTO_EXTENSIONS = ['.jpg', '.jpeg', '.jfif', '.jpe', '.png', '.tif', '.tiff', '.webp', '.avif', ...HEIC_EXTENSIONS];
const RAW = /\.(dng|cr2|cr3|nef|nrw|arw|srf|sr2|raf|orf|rw2|pef|srw|x3f|3fr|iiq|erf|kdc|mrw|raw)$/i;
const OTHER_IMAGE = /\.(gif|bmp|dib|svg|psd|psb|jxl|jp2|j2k|jpx|ico|icns|heics|heifs|avifs|apng|exr|hdr|pcx|tga|xcf|eps|ai)$/i;
const VIDEO = /\.(mov|mp4|m4v|avi|mkv|webm|3gp|mts|m2ts)$/i;

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
/** 不读的：. 开头的文件和文件夹，_ 开头的文件夹 @param {import('node:fs').Dirent} e */
const isSkipped = (e) => e.name.startsWith('.') || (e.isDirectory() && e.name.startsWith('_'));
const baseName = (/** @type {string} */ file) => path.posix.basename(file).replace(/\.[^.]+$/, '');

/**
 * 两张照片的 id 一样时，说明为什么、怎么改。
 * @param {string} a 先出现的（相对 originals/ 的路径）
 * @param {string} b
 * @param {string} id 两个都会变成的 id
 */
export function describeIdClash(a, b, id) {
  const sameName = baseName(a).normalize('NFC').toLowerCase() === baseName(b).normalize('NFC').toLowerCase();
  if (sameName && path.posix.dirname(a) === path.posix.dirname(b)) {
    return `「${a}」和「${b}」是同一张照片的两种格式，留一个就好（另一个移出 originals/）`;
  }
  if (sameName) {
    return `「${a}」和「${b}」文件名一样。照片的网址只看文件名、不看文件夹，所以所有照片的文件名都要不一样。请改一下其中一个的文件名`;
  }
  const dropped = /[^\p{ASCII}]/u.test(a + b) ? '，中文和其他符号会被去掉' : '，其他符号都会变成连字符';
  return (
    `「${a}」和「${b}」在网址里都会变成「${id}」：网址只保留文件名里的英文字母和数字（不分大小写）${dropped}。` +
    `请改一下文件名，让两个名字里的英文或数字不一样，比如在前面加上编号：「01-${path.posix.basename(a)}」「02-${path.posix.basename(b)}」`
  );
}

/**
 * @param {string} dir 原图目录
 * @param {{ cache: SourceCache }} options
 * @returns {Promise<{ files: PhotoFile[], problems: Problem[] }>}
 */
export async function scanOriginals(dir, { cache }) {
  /** @type {Problem[]} */
  const problems = [];
  /** @type {string[]} */
  const photos = [];
  const warn = (/** @type {string} */ code, /** @type {string} */ message) => problems.push({ level: 'warning', code, message });

  /** @param {string} rel 相对 originals/ 的文件夹，"" 是根 */
  async function walk(rel) {
    const entries = await readdir(path.join(dir, rel), { withFileTypes: true });
    for (const e of entries.sort((a, b) => collator.compare(a.name, b.name))) {
      if (isSkipped(e)) continue;
      const relPath = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        await walk(relPath);
        continue;
      }
      if (!e.isFile()) continue;
      const ext = path.extname(e.name).toLowerCase();
      const format = ext.slice(1).toUpperCase();
      if (PHOTO_EXTENSIONS.includes(ext)) photos.push(relPath);
      else if (RAW.test(e.name)) warn('scan.raw', `${relPath}：RAW 格式不能直接处理，已跳过。请先导出成 JPEG 再放进来`);
      else if (OTHER_IMAGE.test(e.name)) warn('scan.format', `${relPath}：不支持 ${format} 格式，已跳过。请先导出成 JPEG 再放进来`);
      else if (VIDEO.test(e.name)) warn('scan.video', `${relPath}：这是视频，网站只放照片，已跳过`);
    }
  }
  try {
    await walk('');
  } catch (error) {
    const code = /** @type {NodeJS.ErrnoException} */ (error).code;
    problems.push({ level: 'error', code: 'scan.unreadable', message: `读不了原图目录 ${dir}（${code ?? String(error)}）` });
    return { files: [], problems };
  }

  /** @type {Map<string, string>} id → 先出现的那张 */
  const owner = new Map();
  /** @type {PhotoFile[]} */
  const files = [];
  for (const source of photos) {
    const id = photoIdFromFilename(path.posix.basename(source));
    const first = owner.get(id);
    if (first) {
      problems.push({ level: 'error', code: 'scan.id-clash', message: describeIdClash(first, source, id) });
      continue;
    }
    owner.set(id, source);
    const full = path.join(dir, source);
    try {
      const st = await stat(full);
      const entry = await cache.lookup(source, st, async () => {
        const buffer = await readFile(full);
        // 拍摄参数必须在去掉元数据之前读，只读白名单（不含 GPS 和序列号）
        const exif = buffer.length ? await extractExif(buffer) : undefined;
        return { hash: sha256(buffer), ...(exif ? { exif } : {}) };
      });
      files.push({ id, source, hash: entry.hash, size: st.size, mtimeMs: st.mtimeMs, ...(entry.exif ? { exif: entry.exif } : {}) });
    } catch (error) {
      const code = /** @type {NodeJS.ErrnoException} */ (error).code;
      problems.push({ level: 'error', code: 'scan.unreadable', message: `${source}：读不出来（${code ?? String(error)}），请检查这个文件` });
    }
  }
  return { files, problems };
}
