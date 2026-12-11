// @ts-check
/**
 * 等高行：量容器宽度，按每格的宽高比排好（ARCHITECTURE.md 8.3，DESIGN 第 4 节；原型 v8.js 第 7 段）。
 * 不打包：RowsRuntime.astro 把 core/justify.js 和这个文件剥掉 export 内联进 <head>，最后调用 installRows(justifyRows, window)。
 * - 每个 [data-rows] 容器后面紧跟一行 __agRows(那个容器)：容器一出现就排好，浏览器第一次绘制时已经是对的；
 * - 有脚本时 <html> 加 rows-on，CSS 让还没排好的容器先不显示（占着位置）；排好、出错都加 data-laid，出错时照片退回 CSS 的排法；
 * - 宽度 ≤720px（tokens.css 的 --rows-js 是 0）：不接手，清掉写过的 flex，用 CSS 的排法；
 * - 宽度变了（ResizeObserver）再排；页面读完时（DOMContentLoaded）把漏了调用、还没排的容器补排；
 * - 构建时的 sizes 按 1.3 H 估（容器的 data-rows）；排出来更高的行，把那几格的 sizes 改成实际的像素宽，
 *   浏览器才挑够大的档位（M2 质检问题 1）。在懒加载开始之前改，懒加载的图不会多下载。
 * 这里只能有 export function（architecture.test 检查），不能 import。
 */

/**
 * 每一格写什么 flex。宽度按百分比给，不用等图片下载；整行少 1px 留给 flex-grow 按比例补齐，
 * 免得小数误差把最后一张挤到下一行。
 * @param {number[]} ratios 每张的宽高比
 * @param {number[]} counts 每一行几张（justifyRows 的结果）
 * @returns {string[]}
 */
export function rowFlex(ratios, counts) {
  const out = [];
  let i = 0;
  for (const k of counts) {
    let sum = 0;
    for (let m = i; m < i + k; m++) sum += ratios[m];
    for (let m = i; m < i + k; m++) {
      const grow = +(ratios[m] * 100).toFixed(3);
      out.push(`${grow} ${grow} calc((100% - ${k - 1} * var(--rows-gap) - 1px) * ${+(ratios[m] / sum).toFixed(6)})`);
    }
    i += k;
  }
  return out;
}

/**
 * 每一格排好后显示多宽（像素），和 rowFlex 一样按比例分（不算那 1px）
 * @param {number[]} ratios @param {number[]} counts @param {number} width 容器宽 @param {number} gap
 * @returns {number[]}
 */
export function rowWidths(ratios, counts, width, gap) {
  const out = [];
  let i = 0;
  for (const k of counts) {
    let sum = 0;
    for (let m = i; m < i + k; m++) sum += ratios[m];
    for (let m = i; m < i + k; m++) out.push(((width - (k - 1) * gap) * ratios[m]) / sum);
    i += k;
  }
  return out;
}

/**
 * 一格里的 <source>、<img> 的 sizes：px 大于 0 时改成这个像素宽（原来的记在 data-sizes），是 0 时改回构建时写的
 * @param {Element} cell @param {number} px
 */
export function fitSizes(cell, px) {
  for (const s of cell.querySelectorAll('source[sizes], img[sizes]')) {
    const was = s.getAttribute('data-sizes');
    if (px > 0) {
      if (was === null) s.setAttribute('data-sizes', s.getAttribute('sizes') || '');
      s.setAttribute('sizes', `${Math.ceil(px)}px`);
    } else if (was !== null) {
      s.setAttribute('sizes', was);
      s.removeAttribute('data-sizes');
    }
  }
}

/**
 * @param {(ratios: number[], options: { width: number, gap: number, targetHeight: number }) => number[]} justify core/justify.js 的 justifyRows
 * @param {any} w window
 */
export function installRows(justify, w) {
  const d = w.document;
  d.documentElement.classList.add('rows-on');
  /** 上一次排的时候容器有多宽 */
  const widths = new WeakMap();
  /** @param {HTMLElement} el */
  const lay = (el) => {
    try {
      const cells = /** @type {HTMLElement[]} */ ([...el.querySelectorAll('[data-cell]')]).filter((c) => !c.hidden);
      const css = w.getComputedStyle(el);
      const width = el.getBoundingClientRect().width;
      widths.set(el, Math.round(width));
      if (css.getPropertyValue('--rows-js').trim() === '0' || !cells.length) {
        el.classList.remove('jr');
        for (const c of cells) {
          c.style.flex = '';
          fitSizes(c, 0);
        }
        return;
      }
      // 基准行高 H 是 clamp(…vw…)，读变量只能读到式子：放一个高度为 H 的隐形元素量出来
      let probe = /** @type {HTMLElement | null} */ (el.querySelector(':scope > .probe'));
      if (!probe) {
        const made = /** @type {HTMLElement} */ (d.createElement('i'));
        made.className = 'probe';
        made.setAttribute('aria-hidden', 'true');
        el.appendChild(made);
        probe = made;
      }
      const ratios = cells.map((c) => parseFloat(c.style.getPropertyValue('--r')));
      const gap = parseFloat(css.columnGap) || 0;
      const h = probe.getBoundingClientRect().height;
      const counts = justify(ratios, { width, gap, targetHeight: h });
      const flex = rowFlex(ratios, counts);
      const px = rowWidths(ratios, counts, width, gap);
      // 构建时估的宽：min(整屏宽, 宽高比 × data-rows × H)，和 image-presets 的 gridSizes 一样；实际更宽才改
      const estimate = parseFloat(el.getAttribute('data-rows') || '') || 0;
      cells.forEach((c, i) => {
        c.style.flex = flex[i];
        fitSizes(c, estimate && px[i] > Math.min(w.innerWidth, ratios[i] * estimate * h) + 1 ? px[i] : 0);
      });
      el.classList.add('jr');
    } finally {
      el.setAttribute('data-laid', '');
    }
  };
  let frame = 0;
  const pending = new Set();
  const later = (/** @type {HTMLElement} */ el) => {
    pending.add(el);
    if (!frame) {
      frame = w.requestAnimationFrame(() => {
        frame = 0;
        for (const p of pending) lay(p);
        pending.clear();
      });
    }
  };
  const watch = w.ResizeObserver
    ? new w.ResizeObserver((/** @type {any[]} */ entries) => {
        for (const e of entries) if (Math.round(e.contentRect.width) !== widths.get(e.target)) later(e.target);
      })
    : null;
  if (!watch) w.addEventListener('resize', () => d.querySelectorAll('[data-rows]').forEach(later));
  w.__agRows = function (/** @type {HTMLElement | null} */ el) {
    if (!el || el.hasAttribute('data-laid')) return;
    lay(el);
    if (watch) watch.observe(el);
  };
  d.addEventListener('DOMContentLoaded', () => {
    d.querySelectorAll('[data-rows]').forEach(w.__agRows);
  });
}
