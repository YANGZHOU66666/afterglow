// @ts-check
/**
 * 发布数据 src/content/catalog.json 的格式（ARCHITECTURE.md 1.1、3、types.d.ts 第 5 节）。
 * sync 写、构建读：它是本机（有原图）和 GitHub Actions（没有原图）之间唯一的约定。
 * 所有引用都已经检查过、默认值都已经补上、只含要发布的照片；文字统一成 { zh, en? }。
 */
import { z } from 'astro/zod';
import { SLUG_RE } from '../core/ids.js';
import { LOCALE_CODES } from '../i18n/locales.js';
import { LocalizedLine, LocalizedText } from './localized.js';
import { DisplaySettingsSchema } from './settings.js';
import { PhotoTextCatalogFields } from './photo-text.js';

/** catalog.json 自己的格式版本（和配置文件的版本分开）。不对就重新同步，不做迁移（4.5） */
export const CATALOG_FORMAT = 1;
/** 发布数据（相对仓库根目录） */
export const CATALOG_FILE = 'src/content/catalog.json';
/** 母版图目录（相对仓库根目录）。文件平放，名字带内容指纹：<照片 id>.<8 位指纹>.jpg */
export const MASTER_DIR = 'src/assets/photos';
export const MASTER_FILE_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*\.[0-9a-f]{8}\.jpg$/;

const Id = z.string().regex(SLUG_RE);

/** 拍摄参数：只有白名单里的字段（GPS、序列号、机主一律不读） */
export const ExifSchema = z.strictObject({
  camera: z.string().min(1).optional(),
  lens: z.string().min(1).optional(),
  focalLength: z.number().positive().optional(),
  aperture: z.number().positive().optional(),
  shutter: z.string().regex(/^(?:1\/\d+(?:\.\d+)?|\d+(?:\.\d+)?)$/).optional(),
  iso: z.number().int().positive().optional(),
  /** 照片里记的拍摄时间（相机本地时间）："2025-10-12T18:03:21" */
  takenAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/).optional(),
});

const Link = z.strictObject({ label: LocalizedLine, url: z.string().min(1) });
/** 关于页的一项联系方式：账号不翻译，只有一份 */
const Contact = z.strictObject({ label: LocalizedLine, handle: z.string().min(1).optional(), url: z.string().min(1) });

export const CatalogPhotoSchema = z.strictObject({
  id: Id,
  /** 母版图文件名（在 MASTER_DIR 里） */
  file: z.string().regex(MASTER_FILE_RE),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  /** 16px 宽的 WebP data URI，加载前的模糊占位 */
  placeholder: z.string().startsWith('data:image/webp;base64,'),
  /** 平均色，占位图之前的底色 */
  color: z.string().regex(/^#[0-9a-f]{6}$/),
  exif: ExifSchema.optional(),
  /** 解码时有警告：照常发布，提醒用户检查 */
  possiblyDamaged: z.boolean(),
  ...PhotoTextCatalogFields,
  /** 规范化后的拍摄时间：配置优先，其次照片里的 */
  date: z.string().regex(/^\d{4}(?:-\d{2}(?:-\d{2}(?:T\d{2}:\d{2})?)?)?$/).optional(),
  /** 已经算好的主系列；照片不在任何系列里（只在精选里）时没有 */
  mainSeries: Id.optional(),
  /** 原图内容的 sha256：判断要不要重新处理、认出改名 */
  sourceHash: z.string().startsWith('sha256:'),
  /** 生成母版图时的处理参数：参数变了就重新处理 */
  pipeline: z.string().min(1),
});

export const CatalogSeriesSchema = z.strictObject({
  id: Id,
  title: LocalizedLine,
  intro: LocalizedText.optional(),
  cover: Id,
  photos: z.array(Id).min(1),
});

export const CatalogSchema = z.strictObject({
  format: z.literal(CATALOG_FORMAT),
  site: z.strictObject({
    title: LocalizedLine,
    /** 要生成哪些语言的页面，第一种是主语言 */
    languages: z.array(z.enum(/** @type {[string, ...string[]]} */ (LOCALE_CODES))).min(1),
    tagline: LocalizedLine.optional(),
    intro: LocalizedText.optional(),
  }),
  settings: DisplaySettingsSchema,
  home: z.strictObject({
    /** 已经按 heroCount 截好、photo 已经补成具体的照片 */
    hero: z.array(z.strictObject({ series: Id, photo: Id })),
    featured: z.array(Id),
    series: z.array(Id),
  }),
  /** 全站顺序 */
  series: z.array(CatalogSeriesSchema),
  /** 只含要发布的照片，顺序无意义（各个列表自己定顺序） */
  photos: z.array(CatalogPhotoSchema),
  about: z.strictObject({ text: LocalizedText.optional(), contacts: z.array(Contact) }),
  links: z.array(Link),
});

/** @typedef {z.output<typeof CatalogSchema>} Catalog */
/** @typedef {z.output<typeof CatalogPhotoSchema>} CatalogPhoto */
/** @typedef {z.output<typeof CatalogSeriesSchema>} CatalogSeries */
/** @typedef {z.output<typeof ExifSchema>} Exif */

/**
 * 引用是否一致：只有 sync 的程序出错、或者有人手改了 catalog.json 才会不一致。
 * @param {Catalog} c
 * @returns {string[]} 不一致的地方
 */
export function catalogInconsistencies(c) {
  /** @type {string[]} */
  const out = [];
  const photoIds = new Set();
  for (const p of c.photos) {
    if (photoIds.has(p.id)) out.push(`照片 ${p.id} 出现了两次`);
    photoIds.add(p.id);
  }
  const seriesById = new Map();
  for (const s of c.series) {
    if (seriesById.has(s.id)) out.push(`系列 ${s.id} 出现了两次`);
    seriesById.set(s.id, s);
    if (!s.photos.includes(s.cover)) out.push(`系列 ${s.id} 的封面 ${s.cover} 不在系列里`);
    if (new Set(s.photos).size !== s.photos.length) out.push(`系列 ${s.id} 里有重复的照片`);
    for (const id of s.photos) if (!photoIds.has(id)) out.push(`系列 ${s.id} 引用了没有的照片 ${id}`);
  }
  for (const id of c.home.featured) if (!photoIds.has(id)) out.push(`精选引用了没有的照片 ${id}`);
  for (const id of c.home.series) if (!seriesById.has(id)) out.push(`首页引用了没有的系列 ${id}`);
  for (const h of c.home.hero) {
    const s = seriesById.get(h.series);
    if (!s) out.push(`首图轮播引用了没有的系列 ${h.series}`);
    else if (!s.photos.includes(h.photo)) out.push(`首图轮播的照片 ${h.photo} 不在系列 ${h.series} 里`);
  }
  const published = new Set([...c.series.flatMap((s) => s.photos), ...c.home.featured]);
  for (const p of c.photos) {
    if (!published.has(p.id)) out.push(`照片 ${p.id} 不在任何系列、也不在精选里，不应该发布`);
    if (p.mainSeries && !seriesById.get(p.mainSeries)?.photos.includes(p.id)) out.push(`照片 ${p.id} 的主系列 ${p.mainSeries} 不包含它`);
  }
  return out;
}

/**
 * 读发布数据：检查格式和引用。不对就抛出中文错误（构建失败，线上保持上一个版本）。
 * @param {unknown} json catalog.json 的内容
 * @returns {Catalog}
 */
export function parseCatalog(json) {
  const r = CatalogSchema.safeParse(json);
  const problems = r.success
    ? catalogInconsistencies(r.data)
    : r.error.issues.map((i) => `${i.path.join('.') || '（整个文件）'}：${i.message}`);
  if (problems.length || !r.success) {
    throw new Error(
      `${CATALOG_FILE} 格式不对。它是 npm run sync 生成的，不要手改；重新运行 npm run sync 即可。\n` +
        problems.slice(0, 10).map((p) => `  - ${p}`).join('\n'),
    );
  }
  return r.data;
}
