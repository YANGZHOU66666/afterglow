// @ts-check
/**
 * 「可以写两种语言的文字」（ARCHITECTURE.md 4.2）：配置里怎么写、发布数据里怎么存、什么算缺英文。
 * 这几条规则只写在这里。
 *
 * 配置里的三种写法：
 * - "外滩"：只有中文；
 * - ["第一段", "第二段"]：中文，分段（只有长文字可以）；
 * - { "zh": "外滩", "en": "The Bund" }：中英两份，zh 必写，en 可以先空着。
 * 只写一个字符串时一定当作中文。
 */
import { z } from 'astro/zod';

const label = (/** @type {string} */ title, /** @type {string} */ description = '') => (description ? { title, description } : { title });

/** 一段，或者几段 */
const Paragraphs = z.union([z.string(), z.array(z.string())]);

/** 长文字（介绍、说明、正文）：可以分段 */
export const ConfigText = z
  .union([
    Paragraphs,
    z.strictObject({
      zh: Paragraphs.meta(label('中文')),
      en: Paragraphs.optional().meta(label('英文', '还没写的话可以先不写，英文页上会先显示中文')),
    }),
  ])
  .meta(label('文字', '只有中文时直接写 "…"；要分段写成 ["第一段", "第二段"]；有英文时写成 { "zh": "中文", "en": "English" }'));

/** 一行文字（名称、标题、图片描述）：不能分段 */
export const ConfigLine = z
  .union([
    z.string(),
    z.strictObject({
      zh: z.string().meta(label('中文')),
      en: z.string().optional().meta(label('英文', '还没写的话可以先不写，英文页上会先显示中文')),
    }),
  ])
  .meta(label('一行文字', '只有中文时直接写 "…"；有英文时写成 { "zh": "中文", "en": "English" }'));

/** 发布数据里的形状：中文必有，英文可能没有 */
export const LocalizedLine = z.strictObject({ zh: z.string(), en: z.string().optional() });
export const LocalizedText = z.strictObject({ zh: z.array(z.string()), en: z.array(z.string()).optional() });

/** @typedef {z.input<typeof ConfigText>} ConfigTextValue */
/** @typedef {z.input<typeof ConfigLine>} ConfigLineValue */
/** @typedef {z.output<typeof LocalizedLine>} LocalizedLineValue */
/** @typedef {z.output<typeof LocalizedText>} LocalizedTextValue */

/** 有没有汉字（按 Unicode 的「汉字」判断） */
export function hasHan(/** @type {string | string[]} */ text) {
  return /\p{Script=Han}/u.test(Array.isArray(text) ? text.join('') : text);
}

const paragraphs = (/** @type {string | string[]} */ p) => (Array.isArray(p) ? p : [p]).map((s) => s.trim()).filter(Boolean);

/**
 * 配置里的长文字 → 发布数据。去掉空段；英文写了空字符串当作没写。
 * 英文没写、而且中文里一个汉字都没有时（"Instagram"、人名、"Afterglow"），两种语言通用：英文用同一份。
 * @param {ConfigTextValue} text
 * @returns {LocalizedTextValue}
 */
export function toLocalized(text) {
  const zh = paragraphs(typeof text === 'object' && !Array.isArray(text) ? text.zh : text);
  const enRaw = typeof text === 'object' && !Array.isArray(text) && text.en !== undefined ? paragraphs(text.en) : [];
  if (enRaw.length) return { zh, en: enRaw };
  return hasHan(zh) ? { zh } : { zh, en: zh };
}

/**
 * 配置里的一行文字 → 发布数据。规则同 toLocalized。
 * @param {ConfigLineValue} text
 * @returns {LocalizedLineValue}
 */
export function toLocalizedLine(text) {
  const zh = (typeof text === 'object' ? text.zh : text).trim();
  const en = typeof text === 'object' ? (text.en ?? '').trim() : '';
  if (en) return { zh, en };
  return hasHan(zh) ? { zh } : { zh, en: zh };
}

/**
 * 这段文字算不算缺英文：英文没写（或者是空的），而且中文里有汉字。
 * @param {ConfigTextValue | ConfigLineValue} text
 */
export function isMissingEnglish(text) {
  return toLocalized(/** @type {ConfigTextValue} */ (text)).en === undefined;
}
