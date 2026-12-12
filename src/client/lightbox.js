// @ts-check
/**
 * 单张大图（ARCHITECTURE.md 8.2「大图和后退」、6.2，DESIGN 3.11；原型 v8.js 第 9 段）。
 *
 * 打开：点 [data-lightbox] 里的格子 a[data-cell]（普通左键；按着 Ctrl、Cmd、Shift、Alt 的照常打开单张大图页）。
 * 能切换的是这个范围里看得见的格子（全部照片跨年份连着切）。照片用格子里 <picture> 的各档，sizes 按大图里实际的宽度。
 * 文字都从格子上读（data-title 等），界面文字从外壳上读（Lightbox.astro），脚本里没有一个中文、英文字。
 *
 * 地址栏和后退（8.2）：
 * - 打开时 pushState 到这张照片的网址（/p/<id>/），历史是 [A, A 的大图]；左右切换只 replaceState。
 * - 关闭（「关闭」、Esc、点任意处）：先关上，再 history.back() 回到 [A]。浏览器的后退键一样（popstate 时按地址关上）。
 * - 点「来自 X」（普通左键）：replaceState 把当前这条换回 A 的地址，再 location.replace(X)，历史是 [A, X]，
 *   X 的来源页是 A，所以 X 上的「返回」写 A 的名字。按着 Ctrl、Cmd 等点的不拦截，新标签页打开，大图不动。
 * - 从缓存恢复（pageshow）、前进后退（popstate）：按当前地址校正，是 A 就关着，是某张照片的网址就打开那一张。
 */
import { fitCaption } from './lib/fit-caption.js';
import { announce, readList } from './lib/lightbox-text.js';
import { inertOutside, lockScroll, trapTab, unlockScroll } from './lib/modal.js';
import { SWIPE_CLICK_MS, plainClick, swipeStep } from './lib/swipe.js';

export const selector = '[data-lb]';

/** 整层淡出后再藏起来（比 --t-lb 稍长） */
const HIDE_MS = 260;
/** 宽高比大于它的是全景照片（DESIGN 3.11） */
const PANO = 2;
/**
 * 横屏排法下照片区能上下滚（DESIGN 3.11「手机横屏」「键盘」，r2 质检问题 2）：焦点不在照片区里时，这几个键滚照片区。
 * 一次滚多少：大于 1 的是像素，小于 1 的是照片区高度的几成（和浏览器自己滚页面的步子一样）
 * @type {Record<string, number>}
 */
const SCROLL_KEYS = { ArrowUp: -40, ArrowDown: 40, PageUp: -0.875, PageDown: 0.875, Home: -1e5, End: 1e5 };

/** @type {WeakSet<Element>} */
const mounted = new WeakSet();

/** 网址的路径部分 @param {string} href */
const pathOf = (href) => new URL(href, location.href).pathname;

/** @param {HTMLElement} el @param {string | undefined} lang */
const setLang = (el, lang) => (lang ? el.setAttribute('lang', lang) : el.removeAttribute('lang'));

/** @param {HTMLElement} lb */
export function mount(lb) {
  if (mounted.has(lb)) return;
  mounted.add(lb);
  /** @param {string} sel */
  const q = (sel) => /** @type {HTMLElement} */ (lb.querySelector(sel));
  const main = q('[data-lb-main]');
  const fig = q('[data-lb-fig]');
  const ph = q('[data-lb-ph]');
  const cap = q('[data-lb-cap]');
  const scopeEl = q('[data-lb-scope]');
  const posEl = q('[data-lb-pos]');
  const headEl = q('[data-lb-head]');
  const titleEl = q('[data-lb-title]');
  const captionEl = q('[data-lb-caption]');
  const shotEl = q('[data-lb-shot]');
  const lines = /** @type {HTMLElement[]} */ ([...lb.querySelectorAll('[data-lb-line]')]);
  const metaEl = q('[data-lb-meta]');
  const fromEl = /** @type {HTMLAnchorElement} */ (q('[data-lb-from]'));
  const dateEl = q('[data-lb-date]');
  const live = q('[data-lb-live]');
  const steps = /** @type {HTMLElement[]} */ ([...lb.querySelectorAll('[data-lb-step]')]);
  /** 手机的提示（「左右滑动切换」）：显示着就是手机，打开时不念方向键那句（DESIGN 3.11「打开」，和提示用同一个条件） */
  const swipeHint = lb.querySelector('.lb-hint .sw');
  const text = {
    position: lb.dataset.positionTemplate ?? '{i} / {n}',
    open: lb.dataset.liveOpen ?? '',
    openTouch: lb.dataset.liveOpenTouch ?? lb.dataset.liveOpen ?? '',
    switch: lb.dataset.liveSwitch ?? '',
    sep: lb.dataset.titleSep ?? '',
    from: lb.dataset.fromTemplate ?? '{name}',
  };
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  /** @type {HTMLAnchorElement[]} */
  let cells = [];
  let k = 0;
  /** @type {HTMLAnchorElement | null} */
  let opener = null;
  let y = 0;
  /** @type {'shut' | 'open' | 'closing'} */
  let state = 'shut';
  /** @type {(() => void) | null} */
  let release = null;
  let hideTimer = 0;
  let swipedAt = 0;
  /** 自己调了 history.back()，还没等到 popstate：这一小会儿不再打开 */
  let backing = false;
  /** A 的地址和它原来的 history.state（「来自 X」时换回去） */
  let home = location.href;
  /** @type {unknown} */
  let homeState = null;
  /** 每格的大图 <picture>（预加载过的直接用） @type {WeakMap<Element, HTMLPictureElement>} */
  const pictures = new WeakMap();

  // 有脚本、点格子会打开大图：告诉读屏（DESIGN 3.4），鼠标变放大镜（Lightbox 的样式）
  const allCells = () => /** @type {HTMLAnchorElement[]} */ ([...document.querySelectorAll('[data-lightbox] a[data-cell]')]);
  for (const c of allCells()) c.setAttribute('aria-haspopup', 'dialog');

  /** 地址栏是哪张照片的网址：找那一格 @param {string} path */
  const cellAt = (path) => allCells().find((c) => pathOf(c.href) === path) ?? null;

  /** 照片区能放多大（和样式里 .lb-fig 的宽度一样算），给 sizes 用 @param {number} r */
  const widthFor = (r) => {
    const cs = getComputedStyle(main);
    const w = main.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const h = innerHeight - main.getBoundingClientRect().top - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)
      - parseFloat(getComputedStyle(lb).getPropertyValue('--capH'));
    return Math.max(1, Math.ceil(Math.min(w, h * r)));
  };

  /** @param {HTMLAnchorElement} c */
  const ratioOf = (c) => parseFloat(c.style.getPropertyValue('--r')) || 1.5;

  /**
   * 这一格的大图：复制格子里的 <picture>（同一套各档），不懒加载，sizes 换成大图里的宽度。
   * 建好就开始下载，所以预加载前后两张也用它。
   * @param {HTMLAnchorElement} c
   */
  const pictureOf = (c) => {
    let pic = pictures.get(c);
    const sizes = `${widthFor(ratioOf(c))}px`;
    if (!pic) {
      const src = c.querySelector('picture');
      pic = /** @type {HTMLPictureElement} */ (src ? src.cloneNode(true) : document.createElement('picture'));
      const img = pic.querySelector('img');
      if (img) {
        img.removeAttribute('loading');
        img.removeAttribute('fetchpriority');
        img.removeAttribute('data-fade');
        img.classList.remove('on');
        img.addEventListener('load', () => img.classList.add('on'));
        img.addEventListener('error', () => img.classList.add('on'));
      }
      pictures.set(c, pic);
    }
    for (const el of pic.querySelectorAll('source, img')) if (el.getAttribute('sizes') !== sizes) el.setAttribute('sizes', sizes);
    return pic;
  };

  const fitCap = () => fitCaption(lb, cap);

  /** @param {string} s */
  const say = (s) => {
    live.textContent = '';
    setTimeout(() => {
      live.textContent = s;
    }, 60);
  };

  /**
   * 「来自 {name}」：名字可能是退回中文的系列名，单独带 lang。整句包在一个元素里（链接是 flex，几段散着放会各自隔开）。
   * 名字的最后一个字（构建时算好，格子上的 data-from-last）单独包在 .lb-end 里，箭头是它的 ::after，
   * 名字折成两行时箭头跟着最后一个字，不跑到最右边（DESIGN 3.11，M3 质检问题 4）
   * @param {string} name @param {string | undefined} lang @param {string | undefined} last
   */
  const fromText = (name, lang, last) => {
    const [before, after = ''] = text.from.split('{name}');
    const tail = last && name.endsWith(last) ? last : '';
    const end = Object.assign(document.createElement('span'), { className: 'lb-end', textContent: tail });
    const span = document.createElement('span');
    span.append(name.slice(0, name.length - tail.length), end);
    setLang(span, lang);
    const all = document.createElement('span');
    all.append(before, span, after);
    fromEl.replaceChildren(all);
  };

  /** @param {boolean} speak 切换后读出第几张 */
  const render = (speak) => {
    const c = cells[k];
    const r = ratioOf(c);
    fig.style.setProperty('--r', String(r));
    fig.classList.toggle('pano', r > PANO);
    const box = c.querySelector('.ph');
    const placeholder = box instanceof HTMLElement ? box.style.getPropertyValue('--ph-img') : '';
    if (placeholder) ph.style.setProperty('--ph-img', placeholder);
    else ph.style.removeProperty('--ph-img');

    // 标题行：标题和拍摄年月（从哪里打开都有）；两样都没有时整行不出现，说明也不留上边距（DESIGN 3.11）
    const title = c.dataset.title;
    titleEl.textContent = title ?? '';
    titleEl.hidden = !title;
    setLang(titleEl, c.dataset.titleLang);
    const date = c.dataset.date;
    dateEl.textContent = date ?? '';
    dateEl.hidden = !date;
    headEl.hidden = !title && !date;
    const paragraphs = readList(c.dataset.caption);
    captionEl.replaceChildren(...paragraphs.map((p) => Object.assign(document.createElement('span'), { textContent: p })));
    captionEl.hidden = paragraphs.length === 0;
    setLang(captionEl, c.dataset.captionLang);
    // 拍摄参数：缺的项没有元素；一行全缺这一行藏起来；两行都缺整块藏起来（DESIGN 3.11）
    [readList(c.dataset.exposure), readList(c.dataset.gear)].forEach((parts, i) => {
      const line = lines[i];
      if (!line) return;
      line.replaceChildren(...parts.map((p) => Object.assign(document.createElement('span'), { textContent: p })));
      line.hidden = parts.length === 0;
    });
    shotEl.hidden = lines.every((l) => l.hidden);
    // 「来自」单独一行，只在精选和全部照片里；没有时这一行整个不出现
    const fromHref = c.dataset.fromHref;
    const fromTitle = c.dataset.fromTitle;
    metaEl.hidden = !(fromHref && fromTitle);
    if (fromHref && fromTitle) {
      fromEl.href = fromHref;
      fromText(fromTitle, c.dataset.fromLang, c.dataset.fromLast);
    }

    posEl.textContent = text.position.replace('{i}', String(k + 1)).replace('{n}', String(cells.length));
    steps.forEach((b) => b.setAttribute('aria-disabled', String(k + Number(b.dataset.lbStep) < 0 || k + Number(b.dataset.lbStep) >= cells.length)));

    // 手机横屏时照片区自己上下滚：换张时滚回顶上，新照片从头显示（DESIGN 3.11「手机横屏」）
    main.scrollTop = 0;
    fitCap();
    const pic = pictureOf(c);
    const img = pic.querySelector('img');
    if (img && img.complete && img.naturalWidth) img.classList.add('on');
    if (ph.firstElementChild !== pic) ph.replaceChildren(pic);
    for (const m of [k - 1, k + 1]) if (cells[m]) pictureOf(cells[m]);
    if (speak) say(announce(text.switch, k + 1, cells.length, text.sep, title, c.dataset.titleLang));
  };

  /** @param {number} dir */
  const go = (dir) => {
    const n = k + dir;
    if (state !== 'open' || n < 0 || n >= cells.length) return;
    k = n;
    history.replaceState(history.state, '', cells[k].href);
    render(true);
  };

  /**
   * @param {HTMLAnchorElement} cell
   * @param {boolean} push 点格子打开的：加一条历史记录；按地址校正时（popstate、pageshow）不加
   */
  const open = (cell, push) => {
    const scope = cell.closest('[data-lightbox]');
    if (!(scope instanceof HTMLElement)) return;
    const list = /** @type {HTMLAnchorElement[]} */ ([...scope.querySelectorAll('a[data-cell]')]).filter((c) => c.getClientRects().length > 0);
    cells = list.includes(cell) ? list : [cell];
    k = cells.indexOf(cell);
    if (push) {
      home = location.href;
      homeState = history.state;
      history.pushState({ lightbox: true, home }, '', cell.href);
    } else {
      // 按地址打开的：A 的地址在打开时记进了这一条记录；万一没有，用这一页的规范网址（只取路径，规范网址是正式网站的域名）
      const s = history.state;
      const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href');
      home = s && typeof s === 'object' && typeof s.home === 'string' ? s.home : canonical ? new URL(canonical, location.href).pathname : home;
      homeState = null;
    }
    scopeEl.textContent = scope.dataset.lightbox ?? '';
    setLang(scopeEl, scope.dataset.lightboxLang);
    if (state === 'open') {
      render(true);
      return;
    }
    opener = cell;
    y = scrollY;
    clearTimeout(hideTimer);
    if (state === 'shut') {
      release = inertOutside([lb]);
      lockScroll();
    }
    lb.hidden = false;
    state = 'open';
    render(false);
    requestAnimationFrame(() => requestAnimationFrame(() => lb.classList.add('is-open')));
    lb.focus();
    const touch = swipeHint instanceof HTMLElement && getComputedStyle(swipeHint).display !== 'none';
    say(announce(touch ? text.openTouch : text.open, k + 1, cells.length, text.sep, cells[k].dataset.title, cells[k].dataset.titleLang));
  };

  /**
   * @param {boolean} fromHistory 浏览器已经回到 A 了（popstate、pageshow），不用再后退
   * @param {boolean} [instant] 不淡出，直接藏起来（从缓存恢复的页面，一出现就该是关着的）
   */
  const shut = (fromHistory, instant = false) => {
    if (state !== 'open') return;
    state = 'closing';
    lb.classList.remove('is-open');
    release?.();
    release = null;
    unlockScroll();
    scrollTo(0, y);
    // 焦点回到点开的那一格（中间翻到别的照片也一样），页面不跳
    opener?.focus({ preventScroll: true });
    const done = () => {
      lb.hidden = true;
      state = 'shut';
    };
    if (instant || still.matches) done();
    else hideTimer = window.setTimeout(done, HIDE_MS);
    if (fromHistory) return;
    const s = history.state;
    if (s && typeof s === 'object' && s.lightbox) {
      backing = true;
      history.back();
    } else history.replaceState(homeState, '', home);
  };

  /** 按地址栏校正：是某张照片的网址就打开（或者换到）那一张，不是就关上 @param {boolean} instant */
  const sync = (instant) => {
    const cell = cellAt(location.pathname);
    if (!cell) {
      shut(true, instant);
      return;
    }
    if (state === 'open' && cells.includes(cell)) {
      if (cells[k] !== cell) {
        k = cells.indexOf(cell);
        render(true);
      }
      return;
    }
    if (state === 'closing') {
      // 正在淡出时又回到了大图：当它已经关上，重新打开
      clearTimeout(hideTimer);
      state = 'shut';
    }
    open(cell, false);
  };

  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || !plainClick(e)) return;
    const cell = e.target instanceof Element ? e.target.closest('[data-lightbox] a[data-cell]') : null;
    if (!(cell instanceof HTMLAnchorElement)) return;
    e.preventDefault();
    if (backing || state === 'open') return;
    open(cell, true);
  });

  // 点任意处都关上：照片、空白、文字都算；只有左右按钮和「来自」链接例外。刚滑动过的不算
  lb.addEventListener('click', (e) => {
    if (state !== 'open' || Date.now() - swipedAt < SWIPE_CLICK_MS) return;
    const t = e.target instanceof Element ? e.target : null;
    const step = t?.closest('[data-lb-step]');
    if (step instanceof HTMLElement) {
      go(Number(step.dataset.lbStep));
      return;
    }
    if (t?.closest('a[href]')) return;
    shut(false);
  });

  // 「来自 X」：普通左键时把这一条换回 A 的地址再跳，历史是 [A, X]；按着 Ctrl、Cmd 等点的照常在新标签页打开
  fromEl.addEventListener('click', (e) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    history.replaceState(homeState, '', home);
    location.replace(fromEl.href);
  });

  document.addEventListener('keydown', (e) => {
    if (state !== 'open') return;
    if (e.key === 'Escape') {
      e.preventDefault();
      shut(false);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      go(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      go(1);
    } else if (e.key === 'Tab') trapTab(e, lb);
    else if (SCROLL_KEYS[e.key] && !main.contains(/** @type {Node} */ (e.target))) {
      // 焦点在照片区里（「来自」链接）时浏览器自己会滚，不管；别的排法下照片区不能滚，滚了也不动
      e.preventDefault();
      const d = SCROLL_KEYS[e.key];
      main.scrollBy(0, d % 1 ? d * main.clientHeight : d);
    }
  });

  // 手机：左右滑动切换
  /** @type {{ x: number, y: number } | null} */
  let start = null;
  lb.addEventListener('touchstart', (e) => {
    start = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }, { passive: true });
  lb.addEventListener('touchend', (e) => {
    if (!start) return;
    const t = e.changedTouches[0];
    const step = swipeStep(t.clientX - start.x, t.clientY - start.y);
    start = null;
    if (step === 0) return;
    swipedAt = Date.now();
    go(step);
  }, { passive: true });

  addEventListener('resize', () => {
    if (state !== 'open') return;
    fitCap();
    pictureOf(cells[k]);
  });
  addEventListener('popstate', () => {
    backing = false;
    sync(false);
  });
  addEventListener('pageshow', (e) => {
    if (e.persisted) sync(true);
  });
}

for (const el of document.querySelectorAll(selector)) if (el instanceof HTMLElement) mount(el);
