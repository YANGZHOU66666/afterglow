// @ts-check
/**
 * 每页都有的（ARCHITECTURE.md 6.4）：语言、标题、描述、规范网址、每种语言的同一页、语言按钮、
 * 「返回」要用的名字和构建时写好的去处。
 */
import { LOCALES } from '../i18n/locales.js';
import { UI } from '../i18n/ui.js';
import { plain } from './text.js';

/** @typedef {import('./site.js').Site} Site */
/** @typedef {import('./site.js').Routes} Routes */
/** @typedef {import('../i18n/locales.js').Locale} Locale */
/**
 * @typedef {object} LangSwitchView 语言按钮「中 / EN」：整个是一个普通链接
 * @property {string} href 去另一种语言的同一页
 * @property {string} hreflang 目标语言
 * @property {{ label: string, lang: string, current: boolean }[]} items 每种语言一项
 * @property {string} srText 视觉隐藏的读屏说明
 */
/**
 * @typedef {object} ShareImageView 分享卡片的图（DESIGN 3.18）：哪张照片、替代文字。网址由 HeadMeta 按母版图名算（src/build/share-image.js）
 * @property {string} file 母版图文件名
 * @property {string} alt og:image:alt、twitter:image:alt：这一页的语言，规则和首图轮播一样（cells.js 的 heroAlt）
 */
/**
 * @typedef {object} PageMeta
 * @property {Locale} locale
 * @property {string} htmlLang
 * @property {string} ogLocale 分享卡片的 og:locale，例如 "zh_CN"
 * @property {string[]} ogLocaleAlternates 其他语言的 og:locale
 * @property {string} title <title> 和分享卡片标题
 * @property {string} appName 加到 iPhone 主屏幕时的默认名字：站名（DESIGN 3.17）
 * @property {string} description <meta name="description"> 和分享卡片的描述
 * @property {ShareImageView} [ogImage] 分享卡片的图；404 没有
 * @property {string} canonical 网址（不带域名；布局补上域名）
 * @property {{ locale: Locale, hreflang: string, href: string }[]} alternates 每种语言的同一页（含自己）
 * @property {LangSwitchView} [langSwitch] 只生成一种语言时没有
 * @property {string} pageName 「返回」写「返回<名字>」时用
 * @property {string} [pageNameLang] 名字自己的 lang，和页面不一样时才有：英文页上退回中文的系列名、照片标题。
 *   名字只有一种语言（夹着中文的「Photo 4 in 上海 · 夏夜」英文页上不用，写「Photo 4 in this series」）；
 *   下一页的「返回」把名字那段标上这个 lang（DESIGN 第 8 节第 7 条，任务书第四批「8 的补充」）
 * @property {{ href: string, label: string }} [back] 构建时写好的「返回首页」；首页没有
 */

/**
 * 语言按钮。另一种语言：网站语言表里的下一种。
 * @param {Site} site @param {Locale} locale @param {(locale: Locale) => string} hrefOf 每种语言的目标网址
 * @returns {LangSwitchView | undefined}
 */
export function langSwitchView(site, locale, hrefOf) {
  if (site.locales.length < 2) return undefined;
  const other = site.locales[(site.locales.indexOf(locale) + 1) % site.locales.length];
  return {
    href: hrefOf(other),
    hreflang: LOCALES[other].tag,
    items: site.locales.map((l) => ({ label: LOCALES[l].shortLabel, lang: LOCALES[l].tag, current: l === locale })),
    srText: UI[locale].switchToOther,
  };
}

/** 站名（纯文字） @param {Site} site @param {Locale} locale */
export const siteName = (site, locale) => plain(site.catalog.site.title, locale);

/**
 * @param {Site} site
 * @param {Locale} locale
 * @param {object} page
 * @param {(routes: Routes) => string} page.href 这一页在某种语言下的网址
 * @param {string} page.pageName 这一页叫什么（和页面同一种语言）
 * @param {string} [page.pageNameLang] 名字自己的 lang（退回了另一种语言时）
 * @param {string} page.description
 * @param {boolean} [page.isHome] 首页（精选的每一页）：没有「返回」；第 1 页的标签页标题只写站名
 * @param {string} [page.titleName] 标签页标题里的名字，不写就是 pageName（翻页时加上第几页）
 * @param {ShareImageView} [page.ogImage]
 * @returns {PageMeta}
 */
export function pageMeta(site, locale, { href, pageName, pageNameLang, description, isHome = false, titleName, ogImage }) {
  const ui = UI[locale];
  const routes = site.routes(locale);
  const name = siteName(site, locale);
  const langSwitch = langSwitchView(site, locale, (l) => href(site.routes(l)));
  return {
    locale,
    htmlLang: LOCALES[locale].tag,
    ogLocale: LOCALES[locale].ogLocale,
    ogLocaleAlternates: site.locales.filter((l) => l !== locale).map((l) => LOCALES[l].ogLocale),
    title: isHome && !titleName ? name : ui.documentTitle(titleName ?? pageName, name),
    appName: name,
    description,
    ...(ogImage === undefined ? {} : { ogImage }),
    canonical: href(routes),
    alternates: site.locales.map((l) => ({ locale: l, hreflang: LOCALES[l].tag, href: href(site.routes(l)) })),
    ...(langSwitch ? { langSwitch } : {}),
    pageName,
    ...(pageNameLang ? { pageNameLang } : {}),
    ...(isHome ? {} : { back: { href: routes.home(), label: ui.backTo(ui.home) } }),
  };
}

/** 首页的描述：首页介绍的第一段，其次首页大标题 @param {Site} site @param {Locale} locale */
export function siteDescription(site, locale) {
  const { intro, tagline } = site.catalog.site;
  if (intro) return (intro[locale] ?? intro.zh)[0] ?? '';
  return tagline ? plain(tagline, locale) : siteName(site, locale);
}
