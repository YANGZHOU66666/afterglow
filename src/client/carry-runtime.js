// @ts-check
/**
 * 切换语言，到达的这一边（ARCHITECTURE.md 6.5，DESIGN 3.16；原型 v8.js 第 11 段和每页头部的内联脚本）。
 * 不打包：CarryRuntime.astro 剥掉 export、内联进每一页（和等高行同一种做法，8.3）：
 * - <head> 里调用 carryHead：加 js 类；读 lang-switch.js 写的记录，是给这一页的、15 秒以内才算数；
 *   算数时给 <html> 加 carried，留着 <head> 里的 <link rel="expect" blocking="render">，让浏览器等整页读完再第一次显示；
 *   不算数时马上删掉这个 link，普通打开的页面不用等。
 *   这个 link 写在 HTML 里，不由脚本插入（原型 v8 也是这样）：脚本插入的在有的浏览器里可能挡不住第一次显示
 *  （应用内浏览器 Chrome 156 上出过下面的报错；Chrome 158 上两种写法都没出过）。新页面要是在过渡开始前就显示出来，
 *   浏览器只好放弃过渡（「Page already revealed」），那个过渡页面拿不到，控制台报 Uncaught (in promise)。
 *   只给语言切换做跨页过渡：别的跳转在 pageswap（旧页面）、pagereveal（新页面）里跳过。
 *   算数时还把各个行为登记的状态放到 window.__agCarry，首页轮播、系列卡片的内联调用读它（carousel-dom.js）。
 * - <body> 最后、#ag-end 前面调用 window.__agArrive：第一次显示前滚到「同一块离屏幕顶端同样远」的地方。
 * 这里只能有 export function（architecture.test 检查），不能 import。
 */

/**
 * 记录算不算数：是给这一页的，并且是 15 秒以内写的。
 * @param {any} rec @param {string} path @param {number} now
 * @returns {boolean}
 */
export function carryFits(rec, path, now) {
  return !!rec && typeof rec === 'object' && rec.to === path && typeof rec.at === 'number' && now - rec.at >= 0 && now - rec.at < 15000;
}

/**
 * 浏览器放弃的跨页过渡留下的拒绝：页面拿不到那个过渡（例如「Page already revealed」时 pagereveal 早就触发过了），
 * 没法在 promise 上接住，只能在 unhandledrejection 里认出来、不让它进控制台。只认过渡的「放弃」「跳过」，别的错误照常报。
 * @param {any} reason
 * @returns {boolean}
 */
export function isAbandonedTransition(reason) {
  return !!reason && (reason.name === 'InvalidStateError' || reason.name === 'AbortError') && /^Transition was (aborted|skipped)\b/.test(String(reason.message));
}

/**
 * <head> 里调用。
 * @param {any} w window
 * @param {{ key: string, end: string }} o key：sessionStorage 里记录的名字；end：<body> 最后那个空元素的 id
 */
export function carryHead(w, o) {
  const d = w.document;
  const root = d.documentElement;
  root.classList.add('js');
  const read = () => {
    try {
      return JSON.parse(w.sessionStorage.getItem(o.key) || 'null');
    } catch (e) {
      return null;
    }
  };
  const rec = read();
  const ok = carryFits(rec, w.location.pathname, Date.now());
  if (rec) {
    // 用完就删，刷新不再用
    try {
      w.sessionStorage.removeItem(o.key);
    } catch (e) {
      // 删不了也没关系：15 秒后就不算数了
    }
  }
  // <head> 里写好的 <link rel="expect" blocking="render">（CarryRuntime.astro）：语言切换才留着，别的打开方式马上删掉
  const expect = d.querySelector('link[rel="expect"][href="#' + o.end + '"]');
  if (ok) {
    root.classList.add('carried');
    // 各个行为登记的状态（轮播放到第几张、卡片滑到哪里）：首页的内联调用在第一次显示前用（carousel-dom.js）
    w.__agCarry = rec.state && typeof rec.state === 'object' ? rec.state : {};
    w.__agArrive = function () {
      carryArrive(w, rec);
    };
  } else if (expect) {
    expect.remove();
  }
  w.addEventListener('unhandledrejection', function (/** @type {any} */ e) {
    if (isAbandonedTransition(e.reason)) e.preventDefault();
  });
  let first = ok;
  // 跳过过渡时、浏览器自己放弃过渡时（例如页面在后台），过渡的几个 promise 会拒绝：一律接住，免得控制台报错
  const quiet = (/** @type {any} */ v) => {
    for (const p of [v.ready, v.updateCallbackDone, v.finished]) if (p) p.catch(function () {});
  };
  // 新页面：不是语言切换打开的，跳过过渡
  w.addEventListener('pagereveal', function (/** @type {any} */ e) {
    const v = e.viewTransition;
    if (v) {
      quiet(v);
      if (!first) v.skipTransition();
    }
    first = false;
  });
  // 旧页面：不是去语言按钮记下的那个网址，跳过过渡
  w.addEventListener('pageswap', function (/** @type {any} */ e) {
    const v = e.viewTransition;
    if (!v) return;
    quiet(v);
    const entry = e.activation && e.activation.entry;
    let to = '';
    try {
      to = entry && entry.url ? new URL(entry.url).pathname : '';
    } catch (err) {
      to = '';
    }
    if (!to || !carryFits(read(), to, Date.now())) v.skipTransition();
  });
}

/**
 * <body> 最后调用（carryHead 认可了记录才有 window.__agArrive）。
 * @param {any} w window
 * @param {any} rec lang-switch.js 写的记录
 */
export function carryArrive(w, rec) {
  const d = w.document;
  const find = (/** @type {string | undefined} */ key) => {
    if (!key) return null;
    for (const el of d.querySelectorAll('[data-key]')) if (el.getAttribute('data-key') === key && el.getClientRects().length) return el;
    return null;
  };
  const place = () => {
    if (rec.top) {
      w.scrollTo(0, 0);
      return;
    }
    // 先找同一块；新页面上没有（例如关于页两种语言的段数不同）就对齐它所在的大块
    let el = find(rec.key);
    let y = rec.y;
    if (!el) {
      el = find(rec.parent);
      y = rec.py;
    }
    if (!el || typeof y !== 'number') return;
    w.scrollTo(0, w.scrollY + el.getBoundingClientRect().top - y);
  };
  place();
  // 用键盘切换的：焦点放到语言按钮上（不滚动），接着按 Tab 不用从头来
  if (rec.kb) {
    const a = d.querySelector('a[data-lang-switch]');
    if (a) a.focus({ preventScroll: true });
  }
  // 字体、图片晚到引起移动：用户还没动过页面，就再对齐一次
  let moved = false;
  for (const ev of ['wheel', 'touchstart', 'keydown', 'pointerdown']) {
    w.addEventListener(ev, function () {
      moved = true;
    }, { once: true, passive: true });
  }
  const again = () => {
    if (!moved) place();
  };
  if (d.fonts && d.fonts.ready) d.fonts.ready.then(again);
  w.addEventListener('load', again, { once: true });
  w.setTimeout(function () {
    d.documentElement.classList.remove('carried');
  }, 700);
}
