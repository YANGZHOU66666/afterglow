// @ts-check
/**
 * 切换语言时认「同一块」用的 key（ARCHITECTURE.md 6.5）。只从和语言无关的东西算出来，两种语言的同一页 key 一样；
 * 组件把它写在 data-key 上。块名只写在这里。
 */

/** @typedef {'hero' | 'head' | 'lede' | 'featured' | 'series' | 'by-date' | 'pager' | 'about' | 'contact' | 'foot' | 'not-found'} BlockName */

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
