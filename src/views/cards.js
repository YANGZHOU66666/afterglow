// @ts-check
/**
 * 系列卡片（首页「系列」、全部系列页）。
 */
import { photoCell } from './cells.js';
import { keyOf } from './keys.js';
import { pickParagraphs, pickText } from './text.js';

/** @typedef {import('./site.js').Site} Site */
/** @typedef {import('../i18n/locales.js').Locale} Locale */
/**
 * @typedef {object} SeriesCardView
 * @property {string} id
 * @property {string} key
 * @property {import('./text.js').TextView} title
 * @property {string} href
 * @property {number} count
 * @property {import('./text.js').ParagraphsView} [intro]
 * @property {import('./cells.js').PhotoCellView} cover 封面：替代文字为空（名字就写在卡片上）
 */

/**
 * @param {Site} site @param {Locale} locale @param {string} id
 * @param {{ loading?: 'eager' | 'lazy', priority?: boolean }} [options]
 * @returns {SeriesCardView}
 */
export function seriesCard(site, locale, id, { loading = 'lazy', priority = false } = {}) {
  const s = site.series(id);
  return {
    id,
    key: keyOf.series(id),
    title: pickText(s.title, locale),
    href: site.routes(locale).series(id),
    count: s.photos.length,
    ...(s.intro ? { intro: pickParagraphs(s.intro, locale) } : {}),
    cover: { ...photoCell(site, locale, s.cover, { loading, priority }), alt: { text: '' } },
  };
}

