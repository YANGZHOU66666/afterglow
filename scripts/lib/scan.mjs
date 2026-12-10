// @ts-check
/**
 * 扫描 originals/ 文件夹，得到「有哪些系列、每个系列有哪些照片、写了哪些文字」。
 *
 *   originals/
 *   ├── _site.md              可选：站名、首页介绍
 *   ├── bay-area-dusk/        一个文件夹 = 一个系列，文件夹名就是网址
 *   │   ├── _series.md        可选：系列标题、排序、封面、介绍
 *   │   ├── 01-xxx.jpg        照片，默认按文件名排序（iPhone 的 HEIC 在 Mac 上自动转换）
 *   │   └── 01-xxx.md         可选：这张照片的标题、说明、是否精选……
 *   └── _模板/                以 _ 或 . 开头的文件和文件夹都不处理
 *
 * 这一步只读文件，不改任何东西。
 */
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { SITE_NAME } from '../../site.config.mjs';
import { SLUG_RE } from '../../src/lib/content-model.mjs';
import { HEIC_EXTENSIONS } from './heic.mjs';
import { parseTextFile, summarize } from './text-file.mjs';

/** 照片格式。HEIC/HEIF 在 Mac 上自动转换；别的电脑上转换不了时，由 sync-core 跳过并提示（见 heic.mjs）。 */
export const PHOTO_EXTENSIONS = [
  '.jpg',
  '.jpeg',
  '.jfif', // 网上下载的图片常见这个扩展名，其实就是 JPEG
  '.jpe',
  '.png',
  '.tif',
  '.tiff',
  '.webp',
  '.avif',
  ...HEIC_EXTENSIONS,
];
/** RAW 格式：认得但处理不了，会提醒用户先导出成 JPEG。 */
const RAW = /\.(dng|cr2|cr3|nef|nrw|arw|srf|sr2|raf|orf|rw2|pef|srw|x3f|3fr|iiq|erf|kdc|mrw|raw)$/i;
/** 其他图片格式：不支持，提醒用户导出成 JPEG（不再悄悄跳过）。 */
const OTHER_IMAGE = /\.(gif|bmp|dib|svg|psd|psb|jxl|jp2|j2k|jpx|ico|icns|heics|heifs|avifs|apng|exr|hdr|pcx|tga|xcf|eps|ai)$/i;
/** 视频：网站只放照片。 */
const VIDEO = /\.(mov|mp4|m4v|avi|mkv|webm|3gp|mts|m2ts)$/i;

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/**
 * 文件名 → 网址里用的名字："DSC_1234.JPG" → "dsc-1234"。
 * 文件名里没有英文和数字（例如「金门大桥.jpg」）时，用文件名算一个固定的短码。
 * @param {string} filename
 */
export function photoIdFromFilename(filename) {
  const base = filename.replace(/\.[^.]+$/, '');
  const slug = base
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (slug) return slug;
  return `p-${createHash('sha1').update(base.normalize('NFC')).digest('hex').slice(0, 8)}`;
}

/** 文件夹名 → 默认标题："bay-area-dusk" → "Bay Area Dusk"。 @param {string} name */
export function titleFromFolder(name) {
  return name
    .split('-')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

/** 不合规的文件夹名 → 建议的写法。 @param {string} name */
function suggestSlug(name) {
  return name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** @param {string} name */
const isHidden = (name) => name.startsWith('_') || name.startsWith('.');

/** 去掉扩展名。 @param {string} filename */
const baseName = (filename) => filename.replace(/\.[^.]+$/, '');

/**
 * 两张照片的网址名一样时，说明为什么、怎么改。
 * @param {string} a 先出现的文件名
 * @param {string} b
 * @param {string} id 两个都会变成的网址名
 */
export function describeIdClash(a, b, id) {
  if (baseName(a).normalize('NFC').toLowerCase() === baseName(b).normalize('NFC').toLowerCase()) {
    return `「${a}」和「${b}」是同一张照片的两种格式，留一个就好（另一个移出这个文件夹）`;
  }
  const dropped = /[^\p{ASCII}]/u.test(a + b) ? '，中文和其他符号会被去掉' : '，其他符号都会变成连字符';
  return (
    `「${a}」和「${b}」在网址里都会变成「${id}」：网址只保留文件名里的英文字母和数字（不分大小写）${dropped}。` +
    `请改一下文件名，让两个名字里的英文或数字不一样，比如在前面加上编号：「01-${a}」「02-${b}」`
  );
}

/**
 * @typedef {object} ScannedPhoto
 * @property {string} id          网址里的名字
 * @property {string} filename
 * @property {string} source      相对 originals/ 的路径
 * @property {string} [title]
 * @property {string} [alt]
 * @property {boolean} featured
 * @property {import('../../src/lib/content-model.mjs').Exif} [exif]  手写的拍摄参数
 * @property {string} body
 * @property {string} summary
 */

/**
 * @typedef {object} ScannedSeries
 * @property {string} id
 * @property {string} title
 * @property {string} cover
 * @property {string} body
 * @property {string} summary
 * @property {ScannedPhoto[]} photos
 */

/**
 * @typedef {object} ScanResult
 * @property {{ title: string, body: string, summary: string }} site
 * @property {ScannedSeries[]} series
 * @property {string[]} errors    有错误时不应该写入任何东西
 * @property {string[]} warnings  不影响生成，但要告诉用户
 */

/**
 * 读一个文字文件，错误信息前面加上文件名（parseTextFile 的错误自带「第 N 行：」）。
 * @param {string} file
 * @param {string} label
 * @param {import('./text-file.mjs').TextKind} kind
 * @param {string[]} errors
 */
async function readText(file, label, kind, errors) {
  let source;
  try {
    source = await readFile(file, 'utf8');
  } catch (error) {
    errors.push(`${label}：读不出来（${/** @type {NodeJS.ErrnoException} */ (error).code ?? '未知原因'}），请检查这个文件`);
    return { fields: {}, body: '', errors: [] };
  }
  const parsed = parseTextFile(source, kind);
  for (const e of parsed.errors) errors.push(`${label} ${e}`);
  return parsed;
}

/**
 * @param {string} originalsDir
 * @returns {Promise<ScanResult>}
 */
export async function scanOriginals(originalsDir) {
  /** @param {string} name */
  const isPhoto = (name) => !isHidden(name) && PHOTO_EXTENSIONS.includes(path.extname(name).toLowerCase());

  /** @type {string[]} */
  const errors = [];
  /** @type {string[]} */
  const warnings = [];

  const top = await readdir(originalsDir, { withFileTypes: true });

  // 站点文字
  const siteText = top.some((e) => e.isFile() && e.name === '_site.md')
    ? await readText(path.join(originalsDir, '_site.md'), '_site.md', 'site', errors)
    : undefined;
  const site = {
    title: /** @type {string | undefined} */ (siteText?.fields.title) ?? SITE_NAME,
    body: siteText?.body ?? '',
    summary: summarize(siteText?.body ?? ''),
  };

  for (const e of top) {
    if (e.isFile() && isPhoto(e.name)) {
      warnings.push(`${e.name} 直接放在 originals/ 下面，不属于任何系列，已跳过。请放进一个系列文件夹`);
    }
  }

  /** @type {(ScannedSeries & { order?: number })[]} */
  const series = [];
  const folders = top.filter((e) => e.isDirectory() && !isHidden(e.name)).map((e) => e.name);

  // 建议的新名字不能和已有的文件夹（或者给别的文件夹的建议）重复
  const taken = new Set(folders.filter((f) => SLUG_RE.test(f)));
  for (const folder of folders.sort(collator.compare)) {
    if (!SLUG_RE.test(folder)) {
      const base = suggestSlug(folder);
      let hint = base;
      for (let n = 2; hint && taken.has(hint); n++) hint = `${base}-${n}`;
      if (hint) taken.add(hint);
      const why = hint && hint !== base ? `（「${base}」已经有了）` : '';
      errors.push(
        `文件夹「${folder}」的名字会成为网址，只能用英文小写字母、数字和连字符${hint ? `，比如改成「${hint}」${why}` : '，比如「kyoto-2025」'}`,
      );
      continue;
    }
    const dir = path.join(originalsDir, folder);
    const entries = await readdir(dir, { withFileTypes: true });
    const files = entries.filter((e) => e.isFile()).map((e) => e.name);

    for (const e of entries) {
      if (e.isDirectory() && !isHidden(e.name)) {
        warnings.push(`${folder}/${e.name}/：系列里不支持再分文件夹，里面的照片不会显示`);
      }
    }
    for (const name of [...files].sort(collator.compare)) {
      if (isHidden(name)) continue;
      const format = path.extname(name).slice(1).toUpperCase();
      if (RAW.test(name)) warnings.push(`${folder}/${name}：RAW 格式不能直接处理，已跳过。请先导出成 JPEG 再放进来`);
      else if (OTHER_IMAGE.test(name)) warnings.push(`${folder}/${name}：不支持 ${format} 格式，已跳过。请先导出成 JPEG 再放进来`);
      else if (VIDEO.test(name)) warnings.push(`${folder}/${name}：这是视频，网站只放照片，已跳过`);
    }

    const seriesText = files.includes('_series.md')
      ? await readText(path.join(dir, '_series.md'), `${folder}/_series.md`, 'series', errors)
      : undefined;

    /** @type {(ScannedPhoto & { order?: number })[]} */
    const photos = [];
    /** @type {Map<string, string>} */
    const idOwner = new Map();
    const photoFiles = files.filter(isPhoto);
    const textFiles = new Set(files.filter((name) => !isHidden(name) && name.toLowerCase().endsWith('.md')));

    for (const filename of photoFiles.sort(collator.compare)) {
      const id = photoIdFromFilename(filename);
      const clash = idOwner.get(id);
      if (clash) {
        errors.push(`${folder}/：${describeIdClash(clash, filename, id)}`);
        continue;
      }
      idOwner.set(id, filename);

      const base = baseName(filename);
      const textName = [...textFiles].find((t) => t.slice(0, -3) === base);
      if (textName) textFiles.delete(textName);
      const t = textName
        ? await readText(path.join(dir, textName), `${folder}/${textName}`, 'photo', errors)
        : undefined;
      const f = t?.fields ?? {};

      /** @type {Record<string, unknown>} */
      const exif = {};
      for (const key of ['camera', 'lens', 'focalLength', 'aperture', 'shutter', 'iso', 'takenAt']) {
        if (f[key] !== undefined) exif[key] = f[key];
      }

      photos.push({
        id,
        filename,
        source: `${folder}/${filename}`,
        title: /** @type {string | undefined} */ (f.title),
        alt: /** @type {string | undefined} */ (f.alt),
        featured: f.featured === true,
        exif: Object.keys(exif).length ? exif : undefined,
        order: /** @type {number | undefined} */ (f.order),
        body: t?.body ?? '',
        summary: summarize(t?.body ?? ''),
      });
    }

    for (const orphan of textFiles) {
      warnings.push(`${folder}/${orphan}：找不到同名的照片，这段文字不会显示`);
    }

    if (photos.length === 0) {
      warnings.push(`${folder}/：里面还没有照片，这个系列先不显示`);
      continue;
    }

    // 写了「排序」的照片排在前面（按数字从小到大），其余按文件名
    photos.sort(
      (a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || collator.compare(a.filename, b.filename),
    );

    const sf = seriesText?.fields ?? {};
    let cover = photos[0].id;
    if (typeof sf.cover === 'string') {
      const wanted = sf.cover;
      const match = photos.find(
        (p) => p.filename === wanted || p.filename.replace(/\.[^.]+$/, '') === wanted || p.id === wanted,
      );
      if (match) cover = match.id;
      else warnings.push(`${folder}/_series.md：封面「${wanted}」不在这个文件夹里，改用第一张`);
    }

    series.push({
      id: folder,
      title: /** @type {string | undefined} */ (sf.title) ?? titleFromFolder(folder),
      cover,
      order: /** @type {number | undefined} */ (sf.order),
      body: seriesText?.body ?? '',
      summary: summarize(seriesText?.body ?? ''),
      photos: photos.map(({ order: _order, ...p }) => p),
    });
  }

  // 写了「排序」的系列排在前面，其余按文件夹名
  series.sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || collator.compare(a.id, b.id));

  return { site, series: series.map(({ order: _order, ...s }) => s), errors, warnings };
}
