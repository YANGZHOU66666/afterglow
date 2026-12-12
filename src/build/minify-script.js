// @ts-check
/**
 * 内联脚本在构建时压缩（ARCHITECTURE.md 7.3、8.6，M5）。源码照旧好读，压缩只在 astro build 里做（InlineScript.astro）。
 *
 * 用 Vite 自带的压缩器：vite 原样导出 rolldown 的 minifySync（oxc 压缩器），打包的行为脚本也是它压缩的。
 * 不新加依赖：vite 是 astro 自带的依赖（tests/build/minify-script.test 核对引用到的就是 astro 用的那一份）。
 * 只在构建时运行（组件的 frontmatter 里），不进浏览器。
 */
import { minifySync } from 'vite';

/**
 * 压缩时最多用到哪些浏览器支持的写法：和 Vite 8 打包行为脚本的默认目标一样
 * （build.target 'baseline-widely-available' 展开后的值；astro.config 没改它）。
 */
export const SCRIPT_TARGET = ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'];

/**
 * 调用语句里写到的名字（去掉字符串以后的标识符）。这些名字压缩时不改：
 * - 页面源码里还认得出是哪一段脚本；
 * - 检查要认它们：verify-dist 认等高行脚本里的 installRows(，check:browser 把 function justifyRows( 改坏来测出错的路径（8.3）。
 * @param {string} call 例如 'installRows(justifyRows,window);'、'carryHead(window,{"key":"…"});'
 * @returns {string[]}
 */
export function namesIn(call) {
  const code = call.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""');
  const names = code.match(/[A-Za-z_$][\w$]*/g) ?? [];
  return [...new Set(names)].filter((n) => !['true', 'false', 'null'].includes(n));
}

/**
 * 压缩一段完整的内联脚本：去掉空白，函数里的名字改短，按 SCRIPT_TARGET 合并写法。
 * @param {string} code 一段完整的脚本（core/inline-script.js 拼好的：包在立即执行的函数里，最后调用）
 * @param {string[]} keep 不改名的名字（namesIn 取调用里的）
 * @returns {string}
 */
export function minifyScript(code, keep) {
  const result = minifySync('inline.js', code, { compress: { target: SCRIPT_TARGET }, mangle: { reserved: keep }, codegen: true });
  if (result.errors.length) throw new Error(`内联脚本压缩失败：${result.errors.map((e) => e.message).join('；')}`);
  return result.code.trim();
}
