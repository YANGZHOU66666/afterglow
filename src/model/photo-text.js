// @ts-check
/**
 * 照片的文字字段（ARCHITECTURE.md 4.3 例 2）：配置文件和发布数据共用这一份。
 * 加一个字段（例如「地点」）只在这里加一行：配置里怎么写、发布数据里怎么存、缺英文的检查都自动跟上。
 */
import { z } from 'astro/zod';
import { ConfigLine, ConfigText, LocalizedLine, LocalizedText } from './localized.js';

/** 每个字段是一行文字（line）还是可以分段的长文字（text），以及中文名 */
export const PHOTO_TEXT_FIELDS = /** @type {const} */ ({
  title: { kind: 'line', title: '标题', description: '' },
  caption: { kind: 'text', title: '说明', description: '大图下面的一两句话，可以分段' },
  alt: { kind: 'line', title: '图片描述', description: '给读屏软件用：用一句话说清照片里有什么。不写的话，会用标题，或者「系列名 第 N 张」' },
});

/** @typedef {keyof typeof PHOTO_TEXT_FIELDS} PhotoTextField */

const entries = /** @type {[PhotoTextField, (typeof PHOTO_TEXT_FIELDS)[PhotoTextField]][]} */ (Object.entries(PHOTO_TEXT_FIELDS));
const meta = (/** @type {{ title: string, description: string }} */ f) => (f.description ? { title: f.title, description: f.description } : { title: f.title });

/** 配置文件里的写法：都可以不写 */
export const PhotoTextFields = /** @type {{ [K in PhotoTextField]: z.ZodOptional<(typeof PHOTO_TEXT_FIELDS)[K]['kind'] extends 'line' ? typeof ConfigLine : typeof ConfigText> }} */ (
  Object.fromEntries(entries.map(([k, f]) => [k, (f.kind === 'line' ? ConfigLine : ConfigText).optional().meta(meta(f))]))
);

/** 发布数据里的形状：统一成 { zh, en? } */
export const PhotoTextCatalogFields = /** @type {{ [K in PhotoTextField]: z.ZodOptional<(typeof PHOTO_TEXT_FIELDS)[K]['kind'] extends 'line' ? typeof LocalizedLine : typeof LocalizedText> }} */ (
  Object.fromEntries(entries.map(([k, f]) => [k, (f.kind === 'line' ? LocalizedLine : LocalizedText).optional()]))
);
