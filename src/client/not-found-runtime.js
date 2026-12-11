// @ts-check
/**
 * 404 的内联脚本（ARCHITECTURE.md 6.4、6.5，DESIGN 3.14、3.16）。不打包：NotFoundPage 剥掉 export、内联进页面。
 * 页面上每种语言一块（[data-nf-block]，各带 lang）；CSS 只显示和 <html lang> 一样的那一块。
 * - <head> 里调用 nfHead：按网址定是哪种语言（/afterglow/en/ 下面是英文），改 <html lang>，第一次显示前就只有一块；
 * - <body> 最后调用 window.__agNf：标题换成这种语言的；语言按钮（[data-nf-swap]）不跳转，原地换成另一种语言的那一块，
 *   支持同一页过渡的浏览器用 .25s 交叉淡入（减少动态效果时直接换），焦点放到新那一块的语言按钮上。
 * 没有脚本时两块都显示，语言按钮是去另一种语言首页的普通链接。
 * 这里只能有 export function（architecture.test 检查），不能 import。
 */

/**
 * 网址属于哪种语言：取首页地址是它前缀的里面最长的那个；都不是就取第一种。
 * @param {string} path
 * @param {{ home: string, lang: string }[]} variants
 * @returns {string}
 */
export function nfLangOf(path, variants) {
  let best = variants[0];
  for (const v of variants) if (path.indexOf(v.home) === 0 && v.home.length > best.home.length) best = v;
  return best.lang;
}

/**
 * <head> 里调用。
 * @param {any} w window
 * @param {{ home: string, lang: string }[]} variants
 */
export function nfHead(w, variants) {
  w.document.documentElement.lang = nfLangOf(w.location.pathname, variants);
  w.__agNf = function () {
    nfMount(w);
  };
}

/**
 * <body> 最后调用。
 * @param {any} w window
 */
export function nfMount(w) {
  const d = w.document;
  const root = d.documentElement;
  const show = (/** @type {string} */ lang) => {
    root.lang = lang;
    for (const b of d.querySelectorAll('[data-nf-title]')) if (b.getAttribute('lang') === lang) d.title = b.getAttribute('data-nf-title');
  };
  show(root.lang);
  for (const a of d.querySelectorAll('a[data-nf-swap]')) {
    a.addEventListener('click', function (/** @type {any} */ e) {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      const to = a.getAttribute('hreflang');
      const focus = () => {
        for (const b of d.querySelectorAll('a[data-nf-swap]')) if (b.closest('[data-nf-block]')?.getAttribute('lang') === to) b.focus({ preventScroll: true });
      };
      const still = w.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (d.startViewTransition && !still) {
        const t = d.startViewTransition(function () {
          show(to);
        });
        // 浏览器放弃过渡（例如页面在后台）时 ready、finished 会拒绝：接住，免得控制台报错；块照样换
        for (const p of [t.ready, t.finished]) p.catch(function () {});
        t.updateCallbackDone.then(focus, focus);
      } else {
        show(to);
        focus();
      }
    });
  }
}
