// @ts-check
/**
 * 首页的系列卡片（ARCHITECTURE.md 8.2、6.5，DESIGN 3.6；原型 v8.js 第 4 段）：电脑上的左右箭头。
 * 卡片都放得下时整组箭头隐藏，滚到头时对应的箭头变灰（disabled）。点一下翻动「屏幕放得下几张整卡」那么远
 *（可视宽度减去 40px 再算），平滑滚动；系统要求减少动态效果时直接跳。
 * 没有脚本时箭头一直隐藏（组件写了 hidden），用手指、触控板横向滑。手机上箭头由 CSS 隐藏。
 * 切换语言时带上横向滑到哪里（page-memory 登记）；到达时由内联的 carousel-dom.js 在第一次显示前设好。
 */
import { carryOnSwitch } from './lib/page-memory.js';

export const selector = '[data-deck]';

/** 算「放得下几张整卡」时从可视宽度里扣掉的宽度 */
export const STEP_MARGIN = 40;
/** 离两头不到这么多像素就算到头 */
const EDGE = 2;

/** @type {WeakSet<Element>} */
const mounted = new WeakSet();

/**
 * 一次翻多远：放得下几张整卡就翻几张，至少一张。
 * @param {number} visible 可视宽度 @param {number} pitch 相邻两张卡片左边的距离（卡片宽 + 间距）
 * @returns {number}
 */
export function deckStep(visible, pitch) {
  return pitch > 0 ? Math.max(1, Math.floor((visible - STEP_MARGIN) / pitch)) * pitch : 0;
}

/** @param {HTMLElement} deck */
export function mount(deck) {
  if (mounted.has(deck)) return;
  const list = deck.querySelector('[data-deck-list]');
  const arrows = deck.querySelector('[data-deck-arrows]');
  const buttons = /** @type {HTMLButtonElement[]} */ ([...deck.querySelectorAll('button[data-step]')]);
  if (!(list instanceof HTMLElement) || !(arrows instanceof HTMLElement)) return;
  mounted.add(deck);
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  const update = () => {
    const max = list.scrollWidth - list.clientWidth;
    arrows.hidden = max <= EDGE;
    for (const b of buttons) b.disabled = Number(b.dataset.step) < 0 ? list.scrollLeft <= EDGE : list.scrollLeft >= max - EDGE;
  };
  /** @param {number} dir */
  const step = (dir) => {
    const cards = [...list.children].filter((c) => c.getClientRects().length);
    if (cards.length < 2) return;
    const pitch = cards[1].getBoundingClientRect().left - cards[0].getBoundingClientRect().left;
    list.scrollBy({ left: dir * deckStep(list.clientWidth, pitch), behavior: still.matches ? 'instant' : 'smooth' });
  };
  for (const b of buttons) b.addEventListener('click', () => step(Number(b.dataset.step) < 0 ? -1 : 1));
  list.addEventListener('scroll', update, { passive: true });
  new ResizeObserver(update).observe(list);
  update();

  carryOnSwitch('deck', () => list.scrollLeft);
}

for (const el of document.querySelectorAll(selector)) if (el instanceof HTMLElement) mount(el);
