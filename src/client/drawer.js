// @ts-check
/**
 * 目录抽屉（ARCHITECTURE.md 8.2，DESIGN 3.1、3.2；原型 v8.js 第 5 段）。
 * 没有脚本时「目录」是指向 #menu 的链接、「关闭」指向 #_，用 CSS 的 :target 开关；有脚本时升级成按钮：
 * 打开后焦点只在抽屉里循环，Esc、点遮罩、点「关闭」都能关，关上后焦点回到原来的位置；
 * 点抽屉里的链接也关上，然后照常跳转。按钮上的字在「目录」「关闭」之间换，文字槽宽度不变。
 */
import { inertOutside, lockScroll, trapTab, unlockScroll } from './lib/modal.js';

export const selector = '[data-drawer-toggle]';

/** @type {WeakSet<Element>} */
const mounted = new WeakSet();

/** 链接升级成按钮：role="button"，空格键也能按 @param {HTMLElement} el */
function asButton(el) {
  el.setAttribute('role', 'button');
  el.addEventListener('keydown', (e) => {
    if (e.key === ' ') {
      e.preventDefault();
      el.click();
    }
  });
}

/** @param {HTMLElement} toggle */
export function mount(toggle) {
  if (mounted.has(toggle)) return;
  const drawer = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
  if (!drawer || !drawer.matches('[data-drawer]')) return;
  mounted.add(toggle);
  const next = drawer.nextElementSibling;
  const scrim = next && next.matches('[data-drawer-scrim]') ? next : null;
  const close = /** @type {HTMLElement | null} */ (drawer.querySelector('[data-drawer-close]'));
  const label = toggle.querySelector('[data-label]');
  const words = { open: toggle.dataset.labelOpen, closed: toggle.dataset.labelClosed };
  asButton(toggle);
  if (close) asButton(close);
  toggle.setAttribute('aria-expanded', 'false');

  /** @type {Element | null} */
  let before = null;
  /** @type {(() => void) | null} */
  let release = null;
  const isOpen = () => drawer.classList.contains('is-open');

  /** @param {boolean} open @param {boolean} [restore] 关上后把焦点放回去 */
  const set = (open, restore = true) => {
    if (open === isOpen()) return;
    drawer.classList.toggle('is-open', open);
    scrim?.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    const word = open ? words.open : words.closed;
    if (label && word) label.textContent = word;
    if (open) {
      before = document.activeElement;
      release = inertOutside([drawer, scrim]);
      lockScroll();
      setTimeout(() => close?.focus(), 40);
    } else {
      release?.();
      release = null;
      unlockScroll();
      // 回到打开前的位置；打开前焦点不在任何元素上（例如 Safari 点链接不给焦点，是 body），就回到「目录」按钮
      const back = before instanceof HTMLElement && before !== document.body && document.contains(before) ? before : toggle;
      if (restore) back.focus();
    }
  };

  toggle.addEventListener('click', (e) => {
    e.preventDefault();
    set(!isOpen());
  });
  scrim?.addEventListener('click', () => set(false));
  close?.addEventListener('click', (e) => {
    e.preventDefault();
    set(false);
  });
  drawer.addEventListener('click', (e) => {
    const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
    if (a && a !== close) set(false, false);
  });
  document.addEventListener('keydown', (e) => {
    if (!isOpen()) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      set(false);
    } else if (e.key === 'Tab') trapTab(e, drawer);
  });
}

for (const el of document.querySelectorAll(selector)) if (el instanceof HTMLElement) mount(el);
