// @ts-check
/**
 * 跟着走的「返回」什么时候出现（ARCHITECTURE.md 8.4，DESIGN 3.8，用户 2026-12-11 选丙）。样子和停靠在 PageEnd.astro 的 CSS 里。
 * 看页头那个「返回」（.back-top 里的链接）：它整个滑到顶栏下面 → 给 .page-end 加 .on，胶囊淡入；它露出一点 → 去掉，淡出。
 * 所以两个不会同时看得见（焦点在胶囊上时除外，CSS 的 :focus-within）。页面短、页头那个一直看得见时，胶囊一直不出现。
 * - IntersectionObserver 的上边减去顶栏高（--bar：电脑 64px，手机 56px）；窗口变化跨过断点时顶栏高变了，重新看；
 * - 打开时已经在中间（浏览器后退回到原来的位置、切换语言后停在原处）：一开始就判断一次，该出现就直接出现，不淡入。
 */

export const selector = '[data-page-end]';

/** @type {WeakSet<Element>} */
const mounted = new WeakSet();

/** @param {HTMLElement} end */
export function mount(end) {
  const head = document.querySelector('.back-top a[data-back]');
  if (!head || mounted.has(end)) return;
  mounted.add(end);
  const root = document.documentElement;
  /** 顶栏高（px），从 CSS 变量读，断点只写在 CSS 里 */
  const barHeight = () => parseFloat(getComputedStyle(root).getPropertyValue('--bar')) || 0;
  /** 页头那个整个在顶栏下面（上面）了 @param {DOMRectReadOnly} r @param {number} bar */
  const gone = (r, bar) => r.bottom <= bar;

  // 一开始：不淡入，直接是该有的样子
  if (gone(head.getBoundingClientRect(), barHeight())) {
    end.style.transition = 'none';
    end.classList.add('on');
    void end.offsetWidth;
    end.style.removeProperty('transition');
  }

  /** @type {IntersectionObserver | undefined} */
  let io;
  let bar = -1;
  const watch = () => {
    const now = barHeight();
    if (now === bar) return;
    bar = now;
    io?.disconnect();
    io = new IntersectionObserver(
      ([e]) => end.classList.toggle('on', !e.isIntersecting && gone(e.boundingClientRect, bar)),
      { rootMargin: `-${bar}px 0px 0px 0px`, threshold: 0 },
    );
    io.observe(head);
  };
  watch();
  addEventListener('resize', watch);
}

for (const el of document.querySelectorAll(selector)) if (el instanceof HTMLElement) mount(el);
