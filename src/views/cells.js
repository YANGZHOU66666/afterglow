// @ts-check
/**
 * 照片 → 一张图片、等高行的一格（ARCHITECTURE.md 2.4、3.5）：替代文字、拍摄年月和参数、「来自 X」、懒不懒加载、点了去哪；
 * 照片的所在列表。
 */
import { pageSizes } from '../core/paginate.js';
import { UI } from '../i18n/ui.js';
import { ANCHORS } from './pager.js';
import { keyOf } from './keys.js';
import { lastGrapheme, pickParagraphs, pickText } from './text.js';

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
 * 拍摄参数（用户 2026-12-11 定「方案戊」，DESIGN 3.11「拍摄参数」）：大图里照片说明下面、「来自」上面，另起两行。
 * 每一项单独一个字符串，项和项之间的「·」由样式加（读屏不念）。缺哪项就没有哪项；一行全缺时这一行没有（不是空数组）。
 * @typedef {object} ShotView
 * @property {string[]} [exposure] 第 1 行：焦距、光圈、快门、ISO，例如 ["50mm", "f/5.6", "1/30 秒", "ISO 640"]
 * @property {string[]} [gear] 第 2 行：相机、镜头，照原文，例如 ["Sony α7 IV", "FE 24-70mm F2.8 GM II"]
 */
/**
 * 大图里一张照片的文字（DESIGN 3.11）：格子把它写在 data- 属性上，单张大图页直接用。
 * @typedef {object} PhotoTextView
 * @property {TextView} [title]
 * @property {string} [date] 拍摄年月「2025 年 8 月」：跟在标题后面，从哪里打开都有（DESIGN 3.11 标题行，用户 2026-12-11 选了位置 1）
 * @property {ParagraphsView} [caption]
 * @property {ShotView} [shot] 两行都没有时不给
 */
/**
 * @typedef {PictureView & PhotoTextView & {
 *   id: string, key: string, href: string,
 *   from?: { title: TextView, href: string, last: string },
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

/** 拍摄年月：「2025 年 8 月」「August 2025」；只有年份时只写年；没有时间时没有 @param {Site} site @param {Locale} locale @param {string} id */
export function photoDate(site, locale, id) {
  const { date } = site.photo(id);
  if (!date) return undefined;
  const [year, month] = date.split(/[-T]/).map(Number);
  return UI[locale].formatDate(month ? { year, month } : { year });
}

/**
 * 有的几项，每项里的空白（换行、连着的空格）并成一个空格；一项都没有时没有
 * @param {(string | undefined)[]} parts @returns {string[] | undefined}
 */
const items = (parts) => {
  /** @type {string[]} */
  const kept = [];
  for (const x of parts) {
    const t = x?.replace(/\s+/g, ' ').trim();
    if (t) kept.push(t);
  }
  return kept.length ? kept : undefined;
};

/**
 * 拍摄参数两行（见 ShotView）。数字原样写：焦距 24.5 → 「24.5mm」，光圈 8 → 「f/8」。
 * @param {Site} site @param {Locale} locale @param {string} id
 * @returns {ShotView | undefined}
 */
export function photoShot(site, locale, id) {
  const e = site.photo(id).exif;
  if (!e) return undefined;
  const ui = UI[locale];
  const exposure = items([
    e.focalLength ? `${e.focalLength}mm` : undefined,
    e.aperture ? `f/${e.aperture}` : undefined,
    e.shutter ? `${e.shutter}${ui.shutterUnit}` : undefined,
    e.iso ? `ISO ${e.iso}` : undefined,
  ]);
  const gear = items([e.camera, e.lens]);
  if (!exposure && !gear) return undefined;
  return { ...(exposure ? { exposure } : {}), ...(gear ? { gear } : {}) };
}

/**
 * 大图里这张照片的文字（标题、说明、拍摄参数），格子和单张大图页共用。
 * @param {Site} site @param {Locale} locale @param {string} id
 * @returns {PhotoTextView}
 */
export function photoText(site, locale, id) {
  const p = site.photo(id);
  const shot = photoShot(site, locale, id);
  const date = photoDate(site, locale, id);
  return {
    ...(p.title ? { title: pickText(p.title, locale) } : {}),
    ...(date ? { date } : {}),
    ...(p.caption ? { caption: pickParagraphs(p.caption, locale) } : {}),
    ...(shot ? { shot } : {}),
  };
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
 * 最后一档和单张大图页没有标题时的页面标题同一句（`photoInList`；英文 "Photo 7 in Shanghai · Summer Nights"，DESIGN 3.18，组长 2026-12-11）。
 * DESIGN 3.4 的新规则只管照片格子；首图怎么念等 M4 做首页时定。分享卡片的替代文字也用它。
 * 列表名退回了中文时（英文页上系列名没有英文）不放进去，写 "Photo 7 in this series"：一句英文里夹一段中文，
 * alt 和分享卡片的 image:alt 都标不了那一段的 lang（DESIGN 第 8 节第 7 条，组长 2026-12-12）。
 * 图片描述、标题整句退回中文的照旧，带 lang。
 * @param {Site} site @param {Locale} locale @param {string} id
 * @returns {TextView}
 */
export function heroAlt(site, locale, id) {
  const p = site.photo(id);
  const alt = p.alt ? pickText(p.alt, locale) : p.title ? pickText(p.title, locale) : undefined;
  if (alt) return alt;
  const ui = UI[locale];
  const list = contextList(site, locale, id);
  return { text: ui.photoInList(list.title.lang ? ui.thisSeries : list.title.text, list.ids.indexOf(id) + 1) };
}

/**
 * 分享卡片用这张照片（DESIGN 3.18）：母版图名和替代文字（图片描述 → 标题 → 所在列表名 第 N 张，和首图轮播一样）。
 * @param {Site} site @param {Locale} locale @param {string} id
 * @returns {import('./meta.js').ShareImageView}
 */
export function shareImage(site, locale, id) {
  return { file: site.photo(id).file, alt: heroAlt(site, locale, id).text };
}

/**
 * 全站图（DESIGN 3.18）：首页、全部系列、全部照片、关于用首屏轮播的第一张；没有首图时退到精选第一张、第一张照片。
 * 没有照片时没有分享图。
 * @param {Site} site @param {Locale} locale
 * @returns {import('./meta.js').ShareImageView | undefined}
 */
export function siteShareImage(site, locale) {
  const { home, photos } = site.catalog;
  const id = home.hero[0]?.photo ?? home.featured[0] ?? photos[0]?.id;
  return id ? shareImage(site, locale, id) : undefined;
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

/** @param {TextView} title @param {string} href */
const fromView = (title, href) => ({ title, href, last: lastGrapheme(title.text) });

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
  const from = place === 'featured' || place === 'all-photos';
  const main = from && p.mainSeries ? site.series(p.mainSeries) : undefined;
  return {
    ...picture(site, id, { alt: cellAlt(site, locale, id), loading, priority }),
    id,
    key: keyOf.photo(id),
    // 点照片去哪：只在这里定。单张大图页（决定 1）；有脚本时在这一页上打开大图，地址栏换成这个网址（8.2）
    href: routes.photo(id),
    ...photoText(site, locale, id),
    // 「来自 X」：last 是名字的最后一个字，大图里和箭头包在一起（DESIGN 3.11，M3 质检问题 4）
    ...(main ? { from: fromView(pickText(main.title, locale), routes.series(main.id)) } : {}),
    cap: cellCaption(site, locale, id, place),
  };
}
