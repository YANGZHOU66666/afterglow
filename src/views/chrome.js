// @ts-check
/**
 * 顶栏、目录、页脚（ARCHITECTURE.md 2.4、3.5「目录里的系列」、6.4「文字槽」）。每页都一样，只有「正在看」不同。
 */
import { LOCALES } from '../i18n/locales.js';
import { UI } from '../i18n/ui.js';
import { picture } from './cells.js';
import { pickText } from './text.js';

/** @typedef {import('./site.js').Site} Site */
/** @typedef {import('../i18n/locales.js').Locale} Locale */
/** @typedef {import('../i18n/ui.js').UiStrings} UiStrings */
/** @typedef {import('./text.js').TextView} TextView */
/** @typedef {import('./cells.js').PictureView} PictureView */
/** @typedef {{ text: string, lang: string }} SlotWord */
/**
 * @typedef {object} ChromeView
 * @property {TextView} siteTitle 站名：没有英文时退回中文并带 lang
 * @property {string} homeHref
 * @property {Locale} locale
 * @property {UiStrings} ui 这一页语言的界面文字
 * @property {{ menu: SlotWord[], close: SlotWord[] }} slots 文字槽：所有语言的词叠在一格里撑宽
 * @property {{
 *   series: { id: string, title: TextView, href: string, count: number, thumb: PictureView, current: boolean }[],
 *   allSeries?: { href: string, total: number },
 *   allPhotosHref: string,
 *   aboutHref: string,
 *   currentPage?: 'all-photos' | 'about' | 'all-series',
 *   links: { label: TextView, href: string }[],
 * }} drawer
 * @property {{ links: { label: TextView, href: string }[], year: number }} footer
 */
/** @typedef {{ series?: string, page?: 'all-photos' | 'about' | 'all-series' }} ChromeCurrent */

/**
 * @param {Site} site
 * @param {Locale} locale
 * @param {ChromeCurrent} [current]
 * @param {{ year?: number }} [options] 页脚的年份：构建时的年份
 * @returns {ChromeView}
 */
export function chrome(site, locale, current = {}, { year = new Date().getFullYear() } = {}) {
  const ui = UI[locale];
  const routes = site.routes(locale);
  const { catalog } = site;
  const words = (/** @type {(u: UiStrings) => string[]} */ pickWords) =>
    site.locales.flatMap((l) => pickWords(UI[l]).map((text) => ({ text, lang: LOCALES[l].tag })));
  const links = catalog.links.map((l) => ({ label: pickText(l.label, locale), href: routes.external(l.url) }));
  // 目录列前 X 个系列（配置的顺序）。当前系列排在前 X 个之外时，在它们下面多列一行当前系列，
  // 不挪到前面、不替换第 X 个；这时有 X + 1 行（DESIGN 3.2，M1 质检问题 8）
  const first = catalog.series.slice(0, catalog.settings.drawerSeries);
  const beyond = current.series && !first.some((s) => s.id === current.series) ? catalog.series.find((s) => s.id === current.series) : undefined;
  const shown = beyond ? [...first, beyond] : first;
  return {
    siteTitle: pickText(catalog.site.title, locale),
    homeHref: routes.home(),
    locale,
    ui,
    slots: { menu: words((u) => [u.contents, u.close]), close: words((u) => [u.close]) },
    drawer: {
      series: shown.map((s) => ({
        id: s.id,
        title: pickText(s.title, locale),
        href: routes.series(s.id),
        count: s.photos.length,
        thumb: picture(site, s.cover, { alt: { text: '' } }),
        current: current.series === s.id,
      })),
      // 「查看全部」：系列多于 X 个时才有；不算当前页（它去全部系列页）
      ...(catalog.series.length > first.length ? { allSeries: { href: routes.allSeries(), total: catalog.series.length } } : {}),
      allPhotosHref: routes.allPhotos(),
      aboutHref: routes.about(),
      ...(current.page ? { currentPage: current.page } : {}),
      links,
    },
    footer: { links, year },
  };
}
