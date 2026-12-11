// @ts-check
/**
 * 全站所有网址（ARCHITECTURE.md 6.1）。只有这里知道网址长什么样。
 * /afterglow 前缀由调用方传入（来自 site.config.mjs），语言前缀也由调用方传入（来自 src/i18n/locales.js）。
 * L0 纯算法：不能有任何 import。
 */

/** routes 用到的顶层网址段。加一种页面时在这里加；架构测试检查每个网址的第一段都在里面。 */
export const TOP_SEGMENTS = Object.freeze(['p', 'page', 'all', 'series', 'about']);

/** 构建输出和 public/ 的顶层文件夹。架构测试检查 public/ 下没有别的文件夹、Astro 的 build.assets 在里面。 */
export const ASSET_DIRS = Object.freeze(['_astro', 'fonts']);

/**
 * 网站图标（DESIGN 3.17，F15）：public/ 顶层只放这几个文件，是设计给的成品（design/m1/favicon/），原样复制、不在构建时生成。
 * 每页（包括 404）的 <head> 按这个顺序写：ICO 在前、标 sizes="32x32"，Chrome 才会用 SVG。
 * 网址是 /afterglow/ 下面的（根目录的 /favicon.ico 是根站的，INTEGRATION 第 3 节）。架构测试检查 public/ 顶层没有别的文件。
 * @type {readonly { rel: string, file: string, sizes?: string, type?: string }[]}
 */
export const SITE_ICONS = Object.freeze([
  Object.freeze({ rel: 'icon', file: 'favicon.ico', sizes: '32x32' }),
  Object.freeze({ rel: 'icon', file: 'favicon.svg', type: 'image/svg+xml' }),
  Object.freeze({ rel: 'apple-touch-icon', file: 'apple-touch-icon.png' }),
]);

/**
 * @typedef {object} Routes
 * @property {string} locale
 * @property {() => string} home
 * @property {(n: number) => string} featuredPage 精选第 n 页；n ≤ 1 就是首页
 * @property {() => string} allSeries
 * @property {(id: string) => string} series
 * @property {(id: string) => string} photo 单张大图：/afterglow/p/<id>/（决定 1）
 * @property {(page?: number) => string} allPhotos
 * @property {() => string} about
 * @property {(url: string) => string} external 跨站链接原样返回（"/"、"/blog/"），不加任何前缀
 */

/**
 * 某一种语言的网址。中文：/afterglow/bay-area-dusk/；英文：/afterglow/en/bay-area-dusk/。
 * @param {string} basePath 例如 "/afterglow"
 * @param {string} locale 例如 "zh"
 * @param {string} pathPrefix 这种语言的网址前缀："" 或 "en"
 * @returns {Routes}
 */
export function createRoutes(basePath, locale, pathPrefix) {
  const root = `${basePath.replace(/\/+$/, '')}/${pathPrefix ? `${pathPrefix}/` : ''}`;
  return {
    locale,
    home: () => root,
    featuredPage: (n) => (n <= 1 ? root : `${root}page/${n}/`),
    allSeries: () => `${root}series/`,
    series: (id) => `${root}${id}/`,
    photo: (id) => `${root}p/${id}/`,
    allPhotos: (page = 1) => (page <= 1 ? `${root}all/` : `${root}all/${page}/`),
    about: () => `${root}about/`,
    external: (url) => url,
  };
}

/**
 * 页面网址 → Astro 的 [...path] 参数：去掉前缀和首尾的斜杠、锚点；首页是 undefined。
 * @param {string} basePath
 * @param {string} href
 * @returns {string | undefined}
 */
export function toPathParam(basePath, href) {
  const base = basePath.replace(/\/+$/, '');
  let rest = href.split('#')[0];
  if (rest.startsWith(`${base}/`)) rest = rest.slice(base.length);
  rest = rest.replace(/^\/+|\/+$/g, '');
  return rest || undefined;
}

/**
 * 从网址认出语言：看 /afterglow/ 后面第一段是不是某种语言的前缀。浏览器里也用。
 * @param {string} basePath
 * @param {string} pathname
 * @param {Record<string, string>} prefixes 语言 → 网址前缀，例如 { zh: "", en: "en" }
 * @returns {string}
 */
export function localeOfPath(basePath, pathname, prefixes) {
  const base = basePath.replace(/\/+$/, '');
  const rest = pathname.startsWith(`${base}/`) ? pathname.slice(base.length + 1) : pathname.replace(/^\/+/, '');
  const first = rest.split('/')[0];
  let fallback = '';
  for (const [locale, prefix] of Object.entries(prefixes)) {
    if (prefix && prefix === first) return locale;
    if (!prefix) fallback = locale;
  }
  return fallback;
}
