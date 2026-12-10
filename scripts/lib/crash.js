// @ts-check
/**
 * 命令行入口最外层的错误处理（独立审查第 5 条）：没预料到的错误不直接打出英文堆栈，
 * 先用中文说清楚，告诉用户把技术信息发给谁看，技术细节放在后面。
 * 程序故意停下、已经写好中文说明的，抛 Halt，原样显示。
 */

/** 程序故意停下：message 就是给用户看的中文说明 */
export class Halt extends Error {}

/**
 * @param {unknown} error
 * @returns {string} 要打印的几行（以 ✗ 开头）
 */
export function describeFailure(error) {
  if (error instanceof Halt) return `✗ ${error.message}`;
  const detail = error instanceof Error ? error.stack || `${error.name}: ${error.message}` : String(error);
  return [
    '✗ 出了意外的错误，这次没有做完。',
    '  这多半是程序的问题，不是你操作错了。请把下面「技术信息」这一段整个复制下来，发给帮你维护网站的人（比如贴给 Claude）。',
    '',
    '── 技术信息 ──',
    detail,
  ].join('\n');
}
