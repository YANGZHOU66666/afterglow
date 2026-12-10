// @ts-check
/**
 * 发布数据 → 查找用的索引（ARCHITECTURE.md 2.4）。和语言无关，不引用 Astro、不读文件。
 * - 构建时：src/data/site-data.js 读 catalog.json、用 import.meta.glob 找到母版图，再调用它；
 * - 测试和 verify-dist 里：resolveImage、resolveImageUrl 返回占位。
 */
import { createRoutes } from '../core/routes.js';
import { LOCALES } from '../i18n/locales.js';

/** @typedef {import('../model/catalog-schema.js').Catalog} Catalog */
/** @typedef {import('../model/catalog-schema.js').CatalogPhoto} CatalogPhoto */
/** @typedef {import('../model/catalog-schema.js').CatalogSeries} CatalogSeries */
/** @typedef {import('../i18n/locales.js').Locale} Locale */
/** @typedef {ReturnType<typeof createRoutes>} Routes */

/**
 * @param {Catalog} catalog
 * @param {{ basePath: string, resolveImage(masterFile: string): unknown, resolveImageUrl(masterFile: string): string }} options
 *   resolveImage：母版图对应的图片对象（交给 <Picture> 出各档）；resolveImageUrl：母版图文件本身的网址
 */
export function createSite(catalog, { basePath, resolveImage, resolveImageUrl }) {
  const photos = new Map(catalog.photos.map((p) => [p.id, p]));
  const series = new Map(catalog.series.map((s) => [s.id, s]));
  /** @type {Map<string, CatalogSeries[]>} */
  const seriesOf = new Map();
  for (const s of catalog.series) for (const id of s.photos) seriesOf.set(id, [...(seriesOf.get(id) ?? []), s]);
  const locales = /** @type {Locale[]} */ (catalog.site.languages);
  const routes = /** @type {Record<Locale, Routes>} */ (Object.fromEntries(locales.map((l) => [l, createRoutes(basePath, l, LOCALES[l].pathPrefix)])));
  /** @type {Map<string, unknown>} */
  const images = new Map();

  /** @param {string} id */
  const photo = (id) => {
    const p = photos.get(id);
    if (!p) throw new Error(`没有照片 ${id}`);
    return p;
  };
  return {
    catalog,
    basePath,
    /** 要生成的语言，第一种是主语言 */
    locales,
    /** @param {Locale} locale */
    routes: (locale) => {
      const r = routes[locale];
      if (!r) throw new Error(`网站没有开 ${locale} 这种语言`);
      return r;
    },
    photo,
    /** @param {string} id */
    series: (id) => {
      const s = series.get(id);
      if (!s) throw new Error(`没有系列 ${id}`);
      return s;
    },
    /** 包含这张照片的所有系列，按全站顺序 @param {string} id */
    seriesOf: (id) => seriesOf.get(id) ?? [],
    /** 母版图对应的图片对象 @param {string} id */
    image: (id) => {
      if (!images.has(id)) images.set(id, resolveImage(photo(id).file));
      return images.get(id);
    },
    /** 母版图文件本身的网址（长边 2400 的 JPEG，元数据已去掉，和格子最大那一档一样大） @param {string} id */
    imageUrl: (id) => resolveImageUrl(photo(id).file),
  };
}

/** @typedef {ReturnType<typeof createSite>} Site */
