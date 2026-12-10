// @ts-check
/**
 * 判断两次同步之间「文字有没有改动」：用户改了标题、说明、精选、排序、封面这些。
 *
 * 只是加了、删了、换了照片文件，不算文字改动（这些已经算在新增、删除、更新里了）：
 * - 只比较两次都有的系列和照片；
 * - 照片顺序只比较两次都有的照片之间的先后；
 * - 封面两次都是「第一张」（默认封面）时，第一张变了不算；原来的封面被删了也不算；
 * - 换了照片文件时，照片里自带的拍摄参数跟着变，不算。
 */

/** @typedef {import('../../src/lib/content-model.mjs').Gallery} Gallery */

/** 只保留两边都有的，按各自的先后排。 @param {string[]} order @param {Set<string>} keep */
const common = (order, keep) => order.filter((id) => keep.has(id)).join('\n');

/**
 * @param {Gallery} prev
 * @param {Gallery} next
 * @param {Set<string>} [replaced] 这次换了文件的照片（source），它们的拍摄参数不比较
 */
export function textChangedBetween(prev, next, replaced = new Set()) {
  if (prev.site.title !== next.site.title || prev.site.body !== next.site.body) return true;

  const prevIds = new Set(prev.series.map((s) => s.id));
  const nextIds = new Set(next.series.map((s) => s.id));
  if (common(prev.series.map((s) => s.id), nextIds) !== common(next.series.map((s) => s.id), prevIds)) return true;

  const prevSeries = new Map(prev.series.map((s) => [s.id, s]));
  for (const s of next.series) {
    const old = prevSeries.get(s.id);
    if (!old) continue;
    if (old.title !== s.title || old.body !== s.body) return true;

    const oldPhotoIds = new Set(old.photos.map((p) => p.id));
    const newPhotoIds = new Set(s.photos.map((p) => p.id));
    if (common(old.photos.map((p) => p.id), newPhotoIds) !== common(s.photos.map((p) => p.id), oldPhotoIds)) return true;

    const oldDefault = old.cover === old.photos[0]?.id;
    const newDefault = s.cover === s.photos[0]?.id;
    if (old.cover !== s.cover && newPhotoIds.has(old.cover) && !(oldDefault && newDefault)) return true;

    const oldPhotos = new Map(old.photos.map((p) => [p.source, p]));
    for (const p of s.photos) {
      const o = oldPhotos.get(p.source);
      if (!o) continue;
      if (o.title !== p.title || o.alt !== p.alt || o.featured !== p.featured || o.body !== p.body) return true;
      if (!replaced.has(p.source) && JSON.stringify(o.exif ?? {}) !== JSON.stringify(p.exif ?? {})) return true;
    }
  }
  return false;
}
