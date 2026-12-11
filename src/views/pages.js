// @ts-check
/**
 * 每种页面的视图（ARCHITECTURE.md 2.4、3.5）和全站网址表 allPages。
 * 每个函数形如 (site, locale) → 视图；语言只是参数。
 */
import { toPathParam } from '../core/routes.js';
import { pageSizes, paginateByYear } from '../core/paginate.js';
import { EAGER_COUNT } from '../model/image-presets.js';
import { DEFAULT_LOCALE, LOCALES } from '../i18n/locales.js';
import { hasHan } from '../model/localized.js';
import { UI } from '../i18n/ui.js';
import { heroAlt, photoCell } from './cells.js';
import { seriesCard } from './cards.js';
import { chrome } from './chrome.js';
import { keyOf } from './keys.js';
import { langSwitchView, pageMeta, siteDescription, siteName } from './meta.js';
import { ANCHORS, pagerView } from './pager.js';
import { pickParagraphs, pickText } from './text.js';

/** @typedef {import('./site.js').Site} Site */
/** @typedef {import('../i18n/locales.js').Locale} Locale */
/** @typedef {import('./meta.js').PageMeta} PageMeta */
/** @typedef {import('./cells.js').PhotoCellView} PhotoCellView */
/** @typedef {import('./cards.js').SeriesCardView} SeriesCardView */
/** @typedef {import('./pager.js').PagerView} PagerView */
/** @typedef {import('./chrome.js').ChromeView} ChromeView */
/** @typedef {import('./text.js').TextView} TextView */
/** @typedef {import('./text.js').ParagraphsView} ParagraphsView */

/**
 * @typedef {PageMeta & {
 *   kind: 'home', page: number,
 *   hero: { seriesTitle: TextView, seriesHref: string, photo: PhotoCellView }[],
 *   featured: { cells: PhotoCellView[], pager: PagerView },
 *   series: { cards: SeriesCardView[], allSeries?: { href: string, total: number } },
 * }} HomeView
 */
/** @typedef {PageMeta & { kind: 'series', id: string, heading: TextView, intro?: ParagraphsView, cells: PhotoCellView[] }} SeriesView */
/** @typedef {{ key: string, label: string, total: number, continued: boolean, cells: PhotoCellView[] }} YearGroupView */
/** @typedef {PageMeta & { kind: 'all-photos', page: number, total: number, years: YearGroupView[], pager: PagerView }} AllPhotosView */
/** @typedef {PageMeta & { kind: 'all-series', cards: SeriesCardView[] }} AllSeriesView */
/**
 * 联系方式的账号（DESIGN 3.10）：不翻译，两种语言一样。pieces 之间插 <wbr>，在「@」「.」前面优先折行。
 * 有汉字时（中文昵称）照退回中文的规则，在非中文页上带 lang。
 * @typedef {{ pieces: string[], lang?: string }} HandleView
 */
/**
 * name：链接的读屏名字（aria-label），「名称 + 空格 + 完整账号」。账号里的 <wbr> 会让读屏名字在「@」「.」处断开（质检 M1 问题 5）。
 * 可见文字都在这个名字里（WCAG 2.5.3）。没写账号的不加；名称和账号语言不同时也不加（一个 aria-label 只能标一种语言，内容本身读起来是对的）。
 * @typedef {{ label: TextView, handle?: HandleView, name?: TextView, href: string, key: string }} ContactView
 */
/** @typedef {PageMeta & { kind: 'about', text?: ParagraphsView & { keys: string[] }, contacts: ContactView[] }} AboutView */
/** @typedef {HomeView | SeriesView | AllPhotosView | AllSeriesView | AboutView} PageView */
/** @typedef {{ path: string | undefined, view: PageView, chrome: ChromeView }} PageEntry */
/**
 * @typedef {object} NotFoundVariant 404 上一种语言的一块
 * @property {Locale} locale
 * @property {string} htmlLang
 * @property {string} documentTitle
 * @property {string} appName 加到 iPhone 主屏幕时的默认名字：站名（DESIGN 3.17）
 * @property {string} heading
 * @property {string} message
 * @property {{ href: string, label: string }} home
 * @property {string} hint
 * @property {import('./meta.js').LangSwitchView} [langSwitch] 没有脚本时去另一种语言的首页
 * @property {ChromeView} chrome
 * @property {string} idSuffix 这一块里元素 id 的后缀：中文 ""，英文 "-en"
 * @property {string} regionLabel 这一块的顶栏、页脚的名字（aria-label）：这种语言自己的名字「中文」「English」。
 *   两块的顶栏、页脚是同样的地标，要有不同的名字，读屏才分得开（质检 M1 问题 6）
 */
/** @typedef {{ kind: 'not-found', variants: NotFoundVariant[] }} NotFoundView */

/** 一段文字的第一段，当作描述 @param {{ zh: string[], en?: string[] } | undefined} text @param {Locale} locale */
const firstParagraph = (text, locale) => (text ? (text[locale] ?? text.zh)[0] : undefined);

/**
 * 首页（精选的每一页）。首图轮播每一页都有，结构相同。
 * @param {Site} site @param {Locale} locale
 * @returns {HomeView[]}
 */
export function homePages(site, locale) {
  const ui = UI[locale];
  const routes = site.routes(locale);
  const { home, settings, series } = site.catalog;
  const sizes = pageSizes(home.featured.length, settings.featuredPerPage);
  const hrefs = sizes.map((_, i) => routes.featuredPage(i + 1));
  // 第 1 页：首图第一张优先加载；第 2 页起翻页停在精选，精选的前几张优先，首图第一张不懒加载但不加优先（8.6）
  const heroOf = (/** @type {number} */ n) =>
    home.hero.map((h, i) => ({
      seriesTitle: pickText(site.series(h.series).title, locale),
      seriesHref: routes.series(h.series),
      photo: { ...photoCell(site, locale, h.photo, { loading: i === 0 ? 'eager' : 'lazy', priority: i === 0 && n === 1 }), alt: heroAlt(site, locale, h.photo) },
    }));
  const cards = home.series.map((id) => seriesCard(site, locale, id));
  const allSeries = series.length > home.series.length ? { href: routes.allSeries(), total: series.length } : undefined;
  let start = 0;
  return sizes.map((size, i) => {
    const ids = home.featured.slice(start, start + size);
    start += size;
    const n = i + 1;
    return {
      kind: /** @type {const} */ ('home'),
      page: n,
      ...pageMeta(site, locale, {
        href: (r) => r.featuredPage(n),
        pageName: ui.home,
        isHome: true,
        ...(n > 1 ? { titleName: `${ui.featured} · ${ui.pageOf(n, sizes.length)}` } : {}),
        description: siteDescription(site, locale),
      }),
      hero: heroOf(n),
      featured: {
        cells: ids.map((id, j) =>
          photoCell(site, locale, id, { place: 'featured', loading: n > 1 && j < EAGER_COUNT ? 'eager' : 'lazy', priority: n > 1 && j === 0 }),
        ),
        pager: pagerView(hrefs, n, ANCHORS.featured),
      },
      series: { cards, ...(allSeries ? { allSeries } : {}) },
    };
  });
}

/**
 * @param {Site} site @param {Locale} locale
 * @returns {SeriesView[]}
 */
export function seriesPages(site, locale) {
  return site.catalog.series.map((s) => {
    const heading = pickText(s.title, locale);
    return {
      kind: /** @type {const} */ ('series'),
      id: s.id,
      ...pageMeta(site, locale, {
        href: (r) => r.series(s.id),
        pageName: heading.text,
        description: firstParagraph(s.intro, locale) ?? heading.text,
      }),
      heading,
      ...(s.intro ? { intro: pickParagraphs(s.intro, locale) } : {}),
      cells: s.photos.map((id, i) => photoCell(site, locale, id, { place: { series: s.id }, loading: i < EAGER_COUNT ? 'eager' : 'lazy', priority: i === 0 })),
    };
  });
}

/**
 * 全部照片的顺序：拍摄时间从新到旧；同一时间按全站系列顺序（系列、系列里的位置），只在精选里的排在后面；
 * 没有时间的放在最后一组「时间未知」。
 * @param {Site} site
 * @returns {string[]}
 */
export function allPhotosOrder(site) {
  const { series, home, photos } = site.catalog;
  /** @type {Map<string, [number, number]>} */
  const rank = new Map();
  series.forEach((s, i) => s.photos.forEach((id, j) => rank.has(id) || rank.set(id, [i, j])));
  home.featured.forEach((id, j) => rank.has(id) || rank.set(id, [series.length, j]));
  const r = (/** @type {string} */ id) => rank.get(id) ?? [Infinity, Infinity];
  return [...photos]
    .sort((a, b) => {
      if (a.date !== b.date) {
        if (!a.date) return 1;
        if (!b.date) return -1;
        return a.date < b.date ? 1 : -1;
      }
      const [ra, rb] = [r(a.id), r(b.id)];
      return ra[0] - rb[0] || ra[1] - rb[1];
    })
    .map((p) => p.id);
}

/**
 * @param {Site} site @param {Locale} locale
 * @returns {AllPhotosView[]}
 */
export function allPhotosPages(site, locale) {
  const ui = UI[locale];
  const routes = site.routes(locale);
  const ids = allPhotosOrder(site);
  const yearOf = (/** @type {string} */ id) => site.photo(id).date?.slice(0, 4);
  const items = ids.map((id) => ({ year: yearOf(id), ratio: site.photo(id).width / site.photo(id).height }));
  const sizes = paginateByYear(items, site.catalog.settings.allPhotosPerPage);
  const hrefs = sizes.map((_, i) => routes.allPhotos(i + 1));
  /** @type {Map<string | undefined, number>} */
  const yearTotal = new Map();
  for (const it of items) yearTotal.set(it.year, (yearTotal.get(it.year) ?? 0) + 1);
  let start = 0;
  return sizes.map((size, i) => {
    const pageIds = ids.slice(start, start + size);
    const n = i + 1;
    /** @type {YearGroupView[]} */
    const years = [];
    pageIds.forEach((id, j) => {
      const year = yearOf(id);
      const last = years.at(-1);
      const cell = photoCell(site, locale, id, { place: 'all-photos', loading: j < EAGER_COUNT ? 'eager' : 'lazy', priority: j === 0 });
      if (last && last.key === keyOf.year(year)) last.cells.push(cell);
      else {
        // 这一年从前一页接过来的
        const continued = start + j > 0 && yearOf(ids[start + j - 1]) === year;
        years.push({ key: keyOf.year(year), label: year ?? ui.dateUnknown, total: yearTotal.get(year) ?? 0, continued, cells: [cell] });
      }
    });
    start += size;
    return {
      kind: /** @type {const} */ ('all-photos'),
      page: n,
      total: ids.length,
      ...pageMeta(site, locale, {
        href: (r) => r.allPhotos(n),
        pageName: ui.allPhotos,
        ...(n > 1 ? { titleName: `${ui.allPhotos} · ${ui.pageOf(n, sizes.length)}` } : {}),
        description: ui.allPhotosLede,
      }),
      years,
      pager: pagerView(hrefs, n, ANCHORS.allPhotos),
    };
  });
}

/**
 * @param {Site} site @param {Locale} locale
 * @returns {AllSeriesView}
 */
export function allSeries(site, locale) {
  const ui = UI[locale];
  return {
    kind: 'all-series',
    ...pageMeta(site, locale, { href: (r) => r.allSeries(), pageName: ui.allSeries, description: ui.allSeriesLede }),
    cards: site.catalog.series.map((s, i) => seriesCard(site, locale, s.id, { loading: i < EAGER_COUNT ? 'eager' : 'lazy', priority: i === 0 })),
  };
}

/** 关于正文的每一段带上 key（"about:1"…） @param {ParagraphsView} p */
const withKeys = (p) => ({ ...p, keys: p.paragraphs.map((_, i) => keyOf.block('about', i + 1)) });

/**
 * @param {Site} site @param {Locale} locale
 * @returns {AboutView}
 */
export function about(site, locale) {
  const ui = UI[locale];
  const { text, contacts } = site.catalog.about;
  const routes = site.routes(locale);
  return {
    kind: 'about',
    ...pageMeta(site, locale, { href: (r) => r.about(), pageName: ui.about, description: firstParagraph(text, locale) ?? ui.aboutContact }),
    ...(text ? { text: withKeys(pickParagraphs(text, locale)) } : {}),
    contacts: contacts.map((c, i) => {
      const label = pickText(c.label, locale);
      const handle = c.handle ? handleView(c.handle, locale) : undefined;
      const name = c.handle && handle ? contactName(label, c.handle, handle) : undefined;
      return {
        label,
        ...(handle ? { handle } : {}),
        ...(name ? { name } : {}),
        href: routes.external(c.url),
        key: keyOf.block('contact', i + 1),
      };
    }),
  };
}

/**
 * 联系方式链接的读屏名字（见 ContactView）
 * @param {TextView} label @param {string} handle 完整账号 @param {HandleView} view 账号的视图（带不带 lang）
 * @returns {TextView | undefined}
 */
export function contactName(label, handle, view) {
  if (view.lang && view.lang !== label.lang) return undefined;
  const lang = label.lang ?? view.lang;
  return { text: `${label.text} ${handle}`, ...(lang ? { lang } : {}) };
}

/**
 * @param {string} handle
 * @param {Locale} locale
 * @returns {HandleView}
 */
export function handleView(handle, locale) {
  const pieces = handle.split(/(?=[@.])/);
  return locale !== DEFAULT_LOCALE && hasHan(handle) ? { pieces, lang: LOCALES[DEFAULT_LOCALE].tag } : { pieces };
}

/**
 * 404：每种语言一块，都在 /afterglow/404.html 这一页上（6.4）。
 * @param {Site} site
 * @param {{ year?: number }} [options]
 * @returns {NotFoundView}
 */
export function notFound(site, options = {}) {
  return {
    kind: 'not-found',
    variants: site.locales.map((locale, i) => {
      const ui = UI[locale];
      const langSwitch = langSwitchView(site, locale, (l) => site.routes(l).home());
      return {
        locale,
        htmlLang: LOCALES[locale].tag,
        documentTitle: ui.documentTitle(ui.notFoundTitle, siteName(site, locale)),
        appName: siteName(site, locale),
        heading: ui.notFoundTitle,
        message: ui.notFoundMessage,
        home: { href: site.routes(locale).home(), label: ui.goHome },
        hint: ui.notFoundHint,
        ...(langSwitch ? { langSwitch } : {}),
        chrome: chrome(site, locale, {}, options),
        idSuffix: i === 0 ? '' : `-${locale}`,
        regionLabel: LOCALES[locale].name,
      };
    }),
  };
}

/**
 * 全站网址表：所有语言 × 所有页面。src/pages/[...path].astro 用它生成页面，verify-dist 用它核对。
 * 单张大图页（M3）做好后加进来。
 * @param {Site} site
 * @param {{ year?: number }} [options]
 * @returns {PageEntry[]}
 */
export function allPages(site, options = {}) {
  /** @type {PageEntry[]} */
  const out = [];
  const add = (/** @type {PageView} */ view, /** @type {ChromeView} */ c) => out.push({ path: toPathParam(site.basePath, view.canonical), view, chrome: c });
  for (const locale of site.locales) {
    const plainChrome = chrome(site, locale, {}, options);
    for (const v of homePages(site, locale)) add(v, plainChrome);
    for (const v of seriesPages(site, locale)) add(v, chrome(site, locale, { series: v.id }, options));
    add(allSeries(site, locale), chrome(site, locale, { page: 'all-series' }, options));
    const allPhotosChrome = chrome(site, locale, { page: 'all-photos' }, options);
    for (const v of allPhotosPages(site, locale)) add(v, allPhotosChrome);
    add(about(site, locale), chrome(site, locale, { page: 'about' }, options));
  }
  return out;
}

