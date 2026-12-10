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
 * @typedef {PictureView & {
 *   id: string, key: string, href: string,
 *   title?: TextView, caption?: ParagraphsView, meta?: string,
 *   from?: { title: TextView, href: string },
 *   note?: string,
 * }} PhotoCellView
 * note：悬停说明的第二行（DESIGN 3.4），由用到格子的那一页写，例如系列页的「01 / 05」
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
 * 等高行的一格。
 * 替代文字依次取：图片描述 → 标题 → 「所在列表名 第 N 张」（组长 2026-12-09 定）。
 * @param {Site} site
 * @param {Locale} locale
 * @param {string} id
 * @param {{ from?: boolean, loading?: 'eager' | 'lazy', priority?: boolean }} [options] from：写「来自 X」（精选、全部照片里）
 * @returns {PhotoCellView}
 */
export function photoCell(site, locale, id, { from = false, loading = 'lazy', priority = false } = {}) {
  const p = site.photo(id);
  const routes = site.routes(locale);
  const title = p.title ? pickText(p.title, locale) : undefined;
  let alt = p.alt ? pickText(p.alt, locale) : title;
  if (!alt) {
    const list = contextList(site, locale, id);
    alt = { text: UI[locale].nthInList(list.title.text, list.ids.indexOf(id) + 1), ...(list.title.lang ? { lang: list.title.lang } : {}) };
  }
  const meta = photoMeta(site, locale, id);
  const main = from && p.mainSeries ? site.series(p.mainSeries) : undefined;
  return {
    ...picture(site, id, { alt, loading, priority }),
    id,
    key: keyOf.photo(id),
    // 点照片去哪：只在这里定。M2 先打开母版图文件（组长定：甲）；M3 有了单张大图页，改成 routes.photo(id)
    href: site.imageUrl(id),
    ...(title ? { title } : {}),
    ...(p.caption ? { caption: pickParagraphs(p.caption, locale) } : {}),
    ...(meta ? { meta } : {}),
    ...(main ? { from: { title: pickText(main.title, locale), href: routes.series(main.id) } } : {}),
  };
}
