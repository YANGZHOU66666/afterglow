// @ts-check
/**
 * 网站支持的语言（ARCHITECTURE.md 6.3、6.4）。全站只在这里写语言表。
 * 中文是主语言：网址不带前缀；配置里只写一个字符串时就是中文。
 */

/** @typedef {'zh' | 'en'} Locale */
/**
 * name：这种语言自己的名字。404 上两种语言各一块，各自的顶栏、页脚用它做名字（aria-label），读屏分得开
 * @typedef {{ tag: string, ogLocale: string, pathPrefix: string, shortLabel: string, name: string }} LocaleInfo
 */

/** @type {Readonly<Record<Locale, LocaleInfo>>} */
export const LOCALES = Object.freeze({
  zh: Object.freeze({ tag: 'zh-CN', ogLocale: 'zh_CN', pathPrefix: '', shortLabel: '中', name: '中文' }),
  en: Object.freeze({ tag: 'en', ogLocale: 'en_US', pathPrefix: 'en', shortLabel: 'EN', name: 'English' }),
});

/** @type {'zh'} */
export const DEFAULT_LOCALE = 'zh';

/** 按顺序的语言代码：["zh", "en"] */
export const LOCALE_CODES = /** @type {Locale[]} */ (Object.keys(LOCALES));

/** 语言 → 网址前缀，给 routes 用：{ zh: "", en: "en" } */
export const PATH_PREFIXES = Object.freeze(
  Object.fromEntries(LOCALE_CODES.map((l) => [l, LOCALES[l].pathPrefix])),
);
