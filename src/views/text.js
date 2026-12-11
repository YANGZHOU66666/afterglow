// @ts-check
/**
 * 从 { zh, en? } 里取当前语言的文字（ARCHITECTURE.md 3.5「一段文字」、6.4）。
 * 缺了就退回中文，并在 lang 上写出实际的语言，组件写到元素上，读屏就用中文读。
 */
import { DEFAULT_LOCALE, LOCALES } from '../i18n/locales.js';

/** @typedef {import('../i18n/locales.js').Locale} Locale */
/** @typedef {{ text: string, lang?: string }} TextView */
/** @typedef {{ paragraphs: string[], lang?: string }} ParagraphsView */

/**
 * @template T
 * @param {{ zh: T, en?: T }} localized
 * @param {Locale} locale
 * @returns {{ value: T, lang?: string }}
 */
function pick(localized, locale) {
  const own = /** @type {T | undefined} */ (localized[locale]);
  if (own !== undefined) return { value: own };
  return { value: localized[DEFAULT_LOCALE], lang: locale === DEFAULT_LOCALE ? undefined : LOCALES[DEFAULT_LOCALE].tag };
}

/** @param {{ zh: string, en?: string }} localized @param {Locale} locale @returns {TextView} */
export function pickText(localized, locale) {
  const { value, lang } = pick(localized, locale);
  return lang ? { text: value, lang } : { text: value };
}

/** @param {{ zh: string[], en?: string[] }} localized @param {Locale} locale @returns {ParagraphsView} */
export function pickParagraphs(localized, locale) {
  const { value, lang } = pick(localized, locale);
  return lang ? { paragraphs: value, lang } : { paragraphs: value };
}

/** 纯文字（标签页标题、描述这类不能带 lang 的地方） */
export const plain = (/** @type {{ zh: string, en?: string }} */ localized, /** @type {Locale} */ locale) => pickText(localized, locale).text;
