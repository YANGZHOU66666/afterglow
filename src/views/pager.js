// @ts-check
/**
 * 翻页条（ARCHITECTURE.md 6.1、8.5）。锚点名只写在这里：每个网址都带上它，组件也拿它当那一块的 id。
 */

export const ANCHORS = Object.freeze({ featured: 'featured', allPhotos: 'by-date' });

/** @typedef {{ current: number, total: number, anchor: string, hrefs: string[] }} PagerView */

/**
 * @param {string[]} hrefs 每一页的网址（不带锚点），下标 0 是第 1 页
 * @param {number} current 从 1 数
 * @param {string} anchor
 * @returns {PagerView}
 */
export function pagerView(hrefs, current, anchor) {
  return { current, total: hrefs.length, anchor, hrefs: hrefs.map((h) => `${h}#${anchor}`) };
}
