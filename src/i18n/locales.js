// @ts-check
/**
 * 网站支持的语言（ARCHITECTURE.md 6.3、6.4）。全站只在这里写语言表。
 * 中文是主语言：网址不带前缀；配置里只写一个字符串时就是中文。
 */

/** @typedef {'zh' | 'en'} Locale */
/** @typedef {{ tag: string, ogLocale: string, pathPrefix: string, shortLabel: string }} LocaleInfo */

/** @type {Readonly<Record<Locale, LocaleInfo>>} */
export const LOCALES = Object.freeze({
  zh: Object.freeze({ tag: 'zh-CN', ogLocale: 'zh_CN', pathPrefix: '', shortLabel: '中' }),
  en: Object.freeze({ tag: 'en', ogLocale: 'en_US', pathPrefix: 'en', shortLabel: 'EN' }),
});

/** @type {'zh'} */
export const DEFAULT_LOCALE = 'zh';

/** 按顺序的语言代码：["zh", "en"] */
export const LOCALE_CODES = /** @type {Locale[]} */ (Object.keys(LOCALES));

/** 语言 → 网址前缀，给 routes 用：{ zh: "", en: "en" } */
export const PATH_PREFIXES = Object.freeze(
  Object.fromEntries(LOCALE_CODES.map((l) => [l, LOCALES[l].pathPrefix])),
);
