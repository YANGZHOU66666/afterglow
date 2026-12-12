// @ts-check
/**
 * 和上次发布的比（ARCHITECTURE.md 2.3）：新增、删除、换了图的照片，文字和排序有没有改动。
 * 用于同步结束时的汇总和 release 的提交说明。
 *
 * 只是加了、删了、换了照片文件，不算文字改动（这些已经算在新增、删除、更新里了）：
 * - 只比较两次都有的照片；列表（系列、精选、轮播）里也只比较两次都有的照片之间的先后；
 * - 封面因为加了、删了照片而变（默认用第一张），不算；
 * - 换了图的照片，照片里自带的拍摄参数、拍摄时间跟着变，不算。
 *
 * 对象里字段的先后不算（从 catalog.json 读出来的和新算出来的，字段先后可能不一样，M5 质检 C 轮问题 1）；
 * 数组的先后照旧算：排序改了就是改动。
 */

/** @typedef {import('../../../src/model/catalog-schema.js').Catalog} Catalog */
/** @typedef {import('../../../src/model/catalog-schema.js').CatalogPhoto} CatalogPhoto */

/**
 * 对象的字段按名字排好、数组的先后不动，拿来比：只是字段先后不同的两份，转成的字符串一样
 * @param {unknown} v
 * @returns {unknown}
 */
export function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v === null || typeof v !== 'object') return v;
  return Object.fromEntries(
    Object.keys(v)
      .sort()
      .map((k) => [k, sortKeys(/** @type {Record<string, unknown>} */ (v)[k])]),
  );
}

/** 图片本身的字段：不算文字 */
const IMAGE_FIELDS = new Set(['file', 'width', 'height', 'placeholder', 'color', 'possiblyDamaged', 'sourceHash', 'pipeline']);

/**
 * @param {Catalog | undefined} prev
 * @param {Catalog} next
 */
export function diffCatalog(prev, next) {
  const prevPhotos = new Map((prev?.photos ?? []).map((p) => [p.id, p]));
  const nextPhotos = new Map(next.photos.map((p) => [p.id, p]));
  const added = next.photos.filter((p) => !prevPhotos.has(p.id)).map((p) => p.id);
  const removed = (prev?.photos ?? []).filter((p) => !nextPhotos.has(p.id)).map((p) => p.id);
  const updated = next.photos.filter((p) => prevPhotos.has(p.id) && /** @type {CatalogPhoto} */ (prevPhotos.get(p.id)).sourceHash !== p.sourceHash).map((p) => p.id);
  if (!prev) return { added, removed, updated, textChanged: false };

  const common = new Set(next.photos.filter((p) => prevPhotos.has(p.id)).map((p) => p.id));
  const replaced = new Set(updated);
  const commonSeries = new Set(next.series.map((s) => s.id).filter((id) => prev.series.some((s) => s.id === id)));
  // 封面只在前后两次都是「两次都有的照片」时才比：加在最前面的照片成了默认封面、原来的封面被删了，都不算
  const coverOf = (/** @type {Catalog} */ c, /** @type {string} */ id) => c.series.find((s) => s.id === id)?.cover ?? '';
  const comparableCover = new Set([...commonSeries].filter((id) => common.has(coverOf(prev, id)) && common.has(coverOf(next, id))));
  /** 只留文字和排序 @param {Catalog} c */
  const project = (c) => {
    const keep = (/** @type {string[]} */ ids) => ids.filter((id) => common.has(id));
    return JSON.stringify(sortKeys({
      site: c.site,
      settings: c.settings,
      home: { featured: keep(c.home.featured), series: c.home.series.filter((id) => commonSeries.has(id)), hero: c.home.hero.filter((h) => common.has(h.photo)) },
      series: c.series
        .filter((s) => commonSeries.has(s.id))
        .map((s) => ({ ...s, photos: keep(s.photos), cover: comparableCover.has(s.id) ? s.cover : undefined })),
      photos: c.photos
        .filter((p) => common.has(p.id))
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((p) =>
          Object.fromEntries(
            Object.entries(p).filter(([k]) => !IMAGE_FIELDS.has(k) && !(replaced.has(p.id) && (k === 'exif' || k === 'date'))),
          ),
        ),
      about: c.about,
      links: c.links,
    }));
  };
  return { added, removed, updated, textChanged: project(prev) !== project(next) };
}
