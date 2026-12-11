// @ts-check
/**
 * 切换语言时认「同一块」用的 key（ARCHITECTURE.md 6.5）。只从和语言无关的东西算出来，两种语言的同一页 key 一样；
 * 组件把它写在 data-key 上。
 * - 照片、系列、年份、第 n 项：由视图算好交给组件（keyOf）；
 * - 固定的块：组件直接写块名（组件不能引用视图），名字只能是 BLOCK_NAMES 里的（tests/views/keys.test.mjs 检查）。
 */

/** 固定的块名（对照原型 v8.js 第 11 段认块的列表 ANCH）。all-series：首页系列卡片最后那张「查看全部」 */
export const BLOCK_NAMES = Object.freeze(
  /** @type {const} */ (['hero', 'head', 'lede', 'featured', 'series', 'all-series', 'by-date', 'pager', 'about', 'contact', 'back', 'foot']),
);

/** @typedef {(typeof BLOCK_NAMES)[number]} BlockName */

export const keyOf = Object.freeze({
  /** "p:<照片 id>" @param {string} id */
  photo: (id) => `p:${id}`,
  /** "s:<系列 id>" @param {string} id */
  series: (id) => `s:${id}`,
  /** "y:2025"；日期不明的那一组是 "y:unknown" @param {string | number | undefined} year */
  year: (year) => `y:${year ?? 'unknown'}`,
  /** 固定的块："head"；块里的第 n 项（从 1 数）："about:3" @param {BlockName} name @param {number} [n] */
  block: (name, n) => (n === undefined ? name : `${name}:${n}`),
});
