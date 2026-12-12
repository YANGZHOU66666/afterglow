// @ts-check
/**
 * 大图里的文字怎么从 HTML 上读出来、拼起来（ARCHITECTURE.md 8.2「界面文字都在 HTML 上」）。纯函数，lightbox.js 用。
 * - 格子上的几段说明、拍摄参数的几项写成 JSON 数组（PhotoCell.astro），这里读回来；
 * - 读屏播报的模板写在外壳上（Lightbox.astro，用界面文字表的函数拿 "{n}" "{m}" "{t}" 调用出来的），这里填数字和标题。
 */

/** 读格子上的 JSON 数组；坏了、不是字符串的项都当没有 @param {string | undefined} v @returns {string[]} */
export function readList(v) {
  if (!v) return [];
  try {
    const a = JSON.parse(v);
    return Array.isArray(a) ? a.filter((x) => typeof x === 'string' && x !== '') : [];
  } catch {
    return [];
  }
}

/**
 * 读屏播报：{n} {m} 换成第几张、一共几张，{t} 换成「冒号 + 标题」，没有标题时是空的（不写冒号）。
 * 标题退回了另一种语言（格子上有 data-title-lang：英文页上只有中文的标题）时也不念：
 * 播报区标不了 lang，不把中文放进英文句子里（DESIGN 3.11、第 8 节第 7 条）。
 * @param {string} template @param {number} n @param {number} m @param {string} sep @param {string} [title] @param {string} [titleLang]
 */
export function announce(template, n, m, sep, title, titleLang) {
  return template.replace('{n}', String(n)).replace('{m}', String(m)).replace('{t}', title && !titleLang ? sep + title : '');
}
