// @ts-check
/**
 * 这个标签页里记下的东西（sessionStorage，ARCHITECTURE.md 8.2、8.4、6.5）：
 * - 看过的页面叫什么、是哪种语言：「返回」用来写「返回 + 上一页的名字」；
 * - 切换语言的那一条记录：点语言按钮时写，新页面的内联脚本 CarryRuntime 读了就删；
 * - 单张大图页换到前后一张时，「关闭」该不该后退（M3）：换过去的那一页的来源页是上一张，自己认不出最早是从哪来的。
 * - 每一页正常打开时的来源页（r2）：网站自己调 location.reload() 重载这一页时，来源页会变成这一页自己，用记下的那个。
 * 存不了（隐私模式、存满了）就当没有：「返回」退回「返回首页」，切换语言回到页面顶上。
 */

/** 页面名字表 */
export const PAGES_KEY = 'ag:pages';
/** 切换语言的记录；CarryRuntime.astro 把它传给内联脚本，名字只写在这里 */
export const CARRY_KEY = 'ag:carry';
/** 单张大图页「关闭」该不该后退，换到前后一张时带过去 */
export const CLOSE_KEY = 'ag:photo-close';
/** 每一页正常打开时的来源页 */
export const FROM_KEY = 'ag:from';
/** 名字表、来源页表最多记多少页（最早的先删） */
const MAX_PAGES = 200;

/** @param {string} key @returns {unknown} */
function load(key) {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

/** @param {string} key @param {unknown} value */
function save(key, value) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 存不了就算了
  }
}

/**
 * lang：页面的 lang（「返回」认来源页是不是另一种语言用）；
 * nameLang：名字自己的 lang，和页面不一样时才有（英文页上没有英文的系列名、照片标题，DESIGN 第 8 节第 7 条）
 * @typedef {{ name: string, lang: string, nameLang?: string }} PageRecord
 */

/** @returns {Record<string, PageRecord>} */
function pages() {
  const p = load(PAGES_KEY);
  return p && typeof p === 'object' ? /** @type {Record<string, PageRecord>} */ (p) : {};
}

/**
 * 记下这一页叫什么（每页打开时）。
 * @param {string} path 网址的路径部分
 * @param {string} name
 * @param {string} lang 页面的 lang
 * @param {string} [nameLang] 名字自己的 lang（和页面不一样时）
 */
export function rememberPage(path, name, lang, nameLang) {
  const all = pages();
  delete all[path]; // 重新放到最后，删旧的时候留着它
  all[path] = nameLang ? { name, lang, nameLang } : { name, lang };
  const paths = Object.keys(all);
  for (const p of paths.slice(0, Math.max(0, paths.length - MAX_PAGES))) delete all[p];
  save(PAGES_KEY, all);
}

/** 这个路径记过吗 @param {string} path @returns {PageRecord | undefined} */
export function recallPage(path) {
  return pages()[path];
}

/**
 * 这一页真正的来源页（DESIGN 3.8、3.11；质检 M3「补充」，组长 2026-12-11）。「返回」和单张大图页的「关闭」用它代替 document.referrer。
 * 用户自己按刷新时浏览器保留原来的来源页；但网站自己调 location.reload() 时（单张大图页 popstate 回到列表页，photo-page.js），
 * 来源页会变成这一页自己，「返回」就会写成这一页自己的名字。所以：
 * - 正常打开（来源页不是这一页自己，包括没有来源页）：按路径记下来源页，原样返回；
 * - 来源页是这一页自己（同源、路径相同）：用这一页上次正常打开时记下的；没记过（或者存不了）就原样返回，
 *   back-target 再按「来源页是这一页自己」当成从外面打开。
 * 同一页正常打开了好几次，记的是最近一次，就是重载前看到的那一次。
 * @param {string} here location.href @param {string} referrer document.referrer @returns {string}
 */
export function pageReferrer(here, referrer) {
  let path;
  let self = false;
  try {
    const at = new URL(here);
    path = at.pathname;
    if (referrer) {
      const from = new URL(referrer);
      self = from.origin === at.origin && from.pathname === at.pathname;
    }
  } catch {
    return referrer;
  }
  const p = load(FROM_KEY);
  const all = /** @type {Record<string, unknown>} */ (p && typeof p === 'object' ? p : {});
  if (self) {
    const saved = all[path];
    return typeof saved === 'string' ? saved : referrer;
  }
  delete all[path]; // 重新放到最后，删旧的时候留着它
  all[path] = referrer;
  const paths = Object.keys(all);
  for (const old of paths.slice(0, Math.max(0, paths.length - MAX_PAGES))) delete all[old];
  save(FROM_KEY, all);
  return referrer;
}

/** @type {Map<string, () => unknown>} 切换语言时要带过去的状态：名字 → 取值的函数 */
const carriers = new Map();

/**
 * 行为挂载时登记「切换语言时要带什么」（M4：轮播放到第几张、卡片滑到哪里）。
 * 语言按钮点下去的时候统一收集，行为和 lang-switch.js 互不引用。
 * @param {string} name @param {() => unknown} collect
 */
export function carryOnSwitch(name, collect) {
  carriers.set(name, collect);
}

/**
 * 写切换语言的记录（lang-switch.js 在点击时调用）。
 * @param {{ to: string, at: number, kb: boolean } & Record<string, unknown>} record
 */
export function saveCarry(record) {
  /** @type {Record<string, unknown>} */
  const state = {};
  for (const [name, collect] of carriers) {
    try {
      state[name] = collect();
    } catch {
      // 某个行为取不到状态，不影响别的
    }
  }
  save(CARRY_KEY, { ...record, state });
}

/**
 * 单张大图页换到前后一张（location.replace）之前：记下这一页的「关闭」该不该后退（DESIGN 3.11 单张大图页）。
 * 新的一页只换掉了这一条记录，「从哪来的」和这一页一样。
 * @param {string} from 这一页的网址（新页面的 document.referrer） @param {boolean} back
 */
export function passClose(from, back) {
  save(CLOSE_KEY, { from, back });
}

/**
 * 单张大图页打开时：是从上一张换过来的，就用它带过来的；不是就没有。读了就删。
 * @param {string} referrer document.referrer @returns {boolean | undefined}
 */
export function takeClose(referrer) {
  const r = load(CLOSE_KEY);
  try {
    sessionStorage.removeItem(CLOSE_KEY);
  } catch {
    // 存不了就算了
  }
  if (!r || typeof r !== 'object') return undefined;
  const { from, back } = /** @type {{ from?: unknown, back?: unknown }} */ (r);
  return referrer && from === referrer && typeof back === 'boolean' ? back : undefined;
}
