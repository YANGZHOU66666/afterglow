// @ts-check
/**
 * 首图轮播（ARCHITECTURE.md 8.2、6.5，DESIGN 3.3；原型 v8.js 第 3 段）。
 * 每 7 秒换一张，循环。用户按了暂停、键盘焦点在轮播里、标签页不在前台、系统要求减少动态效果时不自动换。
 * 圆点：点了换到那一张；焦点在圆点上时 ← → 切换，Home、End 跳到第一张、最后一张。手机上明显的横向滑动也能切换。
 * 用户自己切换后重新计时，读屏播报「第 n 张，共 M 张：系列名，照片标题」（文字由组件写在每一张的 data-live 上）。
 * 挂载时从页面上读出当前是第几张、是不是暂停（第一次显示前内联的 carousel-dom.js 已经按切换语言带来的状态设好），接着放；
 * 切换语言时要带的状态在 page-memory 登记，lang-switch.js 点的时候收集。
 */
import { heroPlay, heroShow } from './carousel-dom.js';
import { carryOnSwitch } from './lib/page-memory.js';

export const selector = '[data-carousel]';

/** 每张停留多久 */
export const INTERVAL = 7000;
/** 滑动：横向超过这么多像素，而且横向距离大于竖向的 SWIPE_RATIO 倍，才算切换 */
export const SWIPE_MIN = 40;
export const SWIPE_RATIO = 1.5;

/** @type {WeakSet<Element>} */
const mounted = new WeakSet();

/** 这一下滑动算不算切换：-1 往前、1 往后、0 不算 @param {number} dx @param {number} dy @returns {-1 | 0 | 1} */
export function swipeStep(dx, dy) {
  if (Math.abs(dx) <= SWIPE_MIN || Math.abs(dx) <= Math.abs(dy) * SWIPE_RATIO) return 0;
  return dx < 0 ? 1 : -1;
}

/** @param {HTMLElement} hero */
export function mount(hero) {
  if (mounted.has(hero)) return;
  const slides = [...hero.querySelectorAll('[data-slide]')];
  const m = slides.length;
  if (!m) return;
  mounted.add(hero);
  const dots = /** @type {HTMLElement[]} */ ([...hero.querySelectorAll('[data-dot]')]);
  const play = hero.querySelector('[data-play]');
  const live = hero.querySelector('[aria-live]');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let i = Math.max(0, slides.findIndex((s) => s.classList.contains('on')));
  let paused = play ? play.getAttribute('data-state') === 'paused' : true;
  let hold = false;
  /** @type {ReturnType<typeof setInterval> | undefined} */
  let timer;

  /** @param {number} n @param {boolean} announce */
  const show = (n, announce) => {
    i = heroShow(hero, n);
    if (announce && live) live.textContent = slides[i].getAttribute('data-live') ?? '';
  };
  const stop = () => {
    clearInterval(timer);
    timer = undefined;
  };
  const restart = () => {
    stop();
    timer = setInterval(() => show(i + 1, false), INTERVAL);
  };
  const sync = () => {
    const run = !paused && !hold && !document.hidden && m > 1;
    if (run && !timer) restart();
    if (!run && timer) stop();
    heroPlay(hero, paused);
  };
  // 用户自己切换：播报，并重新计时，让这一张完整停留一个周期
  const go = (/** @type {number} */ n) => {
    show(n, true);
    if (timer) restart();
  };

  dots.forEach((dot, n) => {
    dot.addEventListener('click', () => go(n));
    dot.addEventListener('keydown', (e) => {
      /** @type {Record<string, number>} */
      const keys = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: m - 1 };
      if (!(e.key in keys)) return;
      e.preventDefault();
      go(keys[e.key]);
      dots[i]?.focus();
    });
  });
  play?.addEventListener('click', () => {
    paused = !paused;
    sync();
  });
  // 键盘焦点进入轮播时先停下（鼠标点击不算），离开后恢复
  hero.addEventListener('focusin', (e) => {
    if (e.target instanceof Element && e.target.matches(':focus-visible')) {
      hold = true;
      sync();
    }
  });
  hero.addEventListener('focusout', (e) => {
    if (e.relatedTarget instanceof Node && hero.contains(e.relatedTarget)) return;
    hold = false;
    sync();
  });
  document.addEventListener('visibilitychange', sync);
  still.addEventListener('change', () => {
    if (!still.matches) return;
    paused = true;
    sync();
  });

  // 手机：明显的横向滑动才切换；从系列名、圆点、按钮上开始的不算。滑动不会触发点击，不会误进系列
  /** @type {{ x: number, y: number } | null} */
  let start = null;
  hero.addEventListener(
    'touchstart',
    (e) => {
      const on = e.target instanceof Element ? e.target.closest('a, button') : null;
      start = e.touches.length === 1 && !(on && !on.closest('[data-slide]')) ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    },
    { passive: true },
  );
  hero.addEventListener(
    'touchend',
    (e) => {
      if (!start) return;
      const t = e.changedTouches[0];
      const step = swipeStep(t.clientX - start.x, t.clientY - start.y);
      start = null;
      if (step) go(i + step);
    },
    { passive: true },
  );

  carryOnSwitch('carousel', () => ({ i, paused }));
  sync();
}

for (const el of document.querySelectorAll(selector)) if (el instanceof HTMLElement) mount(el);
