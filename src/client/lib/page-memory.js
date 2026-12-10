// @ts-check
/**
 * 这个标签页里记下的东西（sessionStorage，ARCHITECTURE.md 8.2、8.4、6.5）：
 * - 看过的页面叫什么、是哪种语言：「返回」用来写「返回 + 上一页的名字」；
 * - 切换语言的那一条记录：点语言按钮时写，新页面的内联脚本 CarryRuntime 读了就删。
 * 存不了（隐私模式、存满了）就当没有：「返回」退回「返回首页」，切换语言回到页面顶上。
 */

/** 页面名字表 */
export const PAGES_KEY = 'ag:pages';
/** 切换语言的记录；CarryRuntime.astro 把它传给内联脚本，名字只写在这里 */
export const CARRY_KEY = 'ag:carry';
/** 名字表最多记多少页（最早的先删） */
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

/** @typedef {{ name: string, lang: string }} PageRecord */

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
 */
export function rememberPage(path, name, lang) {
  const all = pages();
  delete all[path]; // 重新放到最后，删旧的时候留着它
  all[path] = { name, lang };
  const paths = Object.keys(all);
  for (const p of paths.slice(0, Math.max(0, paths.length - MAX_PAGES))) delete all[p];
  save(PAGES_KEY, all);
}

/** 这个路径记过吗 @param {string} path @returns {PageRecord | undefined} */
export function recallPage(path) {
  return pages()[path];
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
