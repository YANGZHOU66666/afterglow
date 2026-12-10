// @ts-check
/**
 * 同步的核心：originals/ → src/assets/photos/ + src/content/gallery.json。
 *
 * - 新增的照片：处理并加进数据。
 * - 改过的照片（内容变了）：重新处理。没变的跳过。
 * - 删掉的照片、系列：母版图和数据一起删。
 * - 文字每次都整个重新读，所以文字的增删改自然同步。
 *
 * 扫描阶段发现任何错误（文件夹名不合规、字段写错……），一个文件都不改。
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  GALLERY_FILE,
  PHOTO_ASSET_DIR,
  assetFileFor,
  gallerySchema,
  readGallery,
} from '../../src/lib/content-model.mjs';
import { extractExif } from './exif.mjs';
import { textChangedBetween } from './gallery-diff.mjs';
import { findHeicConverter, isHeic } from './heic.mjs';
import { POSSIBLY_DAMAGED, PROBLEMS, PhotoProblem, explainPhotoError } from './photo-errors.mjs';
import { renderMaster, settingsKey } from './pipeline.mjs';
import { scanOriginals } from './scan.mjs';

/** 本机缓存：原图的大小、修改时间 → 指纹和 EXIF。省得每次都把原图整个读一遍。不进仓库。 */
const CACHE_FILE = '.cache/originals.json';
/**
 * HEIC 转换用的临时目录。每张用完即删；每次同步开始时先清空（上次被 Ctrl+C 打断时可能留下
 * 带 GPS 的临时 JPEG），结束时连文件夹一起删掉。
 */
export const HEIC_TMP_DIR = '.cache/heic';

/**
 * 删除保险：一次删掉超过一半（且至少 5 张），或者同步完一张照片都不剩时，要求确认。
 * 防止原图目录没挂上、选错目录之类的意外清空网站。
 */
const MASS_DELETE_MIN = 5;

/**
 * @typedef {object} SyncOptions
 * @property {string} root           项目根目录
 * @property {string} originalsDir   原图目录
 * @property {import('./pipeline.mjs').PipelineSettings} settings
 * @property {boolean} [force]       全部重新生成
 * @property {boolean} [allowMassDelete]
 * @property {import('./heic.mjs').HeicConverter | null} [heicConverter]
 *   HEIC 转换。不传就自动找 sips；传 null 表示不转换（HEIC 照片跳过并提示）
 * @property {(line: string) => void} [log]
 * @property {string} [allowDeleteCommand]
 *   删除保险拦下时，提示用户「确实要删就这样再运行一次」的完整命令。
 *   要带上这次的其他参数（--no-push、--originals……），见 cli-options.mjs 的 formatCommand
 */

/**
 * @typedef {object} SyncReport
 * @property {string[]} errors
 * @property {string[]} warnings
 * @property {string[]} possiblyDamaged 这次处理的照片里可能有损坏的（原图路径），release 结尾会再列一次
 * @property {{ added: string[], updated: string[], removed: string[], unchanged: number, textChanged: boolean, written: boolean }} changes
 * @property {{ series: number, photos: number }} totals
 */

/** @param {Buffer} buffer */
const sha256 = (buffer) => `sha256:${createHash('sha256').update(buffer).digest('hex')}`;

/** @param {string} file @param {Buffer | string} data */
async function writeAtomic(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  await writeFile(tmp, data);
  await rename(tmp, file);
}

/** @param {string} dir @returns {Promise<string[]>} 相对路径，用 / 分隔 */
async function listFiles(dir) {
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((e) => e.isFile())
    .map((e) => path.relative(dir, path.join(e.parentPath, e.name)).split(path.sep).join('/'))
    .sort();
}

/** @param {string} dir */
async function removeEmptyDirs(dir) {
  if (!existsSync(dir)) return;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const sub = path.join(dir, entry.name);
    await removeEmptyDirs(sub);
    if ((await readdir(sub)).length === 0) await rmdir(sub);
  }
}

/**
 * 删除保险的提示里列出要删的照片：整个系列都没了就说系列，否则列文件；太多时只列前面几项。
 * @param {string[]} removed  要删的照片（source，例如 big/11.jpg）
 * @param {{ id: string }[]} currentSeries 这次扫描到的系列
 */
export function describeRemoved(removed, currentSeries) {
  const still = new Set(currentSeries.map((s) => s.id));
  /** @type {Map<string, string[]>} */
  const bySeries = new Map();
  for (const src of removed) {
    const series = src.split('/')[0];
    bySeries.set(series, [...(bySeries.get(series) ?? []), src]);
  }
  /** @type {string[]} */
  const items = [];
  for (const [series, list] of bySeries) {
    if (still.has(series)) items.push(...list);
    else items.push(`整个「${series}」系列（${list.length} 张）`);
  }
  const MAX = 8;
  return items.length > MAX ? `${items.slice(0, MAX).join('、')}……等 ${removed.length} 张` : items.join('、');
}

/**
 * @param {SyncOptions} options
 * @returns {Promise<SyncReport>}
 */
export async function syncGallery(options) {
  const heicTmpDir = path.join(options.root, HEIC_TMP_DIR);
  // 临时文件绝不能写进原图目录
  const tmpRel = path.relative(options.originalsDir, heicTmpDir);
  if (!tmpRel.startsWith('..') && !path.isAbsolute(tmpRel)) {
    throw new Error(`临时目录 ${heicTmpDir} 在原图目录里面，拒绝运行`);
  }
  await rm(heicTmpDir, { recursive: true, force: true });
  try {
    return await syncOnce(options, heicTmpDir);
  } finally {
    await rm(heicTmpDir, { recursive: true, force: true });
  }
}

/**
 * @param {SyncOptions} options
 * @param {string} heicTmpDir
 * @returns {Promise<SyncReport>}
 */
async function syncOnce(
  { root, originalsDir, settings, force = false, allowMassDelete = false, heicConverter, log = () => {}, allowDeleteCommand = 'npm run sync -- --allow-delete' },
  heicTmpDir,
) {
  const assetDir = path.join(root, PHOTO_ASSET_DIR);
  const galleryPath = path.join(root, GALLERY_FILE);
  const cachePath = path.join(root, CACHE_FILE);
  const key = settingsKey(settings);
  const convertHeic = heicConverter === undefined ? findHeicConverter(heicTmpDir) : heicConverter;

  const scan = await scanOriginals(originalsDir);
  /** @type {SyncReport} */
  const report = {
    errors: [...scan.errors],
    warnings: [...scan.warnings],
    possiblyDamaged: [],
    changes: { added: [], updated: [], removed: [], unchanged: 0, textChanged: false, written: false },
    totals: { series: scan.series.length, photos: scan.series.reduce((n, s) => n + s.photos.length, 0) },
  };
  if (report.errors.length) return report;

  const previous = await readGallery(root);
  /** @type {Map<string, import('../../src/lib/content-model.mjs').PhotoRecord>} */
  const prevBySource = new Map();
  for (const s of previous?.series ?? []) for (const p of s.photos) prevBySource.set(p.source, p);

  const currentSources = new Set(scan.series.flatMap((s) => s.photos.map((p) => p.source)));
  const removed = [...prevBySource.keys()].filter((src) => !currentSources.has(src));
  const emptiesSite = prevBySource.size > 0 && currentSources.size === 0;
  const massDelete = removed.length >= MASS_DELETE_MIN && removed.length > prevBySource.size / 2;
  if (!allowMassDelete && (emptiesSite || massDelete)) {
    report.errors.push(
      (emptiesSite
        ? `这次同步完，网站上一张照片都不剩了（原来有 ${prevBySource.size} 张）。`
        : `这次会从网站上删掉 ${removed.length} 张照片（原来共 ${prevBySource.size} 张）。`) +
        `要删掉的是：${describeRemoved(removed, scan.series)}。` +
        `请先确认原图目录 ${originalsDir} 是对的（外接硬盘插好了吗？改了系列文件夹的名字也会这样）。` +
        `确实要删的话，这样再运行一次：${allowDeleteCommand}`,
    );
    return report;
  }

  /** @type {Record<string, { size: number, mtimeMs: number, hash: string, exif?: object }>} */
  let cache = {};
  try {
    cache = JSON.parse(await readFile(cachePath, 'utf8'));
  } catch {
    cache = {};
  }
  /** @type {typeof cache} */
  const nextCache = {};

  /** @type {import('../../src/lib/content-model.mjs').Gallery} */
  const gallery = { site: scan.site, series: [] };

  for (const series of scan.series) {
    /** @type {import('../../src/lib/content-model.mjs').PhotoRecord[]} */
    const records = [];
    for (const photo of series.photos) {
      const sourcePath = path.join(originalsDir, photo.source);
      const file = assetFileFor(series.id, photo.id);
      const old = prevBySource.get(photo.source);

      try {
        // 原图指纹和 EXIF：大小和修改时间都没变就用缓存
        const st = await stat(sourcePath);
        if (st.size === 0) throw new PhotoProblem(PROBLEMS.empty);
        let info = cache[photo.source];
        /** @type {Buffer | undefined} */
        let input;
        if (!info || info.size !== st.size || info.mtimeMs !== st.mtimeMs) {
          input = await readFile(sourcePath);
          // 拍摄参数必须在去掉元数据之前读（白名单，不含 GPS 和序列号）
          info = { size: st.size, mtimeMs: st.mtimeMs, hash: sha256(input), exif: await extractExif(input) };
        }
        nextCache[photo.source] = info;

        let image;
        // 写进记录的指纹和参数。沿用旧图时保持旧值，这样以后能处理时还会发现它变了
        let recordHash = info.hash;
        let recordSettings = key;
        const masterExists = Boolean(old && old.file === file && existsSync(path.join(assetDir, file)));
        const reusable = !force && old && old.sourceHash === info.hash && old.settings === key && masterExists;
        if (old && reusable) {
          image = { width: old.width, height: old.height, placeholder: old.placeholder };
          report.changes.unchanged += 1;
        } else if (isHeic(photo.source) && !convertHeic) {
          // 这台电脑转换不了 HEIC：已经有的照片保留旧版本，新加的跳过
          const why = '这台电脑上没有 sips（Mac 自带），HEIC 不能自动转换';
          if (old && masterExists) {
            image = { width: old.width, height: old.height, placeholder: old.placeholder };
            recordHash = old.sourceHash;
            recordSettings = old.settings;
            report.changes.unchanged += 1;
            report.warnings.push(
              old.sourceHash !== info.hash
                ? `${photo.source}：改过了，但${why}，网站上先保留旧版本`
                : `${photo.source}：这次要重新生成（用了 --force，或者图片参数改了），但${why}，网站上先保留现有版本`,
            );
          } else {
            report.warnings.push(`${photo.source}：${why}，已跳过。请在 Mac 上同步，或先导出成 JPEG`);
            continue;
          }
        } else {
          input ??= await readFile(sourcePath);
          // HEIC 先转成临时 JPEG（拍摄参数上面已经从 HEIC 原图读过了）
          const decodable = isHeic(photo.source) && convertHeic ? await convertHeic(sourcePath) : input;
          const master = await renderMaster(decodable, settings);
          await writeAtomic(path.join(assetDir, file), master.data);
          image = { width: master.width, height: master.height, placeholder: master.placeholder };
          report.changes[old ? 'updated' : 'added'].push(photo.source);
          log(`  ✓ ${photo.source}  ${master.width}×${master.height}  ${Math.round(master.data.length / 1024)} KB`);
          if (master.possiblyDamaged) {
            report.warnings.push(`${photo.source}：${POSSIBLY_DAMAGED}`);
            report.possiblyDamaged.push(photo.source);
          }
        }

        // 手写的拍摄参数覆盖 EXIF 里的同名字段
        const exif = { ...info.exif, ...photo.exif };
        records.push({
          id: photo.id,
          source: photo.source,
          sourceHash: recordHash,
          settings: recordSettings,
          file,
          ...image,
          ...(photo.title ? { title: photo.title } : {}),
          ...(photo.alt ? { alt: photo.alt } : {}),
          featured: photo.featured,
          ...(Object.keys(exif).length ? { exif } : {}),
          body: photo.body,
          summary: photo.summary,
        });
      } catch (error) {
        // 改过但处理失败：先保留旧版本，网站上不会突然少一张
        const keepOld = Boolean(old && old.file === file && existsSync(path.join(assetDir, file)));
        report.errors.push(`${photo.source}：${explainPhotoError(error)}${keepOld ? '（网站上先保留旧版本）' : ''}`);
        if (old && keepOld) records.push(old);
      }
    }
    if (records.length === 0) continue;
    const cover = records.some((r) => r.id === series.cover) ? series.cover : records[0].id;
    gallery.series.push({
      id: series.id,
      title: series.title,
      cover,
      body: series.body,
      summary: series.summary,
      photos: records,
    });
  }

  // 写之前再按格式检查一遍，保证构建时读得进去
  const checked = gallerySchema.safeParse(gallery);
  if (!checked.success) {
    report.errors.push(
      `生成的数据格式不对（这是脚本的问题，请告诉工程）：${checked.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('；')}`,
    );
    return report;
  }

  // 删掉不再使用的母版图
  const keep = new Set(gallery.series.flatMap((s) => s.photos.map((p) => p.file)));
  for (const rel of await listFiles(assetDir)) {
    if (keep.has(rel)) continue;
    await rm(path.join(assetDir, rel));
    log(`  - 删除 ${PHOTO_ASSET_DIR}/${rel}`);
  }
  await removeEmptyDirs(assetDir);
  report.changes.removed = removed;

  const json = `${JSON.stringify(gallery, null, 2)}\n`;
  const oldJson = existsSync(galleryPath) ? await readFile(galleryPath, 'utf8') : '';
  if (json !== oldJson) {
    await writeAtomic(galleryPath, json);
    report.changes.written = true;
  }
  report.changes.textChanged = previous
    ? textChangedBetween(previous, gallery, new Set(report.changes.updated))
    : false;

  await writeAtomic(cachePath, `${JSON.stringify(nextCache, null, 2)}\n`);
  report.totals = {
    series: gallery.series.length,
    photos: gallery.series.reduce((n, s) => n + s.photos.length, 0),
  };
  return report;
}
