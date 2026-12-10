// @ts-check
/**
 * 分页规则（ARCHITECTURE.md 2.1、8.5）。只看张数和宽高比、不看屏幕，所以每页的内容在任何设备上都一样。
 * L0 纯算法：不能有任何 import。
 */

/**
 * 收尾规则：最后一页不到 perPage 的三分之一时，并入前一页。全站只在这里写一次。
 * @param {number[]} sizes
 * @param {number} perPage
 * @returns {number[]}
 */
export function mergeShortTail(sizes, perPage) {
  const out = sizes.slice();
  if (out.length > 1 && out[out.length - 1] < perPage / 3) {
    const tail = /** @type {number} */ (out.pop());
    out[out.length - 1] += tail;
  }
  return out;
}

/**
 * 每页几张：每页 perPage 张，最后一页不到三分之一并入前一页。
 * 例如 17 张、每页 8 张 → [8, 9]；0 张 → [0]（空的一页，页面照样要有）。
 * @param {number} total
 * @param {number} perPage
 * @returns {number[]}
 */
export function pageSizes(total, perPage) {
  if (total <= 0) return [0];
  if (!(perPage > 0) || total <= perPage) return [total];
  const sizes = [];
  for (let left = total; left > 0; left -= perPage) sizes.push(Math.min(perPage, left));
  return mergeShortTail(sizes, perPage);
}

/** @typedef {{ year: string | undefined, ratio: number }} YearItem */

/**
 * 按年份分段后再分页：翻页的分界不把一年切出一小截。
 * 分界切在一年中间时，留到下一页的那一截宽高比加起来不到 minRowRatio，就整段留在这一页；
 * 放在这一页的那一截不到 minRowRatio，就整段挪到下一页（排不出一行正常高度的照片）。
 * 最后同样套用 mergeShortTail。算法来自定稿原型 v6。
 * @param {YearItem[]} items 已经排好序（新到旧，没有时间的在最后）
 * @param {number} perPage
 * @param {number} [minRowRatio]
 * @returns {number[]}
 */
export function paginateByYear(items, perPage, minRowRatio = 3.3) {
  const n = items.length;
  if (n === 0) return [0];
  if (!(perPage > 0)) return [n];
  const sum = (/** @type {number} */ a, /** @type {number} */ b) => {
    let t = 0;
    for (let i = a; i < b; i++) t += items[i].ratio;
    return t;
  };
  const sizes = [];
  for (let start = 0; start < n; ) {
    let end = Math.min(start + perPage, n);
    if (end < n && items[end].year === items[end - 1].year) {
      const y = items[end].year;
      let a = end;
      while (a > start && items[a - 1].year === y) a--;
      let b = end;
      while (b < n && items[b].year === y) b++;
      if (sum(end, b) < minRowRatio) end = b;
      else if (a > start && sum(a, end) < minRowRatio) end = a;
    }
    sizes.push(end - start);
    start = end;
  }
  return mergeShortTail(sizes, perPage);
}
