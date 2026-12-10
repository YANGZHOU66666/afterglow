// @ts-check
/**
 * 切换语言，离开的这一边（ARCHITECTURE.md 6.5，DESIGN 3.16）：语言按钮还是普通链接，照常跳转；
 * 点的时候在 sessionStorage 里记下要去的网址、屏幕上最上面那一块（data-key）离屏幕顶端多远、是不是用键盘按的，
 * 以及各个行为登记的状态。新页面上的内联脚本（CarryRuntime）在第一次显示前读它、滚到同一块。
 * 按着 Ctrl、Cmd、Shift、Alt 点的（新标签页、新窗口打开）不记。
 */
import { pickAnchor } from './lib/anchor.js';
import { saveCarry } from './lib/page-memory.js';

export const selector = 'a[data-lang-switch]';

/** @type {WeakSet<Element>} */
const mounted = new WeakSet();

/** 页面上每一块的位置，按文档顺序 @returns {import('./lib/anchor.js').Block[]} */
function blocks() {
  /** @type {import('./lib/anchor.js').Block[]} */
  const out = [];
  for (const el of document.querySelectorAll('[data-key]')) {
    if (el.getClientRects().length === 0) continue;
    const r = el.getBoundingClientRect();
    const parent = el.parentElement?.closest('[data-key]')?.getAttribute('data-key') ?? undefined;
    out.push({ key: el.getAttribute('data-key') ?? '', ...(parent ? { parent } : {}), top: r.top, bottom: r.bottom, left: r.left, right: r.right });
  }
  return out;
}

/** 顶栏下沿：顶栏吸在顶上，高度就是 --bar（断点只写在 CSS 里，这里读变量） */
function barBottom() {
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bar')) || 0;
}

/** @param {HTMLElement} a */
export function mount(a) {
  if (!(a instanceof HTMLAnchorElement) || mounted.has(a)) return;
  mounted.add(a);
  a.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const anchor = pickAnchor(blocks(), { scrollY: window.scrollY, barBottom: barBottom(), width: window.innerWidth, height: window.innerHeight });
    saveCarry({ to: new URL(a.href).pathname, at: Date.now(), kb: e.detail === 0, ...anchor });
  });
}

for (const el of document.querySelectorAll(selector)) if (el instanceof HTMLElement) mount(el);
