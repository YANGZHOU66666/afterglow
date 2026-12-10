// @ts-check
/**
 * 把只有 export function 的源文件变成内联脚本的内容（ARCHITECTURE.md 6.5、8.3）：
 * 剥掉行首的 export，去掉块注释和整行的 // 注释、行首缩进，包进一个立即执行的函数，最后加上调用。
 * 只处理我们自己写的那几个文件（architecture.test 检查它们的写法）：注释不会出现在字符串里。
 * L0 纯算法：不能有任何 import。
 */

/**
 * @param {string} source 源文件内容
 * @param {string} call 最后执行的语句，例如 "carryHead(window, {...})"
 * @returns {string}
 */
export function inlineScript(source, call) {
  const body = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('//'))
    .map((line) => line.replace(/^export\s+/, ''))
    .join('\n');
  return `(function(){${body}\n${call}})();`;
}
