// @ts-check
/**
 * 照片 → 一张图片、等高行的一格（ARCHITECTURE.md 2.4、3.5）：替代文字、拍摄信息、「来自 X」、懒不懒加载；
 * 照片的所在列表。
 */
import { pageSizes } from '../core/paginate.js';
import { UI } from '../i18n/ui.js';
import { ANCHORS } from './pager.js';
import { keyOf } from './keys.js';
import { pickParagraphs, pickText } from './text.js';

/** @typedef {import('./site.js').Site} Site */
/** @typedef {import('../i18n/locales.js').Locale} Locale */
/** @typedef {import('./text.js').TextView} TextView */
/** @typedef {import('./text.js').ParagraphsView} ParagraphsView */
/**
 * @typedef {object} PictureView 一张图片：组件交给 <Picture>
 * @property {unknown} image 母版图对应的图片对象
 * @property {number} ratio 宽高比
 * @property {string} color 平均色
 * @property {string} placeholder 模糊占位图
 * @property {TextView} alt 目录缩略图这类旁边已经写了名字的，是空字符串
 * @property {'eager' | 'lazy'} loading
 * @property {boolean} [priority] 每页最多一张
 */
/**
 * @typedef {object} CellCaption 格子的悬停说明（DESIGN 3.4）。读屏念的名字 = alt + 这里所有的字
 * @property {TextView} [title] 第一行：照片标题
 * @property {TextView[]} line 第二行，几段用「 · 」连起来：系列页「01 / 07」；精选「系列名」；全部照片「系列名 · 2025 年 8 月」。
 *   可以是空的（只在精选里、又没有标题的照片）
 * @property {string} [sr] 只给读屏、看不见的一段，补在最后（精选、全部照片）：「，系列第 N 张」；
 *   说明里一个看得到的字都没有时不带逗号、英文首字母大写：「精选第 N 张」「Photo N in Selected」
 */
/**
 * @typedef {PictureView & {
 *   id: string, key: string, href: string,
 *   title?: TextView, caption?: ParagraphsView, meta?: string,
 *   from?: { title: TextView, href: string },
 *   cap: CellCaption,
 * }} PhotoCellView
 */
/**
 * 格子在哪一种页面上：决定说明里写什么、补不补只给读屏的字（DESIGN 3.4）。
 * 不给（首图、系列卡片的封面）时说明是空的。
 * @typedef {'featured' | 'all-photos' | { series: string }} CellPlace
 */
/** @typedef {{ kind: 'series', series: string } | { kind: 'featured' }} PhotoContext */

/**
 * 所在列表：有主系列就是主系列；只在精选里的是精选（不在两者里的照片不发布）。
 * @param {Site} site @param {string} id
 * @returns {PhotoContext}
 */
export function photoContext(site, id) {
  const main = site.photo(id).mainSeries;
  return main ? { kind: 'series', series: main } : { kind: 'featured' };
}

/**
 * 所在列表的名字、网址、照片顺序。精选的网址是这张照片所在的那一页，带 #featured。
 * @param {Site} site @param {Locale} locale @param {string} id
 * @returns {{ title: TextView, href: string, ids: string[] }}
 */
export function contextList(site, locale, id) {
  const c = photoContext(site, id);
  const routes = site.routes(locale);
  if (c.kind === 'series') {
    const s = site.series(c.series);
    return { title: pickText(s.title, locale), href: routes.series(s.id), ids: s.photos };
  }
  const ids = site.catalog.home.featured;
  const sizes = pageSizes(ids.length, site.catalog.settings.featuredPerPage);
  // 这张照片在精选的第几页
  const i = ids.indexOf(id);
  let page = 1;
  let end = sizes[0];
  while (i >= end && page < sizes.length) {
    end += sizes[page];
    page += 1;
  }
  return { title: { text: UI[locale].featured }, href: `${routes.featuredPage(page)}#${ANCHORS.featured}`, ids };
}

/**
 * @param {Site} site
 * @param {string} id
 * @param {{ alt: TextView, loading?: 'eager' | 'lazy', priority?: boolean }} options
 * @returns {PictureView}
 */
export function picture(site, id, { alt, loading = 'lazy', priority = false }) {
  const p = site.photo(id);
  return {
    image: site.image(id),
    ratio: p.width / p.height,
    color: p.color,
    placeholder: p.placeholder,
    alt,
    loading,
    ...(priority ? { priority: true } : {}),
  };
}

/** 系列页悬停说明里的位置，至少两位：「01 / 05」（DESIGN 3.4） @param {number} n 第几张，从 1 起 @param {number} total */
export const listPosition = (n, total) => `${String(n).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;

/** 拍摄时间（年、月）和参数拼成一行，例如「2025 年 8 月 · 35mm · f/4 · 1/15 秒 · ISO 100」 @param {Site} site @param {Locale} locale @param {string} id */
export function photoMeta(site, locale, id) {
  const p = site.photo(id);
  const ui = UI[locale];
  const parts = [];
  if (p.date) {
    const [year, month] = p.date.split(/[-T]/).map(Number);
    parts.push(ui.formatDate(month ? { year, month } : { year }));
  }
  const e = p.exif;
  if (e?.focalLength) parts.push(`${e.focalLength}mm`);
  if (e?.aperture) parts.push(`f/${e.aperture}`);
  if (e?.shutter) parts.push(`${e.shutter}${ui.shutterUnit}`);
  if (e?.iso) parts.push(`ISO ${e.iso}`);
  return parts.length ? parts.join(' · ') : undefined;
}

/**
 * 照片格子的 alt：只放替代文字，没写就是空的（DESIGN 3.4，组长 2026-12-10）。替代文字和标题一字不差时也当没写，
 * 不然会念两遍。不再退回标题、「列表名 第 N 张」：它们已经在说明里了（图片和文字在同一个链接里时 alt 留空）。
 * @param {Site} site @param {Locale} locale @param {string} id
 * @returns {TextView}
 */
export function cellAlt(site, locale, id) {
  const p = site.photo(id);
  const alt = p.alt ? pickText(p.alt, locale) : undefined;
  const title = p.title ? pickText(p.title, locale) : undefined;
  return alt && alt.text !== title?.text ? alt : { text: '' };
}

/**
 * 首图轮播的 alt：还是原来的「图片描述 → 标题 → 所在列表名 第 N 张」（组长 2026-12-09 定）。
 * DESIGN 3.4 的新规则只管照片格子；首图怎么念等 M4 做首页时定。
 * @param {Site} site @param {Locale} locale @param {string} id
 * @returns {TextView}
 */
export function heroAlt(site, locale, id) {
  const p = site.photo(id);
  const alt = p.alt ? pickText(p.alt, locale) : p.title ? pickText(p.title, locale) : undefined;
  if (alt) return alt;
  const list = contextList(site, locale, id);
  return { text: UI[locale].nthInList(list.title.text, list.ids.indexOf(id) + 1), ...(list.title.lang ? { lang: list.title.lang } : {}) };
}

/**
 * 格子的悬停说明（DESIGN 3.4「说明的内容」「无障碍：读屏怎么念照片格子」）。
 * @param {Site} site @param {Locale} locale @param {string} id @param {CellPlace} [place]
 * @returns {CellCaption}
 */
export function cellCaption(site, locale, id, place) {
  const p = site.photo(id);
  const ui = UI[locale];
  const title = p.title ? pickText(p.title, locale) : undefined;
  if (!place) return { line: [] };
  if (typeof place === 'object') {
    // 系列页：「01 / 07」已经能区分每一张，系列名就是这一页的标题，不补读屏的字
    const ids = site.series(place.series).photos;
    return { ...(title ? { title } : {}), line: [{ text: listPosition(ids.indexOf(id) + 1, ids.length) }] };
  }
  /** @type {TextView[]} */
  const line = [];
  const main = p.mainSeries ? site.series(p.mainSeries) : undefined;
  if (main) line.push(pickText(main.title, locale));
  if (place === 'all-photos' && p.date) {
    const [year, month] = p.date.split(/[-T]/).map(Number);
    line.push({ text: ui.formatDate(month ? { year, month } : { year }) });
  }
  // 补在最后的位置：按所在列表（photoContext），主系列里第几张；不在任何系列里的是精选里第几张（不分页）
  const list = photoContext(site, id);
  const n = list.kind === 'series' ? (site.series(list.series).photos.indexOf(id) + 1) : site.catalog.home.featured.indexOf(id) + 1;
  const sr = ui.cellPosition(list.kind === 'series' ? 'series' : 'featured', n, Boolean(title || line.length));
  return { ...(title ? { title } : {}), line, sr };
}

/**
 * 等高行的一格。alt 见 cellAlt，说明见 cellCaption。
 * @param {Site} site
 * @param {Locale} locale
 * @param {string} id
 * @param {{ place?: CellPlace, loading?: 'eager' | 'lazy', priority?: boolean }} [options]
 *   place：在哪一种页面上（精选、全部照片里还写「来自 X」）；不给时说明是空的
 * @returns {PhotoCellView}
 */
export function photoCell(site, locale, id, { place, loading = 'lazy', priority = false } = {}) {
  const p = site.photo(id);
  const routes = site.routes(locale);
  const title = p.title ? pickText(p.title, locale) : undefined;
  const meta = photoMeta(site, locale, id);
  const from = place === 'featured' || place === 'all-photos';
  const main = from && p.mainSeries ? site.series(p.mainSeries) : undefined;
  return {
    ...picture(site, id, { alt: cellAlt(site, locale, id), loading, priority }),
    id,
    key: keyOf.photo(id),
    // 点照片去哪：只在这里定。M2 先打开母版图文件（组长定：甲）；M3 有了单张大图页，改成 routes.photo(id)
    href: site.imageUrl(id),
    ...(title ? { title } : {}),
    ...(p.caption ? { caption: pickParagraphs(p.caption, locale) } : {}),
    ...(meta ? { meta } : {}),
    ...(main ? { from: { title: pickText(main.title, locale), href: routes.series(main.id) } } : {}),
    cap: cellCaption(site, locale, id, place),
  };
}
