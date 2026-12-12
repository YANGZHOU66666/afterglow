// @ts-check
/**
 * 「返回」（丁）该不该后退、写什么（ARCHITECTURE.md 8.4，DESIGN 3.8）。纯函数，back.js 调用。
 *
 * 两条都满足才后退：
 * 1. 来源页是本站：同源，并且在这种语言的首页下面（「返回首页」链接本身的地址）。
 *    中文首页就是网站根路径 /afterglow/；英文页只认 /afterglow/en/ 下面的。从中文页到英文页只有语言按钮一条路，
 *    那正是下面第 3 条要排除的，所以和「在 /afterglow/ 下面」结果一样，又不用另外告诉脚本网站根路径。
 * 2. 这个标签页的浏览历史多于一条（新标签页里打开的，history.back() 点了没反应）。
 * 3. 来源页不是这一页的另一种语言版本（刚切换了语言，按从外面打开处理）；记录里是另一种语言的页面也一样。
 *    看的是记下的页面的 lang，不是名字的 lang：英文的系列页名字是中文（系列名只写了中文），从它进来的照样后退。
 * 4. 来源页不是这一页自己（完整路径相同，例如在这一页上又打开了这一页；DESIGN 3.8，2026-12-11）：不然全部照片页上会写「返回全部照片」，指的是自己。
 * 后退时写「返回 + 上一页的名字」，没记过名字（例如 404）只写「返回」。
 * 名字退回了另一种语言时一起给出名字的 lang（nameLang），back.js 把名字那段标上它（DESIGN 第 8 节第 7 条）。
 */

/**
 * @param {object} p
 * @param {string} p.referrer document.referrer
 * @param {string} p.here location.href
 * @param {number} p.historyLength history.length
 * @param {string} p.home 这种语言的首页（链接本身的地址）
 * @param {string[]} p.alternates 这一页其他语言版本的地址
 * @param {string} p.lang 这一页的 lang
 * @param {(path: string) => { name: string, lang: string, nameLang?: string } | undefined} p.recall 记过的页面（lang 是页面的，nameLang 是名字的）
 * @returns {{ back: false } | { back: true, name?: string, nameLang?: string }}
 */
export function backTarget({ referrer, here, historyLength, home, alternates, lang, recall }) {
  if (!referrer || historyLength <= 1) return { back: false };
  let from;
  let self;
  try {
    from = new URL(referrer);
    self = new URL(here);
  } catch {
    return { back: false };
  }
  if (from.origin !== self.origin) return { back: false };
  if (!from.pathname.startsWith(new URL(home, self).pathname)) return { back: false };
  if (from.pathname === self.pathname) return { back: false };
  if (alternates.some((a) => new URL(a, self).pathname === from.pathname)) return { back: false };
  const seen = recall(from.pathname);
  if (seen && seen.lang !== lang) return { back: false };
  if (!seen) return { back: true };
  // 以前存的记录没有 nameLang；坏了的当没有
  return typeof seen.nameLang === 'string' && seen.nameLang ? { back: true, name: seen.name, nameLang: seen.nameLang } : { back: true, name: seen.name };
}
