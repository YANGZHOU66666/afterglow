// @ts-check
/**
 * 作品数据模型。
 *
 * 数据的唯一来源是仓库外的 originals/ 文件夹。`npm run sync` 扫描它，生成两样东西并提交进仓库：
 * - src/assets/photos/<系列>/<照片>.jpg   网页母版图（去掉全部元数据）
 * - src/content/gallery.json              全站文字和照片信息（本文件定义它的格式）
 *
 * 这两样都是脚本生成的，不要手改。Astro 构建时只读它们，所以 GitHub Actions 不需要 originals/。
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'astro/zod';

/** 生成的数据文件（相对项目根目录）。 */
export const GALLERY_FILE = 'src/content/gallery.json';
/** 生成的母版图目录（相对项目根目录）。 */
export const PHOTO_ASSET_DIR = 'src/assets/photos';

/** 网址里用的名字：英文小写字母、数字和连字符。 */
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** 拍摄参数。全部可选：没有 EXIF、也没手写的照片就是空的。 */
export const exifSchema = z.strictObject({
  /** 相机，例如 "FUJIFILM X-T5" */
  camera: z.string().min(1).optional(),
  /** 镜头，例如 "XF23mmF1.4 R LM WR" */
  lens: z.string().min(1).optional(),
  /** 焦距，单位 mm */
  focalLength: z.number().positive().optional(),
  /** 光圈 f 值，例如 2.8 */
  aperture: z.number().positive().optional(),
  /** 快门，单位秒："1/250"、"0.5"、"2" */
  shutter: z.string().regex(/^(1\/\d+(\.\d+)?|\d+(\.\d+)?)$/).optional(),
  /** 感光度 */
  iso: z.number().int().positive().optional(),
  /** 拍摄时间，相机里的本地时间，不带时区："2025-10-12" 或 "2025-10-12T18:03:21" */
  takenAt: z.string().regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$/).optional(),
});

/** 文字内容：Markdown 原文 + 一段纯文本摘要（给分享卡片和搜索引擎用）。 */
const textFields = {
  /** Markdown 正文，可能为空 */
  body: z.string(),
  /** 正文第一段的纯文本，最多约 120 字，可能为空 */
  summary: z.string(),
};

export const photoRecordSchema = z.strictObject({
  /** 照片在系列里的名字，用于网址，由文件名生成 */
  id: z.string().regex(SLUG_RE),
  /** 原图相对 originals/ 的路径 */
  source: z.string(),
  /** 原图内容的 sha256，用来判断原图有没有变 */
  sourceHash: z.string(),
  /** 生成时的处理参数，参数变了会重新生成 */
  settings: z.string(),
  /** 母版图相对 src/assets/photos/ 的路径 */
  file: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  /** 模糊占位图，16px 宽的 WebP data URI */
  placeholder: z.string().startsWith('data:image/webp;base64,'),
  /** 用户写的标题。没写就没有，页面自己决定怎么显示 */
  title: z.string().optional(),
  /** 给读屏软件的图片描述 */
  alt: z.string().optional(),
  /** 首页精选（F1） */
  featured: z.boolean(),
  /** 拍摄参数：EXIF 白名单字段 + 文字文件里手写的（手写优先） */
  exif: exifSchema.optional(),
  /** 照片说明：文字文件的正文 */
  ...textFields,
});

export const seriesRecordSchema = z.strictObject({
  /** 文件夹名，用于网址 */
  id: z.string().regex(SLUG_RE),
  /** 标题：_series.md 里写的，没写就用文件夹名 */
  title: z.string().min(1),
  /** 封面照片的 id */
  cover: z.string().regex(SLUG_RE),
  /** 系列介绍：_series.md 的正文 */
  ...textFields,
  /** 照片，已经排好序 */
  photos: z.array(photoRecordSchema).min(1),
});

export const gallerySchema = z.strictObject({
  site: z.strictObject({
    /** 站名：_site.md 里写的，没写就是 Afterglow */
    title: z.string().min(1),
    /** 首页介绍：_site.md 的正文 */
    ...textFields,
  }),
  /** 系列，已经排好序 */
  series: z.array(seriesRecordSchema),
});

/** @typedef {z.infer<typeof exifSchema>} Exif */
/** @typedef {z.infer<typeof photoRecordSchema>} PhotoRecord */
/** @typedef {z.infer<typeof seriesRecordSchema>} SeriesRecord */
/** @typedef {z.infer<typeof gallerySchema>} Gallery */

/** 母版图相对 src/assets/photos/ 的路径。 @param {string} seriesId @param {string} photoId */
export function assetFileFor(seriesId, photoId) {
  return `${seriesId}/${photoId}.jpg`;
}

/**
 * 读取生成的数据文件。文件不存在时返回 undefined。
 * @param {string} root 项目根目录
 * @returns {Promise<Gallery | undefined>}
 */
export async function readGallery(root) {
  let text;
  try {
    text = await readFile(path.join(root, GALLERY_FILE), 'utf8');
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return undefined;
    throw error;
  }
  const parsed = gallerySchema.safeParse(JSON.parse(text));
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `  - ${i.path.join('.')}：${i.message}`).join('\n');
    throw new Error(`${GALLERY_FILE} 格式不对（它是自动生成的，重新运行 npm run sync 即可）：\n${detail}`);
  }
  return parsed.data;
}
