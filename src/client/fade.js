// @ts-check
/**
 * 图片加载完再淡入（ARCHITECTURE.md 8.2，DESIGN 3.15）。CSS 只在 html.js 时先把图片设成透明，
 * 加载完（或者加载失败）加 .on，用 .6s 淡入；加载前看到的是照片框里的模糊占位图。
 */

export const selector = 'img[data-fade]';

/** @param {HTMLElement} img */
export function mount(img) {
  if (!(img instanceof HTMLImageElement)) return;
  const on = () => img.classList.add('on');
  // complete：已经加载完，或者已经失败了（失败也要显示，不能一直透明）
  if (img.complete) on();
  else {
    img.addEventListener('load', on, { once: true });
    img.addEventListener('error', on, { once: true });
  }
}

// 先接管每张图，再告诉 CSS 淡入脚本在运行（同一个任务里，中间不会画一帧）：global.css 的 4 秒保险只给脚本没运行的页面
for (const el of document.querySelectorAll(selector)) if (el instanceof HTMLElement) mount(el);
document.documentElement.classList.add('fade-on');
