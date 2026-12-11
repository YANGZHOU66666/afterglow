// @ts-check
/**
 * 切换语言时记「看到哪里」（ARCHITECTURE.md 6.5，DESIGN 3.16；原型 v8.js 第 11 段的 where）。
 * 纯函数：输入每一块的位置，输出记哪一块。lang-switch.js 从页面上量位置再调用它。
 */

/**
 * @typedef {object} Block 页面上一个 [data-key] 的位置（相对屏幕，getBoundingClientRect）
 * @property {string} key
 * @property {string} [parent] 它所在大块的 key（最近的带 data-key 的祖先）
 * @property {number} top
 * @property {number} bottom
 * @property {number} left
 * @property {number} right
 */
/** @typedef {{ top: true } | { key: string, y: number, parent?: string, py?: number }} Anchor */

/**
 * 屏幕上最上面那一块：顶栏下面第一个上边露出来的块；没有的话，取盖住顶栏下沿的那一块。
 * 一样高时取文档里靠前的（外面的大块先于里面的小块）。页面在最顶上时记「在最顶上」。
 * @param {Block[]} blocks 按文档顺序
 * @param {{ scrollY: number, barBottom: number, width: number, height: number }} view
 * @returns {Anchor}
 */
export function pickAnchor(blocks, view) {
  if (view.scrollY < 2) return { top: true };
  /** @type {Block | undefined} */
  let best;
  /** @type {Block | undefined} */
  let cover;
  for (const b of blocks) {
    if (b.bottom <= b.top || b.right <= 0 || b.left >= view.width) continue;
    if (b.top >= view.barBottom - 1 && b.top < view.height) {
      if (!best || b.top < best.top) best = b;
    } else if (b.top < view.barBottom && b.bottom > view.barBottom) {
      if (!cover || b.top > cover.top) cover = b;
    }
  }
  const hit = best ?? cover;
  if (!hit) return { top: true };
  const parent = hit.parent === undefined ? undefined : blocks.find((b) => b.key === hit.parent);
  return parent ? { key: hit.key, y: hit.top, parent: parent.key, py: parent.top } : { key: hit.key, y: hit.top };
}
