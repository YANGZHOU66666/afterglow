// @ts-check
/**
 * 首页第一次显示前要做完的事（ARCHITECTURE.md 6.5，DESIGN 3.1、3.3、3.6、3.16；原型 v8.js 第 2、3、11 段）：
 * - 首图轮播显示第几张、暂停按钮的状态（切换语言带过来的，或者系统要求减少动态效果时默认暂停）；
 * - 顶栏压在首图上时透明（.over），滚过首图变回玻璃；
 * - 系列卡片横向滑到切换前的位置。
 * 不打包：HomeRuntime.astro 剥掉 export 内联进 <head>，调用 installHome(window)；HeroCarousel、SeriesDeck 在容器后面各放一行调用
 *（和等高行一样）。切换语言带过来的状态由 carry-runtime.js 放在 window.__agCarry。
 * carousel.js 也用 heroShow、heroPlay（打包时引入）：「显示第几张」只写在这里一处。
 * 这里只能有 export function（architecture.test 检查），不能 import。
 */

/**
 * 显示第 n 张（从 0 数，超出范围绕回）：幻灯片、圆点、左下角的系列名和标题一起换。
 * @param {any} hero [data-carousel] @param {number} n
 * @returns {number} 实际显示的是第几张
 */
export function heroShow(hero, n) {
  const slides = hero.querySelectorAll('[data-slide]');
  const m = slides.length;
  if (!m) return 0;
  const k = ((Math.floor(n) % m) + m) % m;
  const dots = hero.querySelectorAll('[data-dot]');
  const names = hero.querySelectorAll('[data-now]');
  for (let j = 0; j < m; j++) {
    slides[j].classList.toggle('on', j === k);
    if (dots[j]) dots[j].setAttribute('aria-current', j === k ? 'true' : 'false');
    if (names[j]) names[j].hidden = j !== k;
  }
  return k;
}

/**
 * 暂停 / 播放按钮的样子和名字（名字由组件按页面语言写在按钮上）。
 * @param {any} hero @param {boolean} paused
 */
export function heroPlay(hero, paused) {
  const b = hero.querySelector('[data-play]');
  if (!b) return;
  b.setAttribute('data-state', paused ? 'paused' : 'playing');
  const label = paused ? b.getAttribute('data-label-play') : b.getAttribute('data-label-pause');
  b.setAttribute('aria-label', label || '');
}

/**
 * 顶栏压在首图上时透明，滚过首图后变回玻璃（DESIGN 3.1）。
 * 打开页面时定下来的那一次不要变色过渡：量位置会先算一次样式（玻璃），再加 over 就成了一次 .4 秒的过渡。
 * 第 2 页起打开时浏览器会滚到 #featured（可能在第一次显示之后、load 前后才滚），那时已经不在首图上了：
 * 所以 load 以后再画一帧之前，位置变了都直接定下来，不跑过渡；之后滚动才有过渡。
 * @param {any} w window @param {any} hero
 */
export function topOver(w, hero) {
  const bar = w.document.querySelector('[data-top]');
  if (!bar) return;
  const update = function () {
    bar.classList.toggle('over', hero.getBoundingClientRect().bottom > bar.getBoundingClientRect().bottom + 1);
  };
  const settle = function () {
    bar.style.transition = 'none';
    update();
    bar.getBoundingClientRect();
    bar.style.transition = '';
  };
  let quiet = true;
  const moved = function () {
    if (quiet) settle();
    else update();
  };
  const wake = function () {
    w.requestAnimationFrame(function () {
      settle();
      quiet = false;
    });
  };
  settle();
  w.requestAnimationFrame(settle);
  if (w.document.readyState === 'complete') wake();
  else w.addEventListener('load', wake, { once: true });
  w.addEventListener('scroll', moved, { passive: true });
  w.addEventListener('resize', moved);
}

/**
 * HeroCarousel 后面那一行调用：接着放切换语言前的那一张，播放还是暂停照切换前按钮的状态；
 * 系统要求减少动态效果时只决定默认（没有带过来的状态时）暂停：用户自己点了播放的，切换后接着放（M4 质检问题 4）。
 * @param {any} w window @param {any} hero
 */
export function heroArrive(w, hero) {
  const carried = w.__agCarry && w.__agCarry.carousel;
  const still = !!(w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches);
  let paused = still;
  if (carried && typeof carried === 'object') {
    if (typeof carried.i === 'number') heroShow(hero, carried.i);
    if (typeof carried.paused === 'boolean') paused = carried.paused;
  }
  heroPlay(hero, paused);
  topOver(w, hero);
}

/**
 * SeriesDeck 后面那一行调用：卡片横向滑到切换语言前的位置。
 * @param {any} w window @param {any} list 卡片列表
 */
export function deckArrive(w, list) {
  const x = w.__agCarry && w.__agCarry.deck;
  if (typeof x === 'number' && x > 0) list.scrollLeft = x;
}

/**
 * <head> 里调用：登记两行调用要用的函数。
 * @param {any} w window
 */
export function installHome(w) {
  w.__agHero = function (/** @type {any} */ hero) {
    heroArrive(w, hero);
  };
  w.__agDeck = function (/** @type {any} */ list) {
    deckArrive(w, list);
  };
}
