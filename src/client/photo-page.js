// @ts-check
/**
 * 单张大图页（决定 1，ARCHITECTURE.md 6.2、8.2，DESIGN 3.11）：和页面上打开的大图一样操作。
 * 没有脚本时：上一张、下一张、「关闭」都是普通链接，「关闭」去所在列表。有脚本时再加上：
 * - ← →、手机左右滑动、点上一张下一张：去前后一张，location.replace，不加历史记录（和大图里切换一样，后退不会一张一张退）；
 * - Esc、点任意处（链接、到头变灰的按钮以外）、「关闭」：从本站来的就后退回上一页，否则照「关闭」链接去所在列表。
 *   「从本站来的」和「返回」一样（DESIGN 3.8，lib/back-target.js：同源的来源页，历史多于一条，刚切换了语言的不算，
 *   来源页是这一页自己的不算；来源页用 page-memory 的 pageReferrer，网站自己重载时用正常打开时记下的），
 *   另外两种也算：这一条记录是页面上的大图开着时留下的（大图开着时刷新了，lightbox.js 的 pushState）；
 *   从上一张、下一张换过来的，用那一页的结果（换过来时来源页是上一张，lib/page-memory.js 带过来）；
 * - 说明太高时照片缩小（lib/fit-caption.js）；
 * - 后退、前进到了别的网址却还是这一页（popstate）：重新读那个网址。大图开着时刷新，刷新出来的这一页和前面 A 那一条记录
 *   算同一个文档（pushState 加的记录共用文档，刷新换掉的是这个共用的文档），所以从这里后退到 A 只换地址、不换内容。
 */
import { backTarget } from './lib/back-target.js';
import { fitCaption } from './lib/fit-caption.js';
import { pageReferrer, passClose, recallPage, takeClose } from './lib/page-memory.js';
import { SWIPE_CLICK_MS, plainClick, swipeStep } from './lib/swipe.js';

export const selector = '[data-photo-page]';

/** @type {WeakSet<Element>} */
const mounted = new WeakSet();

/** 这一条历史记录是页面上的大图加的（lightbox.js 的 pushState） */
const fromLightbox = () => {
  const s = history.state;
  return Boolean(s && typeof s === 'object' && s.lightbox);
};

/** @param {HTMLElement} page */
export function mount(page) {
  if (mounted.has(page)) return;
  mounted.add(page);
  const cap = page.querySelector('[data-photo-cap]');
  const close = page.querySelector('a[data-photo-close]');
  /** @param {number} dir */
  const stepLink = (dir) => page.querySelector(`a[data-photo-step="${dir}"]`);

  // 「关闭」后退还是去所在列表：打开时定下来
  const root = document.documentElement;
  const carried = takeClose(document.referrer);
  const back = fromLightbox() || (carried ?? backTarget({
    referrer: pageReferrer(location.href, document.referrer),
    here: location.href,
    historyLength: history.length,
    home: page.dataset.photoHome ?? '/',
    alternates: [...document.querySelectorAll('link[rel="alternate"][hreflang]')]
      .filter((l) => l instanceof HTMLLinkElement && l.hreflang !== root.lang && l.hreflang !== 'x-default')
      .map((l) => /** @type {HTMLLinkElement} */ (l).href),
    lang: root.lang,
    recall: recallPage,
  }).back);

  const fit = () => {
    if (cap instanceof HTMLElement) fitCaption(page, cap);
  };
  fit();
  addEventListener('resize', fit);
  const here = location.pathname;
  addEventListener('popstate', () => {
    if (location.pathname !== here) location.reload();
  });
  document.fonts?.ready.then(fit);

  const leave = () => {
    if (back) history.back();
    else if (close instanceof HTMLAnchorElement) location.assign(close.href);
  };
  /** @param {number} dir */
  const go = (dir) => {
    const a = stepLink(dir);
    if (!(a instanceof HTMLAnchorElement) || !a.href) return;
    passClose(location.href, back);
    location.replace(a.href);
  };

  let swipedAt = 0;
  page.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target : null;
    const a = t?.closest('a[href]');
    if (a) {
      if (!plainClick(e)) return;
      if (a === close && back) {
        e.preventDefault();
        history.back();
      } else if (a instanceof HTMLElement && a.dataset.photoStep) {
        e.preventDefault();
        go(Number(a.dataset.photoStep));
      }
      return;
    }
    // 到头变灰的上一张、下一张（不带 href 的 a）点了没反应，不算「点任意处」
    if (Date.now() - swipedAt < SWIPE_CLICK_MS || t?.closest('button, [aria-disabled="true"]')) return;
    leave();
  });
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') leave();
    else if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'ArrowRight') go(1);
  });

  /** @type {{ x: number, y: number } | null} */
  let start = null;
  page.addEventListener('touchstart', (e) => {
    start = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }, { passive: true });
  page.addEventListener('touchend', (e) => {
    if (!start) return;
    const t = e.changedTouches[0];
    const step = swipeStep(t.clientX - start.x, t.clientY - start.y);
    start = null;
    if (step === 0) return;
    swipedAt = Date.now();
    go(step);
  }, { passive: true });
}

for (const el of document.querySelectorAll(selector)) if (el instanceof HTMLElement) mount(el);
