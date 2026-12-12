// @ts-check
/**
 * 单张大图页（ARCHITECTURE.md 2.4、3.4、3.6、6.2；决定 1）：每张照片每种语言一页，/afterglow/p/<id>/。
 * 直接打开、刷新、别人分享的链接、没有脚本时点格子，看到的都是这一页。
 * 在照片的「所在列表」里切换上一张、下一张：主系列；不在任何系列里时是整个精选（不分页），到头不循环。
 */
import { DEFAULT_LOCALE } from '../i18n/locales.js';
import { UI } from '../i18n/ui.js';
import { cellAlt, contextList, photoText, picture, shareImage } from './cells.js';
import { pickParagraphs, pickText } from './text.js';
import { keyOf } from './keys.js';
import { pageMeta, siteDescription } from './meta.js';

/** @typedef {import('./site.js').Site} Site */
/** @typedef {import('../i18n/locales.js').Locale} Locale */
/** @typedef {import('./meta.js').PageMeta} PageMeta */
/** @typedef {import('./cells.js').PictureView} PictureView */
/** @typedef {import('./cells.js').PhotoTextView} PhotoTextView */
/** @typedef {import('./text.js').TextView} TextView */
/**
 * @typedef {PageMeta & {
 *   kind: 'photo', id: string, key: string,
 *   picture: PictureView,
 *   text: PhotoTextView,
 *   scope: { title: TextView, href: string },
 *   home: string,
 *   position: string,
 *   prev?: string, next?: string,
 * }} PhotoView
 * - picture：不懒加载，优先下载（这一页只有这一张照片）
 * - pageName：照片标题；没有标题时「上海 · 夏夜 第 4 张」「Photo 4 in Shanghai · Summer Nights」。
 *   英文页上标题退回了中文时 pageNameLang 是它的 lang。没有标题、系列名又退回了中文时写「Photo 4 in this series」
 *  （和替代文字的退路同一句）：这个名字只给读屏（h1.vh）和「返回」，标不了 lang 的不放中文；
 *   <title>、分享卡片的标题是给人看的，照旧「Photo 4 in 上海 · 夏夜」（DESIGN 第 8 节第 7 条，任务书第四批「8 的补充」）
 * - text：标题、拍摄年月、说明、拍摄参数（和格子上给大图的一样，cells.js 的 photoText）
 * - scope：所在列表的名字和网址（系列页；只在精选里的照片是它在精选里的那一页，带 #featured）
 * - home：这种语言的首页（「关闭」判断是不是从本站来的，和「返回」一样，DESIGN 3.8）
 * - position：在所在列表里第几张「3 / 17」（DESIGN 3.11 顶部左边）
 * - prev、next：所在列表里前后一张的单张大图页；到头没有
 */

/**
 * 一张照片的单张大图页。
 * @param {Site} site @param {Locale} locale @param {string} id
 * @returns {PhotoView}
 */
export function photoPage(site, locale, id) {
  const ui = UI[locale];
  const list = contextList(site, locale, id);
  const routes = site.routes(locale);
  const i = list.ids.indexOf(id);
  const text = photoText(site, locale, id);
  // 没有标题时：「上海 · 夏夜 第 4 张」（h1 只给读屏，<title> 也用它；DESIGN 3.11 单张大图页的无障碍）
  const titleName = text.title?.text ?? ui.photoInList(list.title.text, i + 1);
  // h1 和「返回」用的：系列名退回了中文时不夹在英文里
  const pageName = !text.title && list.title.lang ? ui.photoInList(ui.thisSeries, i + 1) : titleName;
  return {
    kind: 'photo',
    ...pageMeta(site, locale, {
      href: (r) => r.photo(id),
      pageName,
      ...(text.title?.lang ? { pageNameLang: text.title.lang } : {}),
      ...(titleName !== pageName ? { titleName } : {}),
      description: photoDescription(site, locale, id),
      ogImage: shareImage(site, locale, id),
    }),
    id,
    key: keyOf.photo(id),
    picture: picture(site, id, { alt: cellAlt(site, locale, id), loading: 'eager', priority: true }),
    text,
    scope: { title: list.title, href: list.href },
    home: routes.home(),
    position: `${i + 1} / ${list.ids.length}`,
    ...(i > 0 ? { prev: routes.photo(list.ids[i - 1]) } : {}),
    ...(i < list.ids.length - 1 ? { next: routes.photo(list.ids[i + 1]) } : {}),
  };
}

/**
 * 单张大图页的描述（<meta name="description"> 和分享卡片，DESIGN 3.18）：照片说明的第一段；
 * 没写说明时用图片描述（补上句号）；再没有用主系列介绍的第一段；再没有才用网站介绍。
 * 不用照片标题：它已经在页面标题里了，卡片上会重复。
 * @param {Site} site @param {Locale} locale @param {string} id
 * @returns {string}
 */
export function photoDescription(site, locale, id) {
  const p = site.photo(id);
  if (p.caption) return pickParagraphs(p.caption, locale).paragraphs[0];
  if (p.alt) {
    const alt = pickText(p.alt, locale);
    // 英文页上图片描述只有中文时（退回中文），按中文补句号
    return UI[alt.lang ? DEFAULT_LOCALE : locale].sentence(alt.text);
  }
  const intro = p.mainSeries ? site.series(p.mainSeries).intro : undefined;
  if (intro) return (intro[locale] ?? intro.zh)[0];
  return siteDescription(site, locale);
}

/**
 * 所有要发布的照片，每张一页。
 * @param {Site} site @param {Locale} locale
 * @returns {PhotoView[]}
 */
export function photoPages(site, locale) {
  return site.catalog.photos.map((p) => photoPage(site, locale, p.id));
}
