// @ts-check
/**
 * 翻页条（ARCHITECTURE.md 6.1、8.5，DESIGN 3.12）。锚点名只写在这里：每个网址都带上它，组件也拿它当那一块的 id。
 */

export const ANCHORS = Object.freeze({ featured: 'featured', allPhotos: 'by-date' });

/** 超过这么多页时，页码只列第一页、最后一页、当前页和它前后各一页，中间断开的地方写「…」 */
export const PAGER_FULL = 7;

/** @typedef {{ n: number, href: string, current: boolean } | { gap: true }} PagerItem */
/**
 * @typedef {object} PagerView
 * @property {number} current 从 1 数
 * @property {number} total
 * @property {string} anchor
 * @property {string[]} hrefs 每一页的网址（已带锚点），下标 0 是第 1 页
 * @property {string} [prev] 上一页（第一页没有）
 * @property {string} [next] 下一页（最后一页没有）
 * @property {PagerItem[]} items 页码列表
 */

/**
 * @param {string[]} hrefs 每一页的网址（不带锚点），下标 0 是第 1 页
 * @param {number} current 从 1 数
 * @param {string} anchor
 * @returns {PagerView}
 */
export function pagerView(hrefs, current, anchor) {
  const linked = hrefs.map((h) => `${h}#${anchor}`);
  const total = linked.length;
  return {
    current,
    total,
    anchor,
    hrefs: linked,
    ...(current > 1 ? { prev: linked[current - 2] } : {}),
    ...(current < total ? { next: linked[current] } : {}),
    items: pageNumbers(current, total).map((n) => (n === 0 ? { gap: /** @type {const} */ (true) } : { n, href: linked[n - 1], current: n === current })),
  };
}

/**
 * 要列出的页码；0 是「…」
 * @param {number} current @param {number} total
 * @returns {number[]}
 */
export function pageNumbers(current, total) {
  const all = Array.from({ length: total }, (_, i) => i + 1);
  if (total <= PAGER_FULL) return all;
  const keep = all.filter((n) => n === 1 || n === total || Math.abs(n - current) <= 1);
  /** @type {number[]} */
  const out = [];
  for (const n of keep) {
    const last = out.at(-1);
    if (last !== undefined && n - last > 1) out.push(0);
    out.push(n);
  }
  return out;
}
