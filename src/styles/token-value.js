// @ts-check
/**
 * 从 tokens.css 里取一个变量的值。<meta name="theme-color"> 要的颜色就是 --bg（DESIGN 2.1），
 * 构建时从 tokens.css 读，不在别处另写一遍颜色（「颜色只写在一处」，architecture.test）。
 */

/**
 * @param {string} css tokens.css 的内容
 * @param {string} name 例如 "--bg"
 * @returns {string}
 */
export function cssVar(css, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = css.replace(/\/\*[\s\S]*?\*\//g, '').match(new RegExp(`(?:^|[\\s;{])${escaped}\\s*:\\s*([^;]+);`));
  if (!m) throw new Error(`tokens.css 里没有 ${name}`);
  return m[1].trim();
}
