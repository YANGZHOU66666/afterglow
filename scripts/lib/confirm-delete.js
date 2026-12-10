// @ts-check
/**
 * 删除保险在「更新网站.command」里怎么问（独立审查第 8 条）：双击运行的人没法加 --allow-delete，
 * 所以 .command 设 AFTERGLOW_ASK_DELETE=1，删除保险拦下时在窗口里列出要删哪几张，问「确定吗？」，回答 y 才继续。
 */
import { createInterface } from 'node:readline';

/** .command 设这个环境变量，表示可以在窗口里问用户 */
export const ASK_DELETE_ENV = 'AFTERGLOW_ASK_DELETE';

/**
 * 用户回答「不删」时 sync 的退出码。不算出错，但这次没有发布，所以不是 0。
 * release 和「更新网站.command」认出它，就不再接「没通过」「请看上面带 ✗ 的提示」这些话。
 */
export const DELETE_DECLINED_EXIT = 3;

/**
 * 删除保险拦下的是哪一种（sync.js 写在报告里）
 * @typedef {{ kind: 'mass-delete', ids: string[], before: number } | { kind: 'catalog-unreadable', file: string, reason: string }} BlockedDelete
 */

/**
 * 在窗口里问的话。
 * @param {BlockedDelete} b
 * @returns {{ text: string, question: string }}
 */
export function deletePrompt(b) {
  if (b.kind === 'mass-delete') {
    return {
      text: [
        `这次会从网站上删掉 ${b.ids.length} 张照片（原来共 ${b.before} 张）：`,
        ...b.ids.map((id) => `  - ${id}`),
        '请先确认用的是对的配置文件和原图目录（外接硬盘插好了吗？）。',
      ].join('\n'),
      question: '确定要从网站上删掉这些照片吗？输入 y 回车就删；直接回车就不删，这次什么都不改：',
    };
  }
  return {
    text: [
      `上次发布的 ${b.file} ${b.reason}。`,
      '不知道上次发布了哪些照片，就算不出这次会从网站上删掉哪些。',
      '如果现在配置里的就是网站上要有的全部照片，可以继续：配置里没有的旧母版图会被删掉。',
    ].join('\n'),
    question: '确定继续吗？输入 y 回车就继续；直接回车就不做，这次什么都不改：',
  };
}

/**
 * 问一句，回答 y（或 yes，不分大小写）才算同意。没有输入（窗口被关掉、不是在终端里）算不同意。
 * @param {string} question
 * @param {{ input?: NodeJS.ReadableStream, output?: NodeJS.WritableStream }} [io]
 * @returns {Promise<boolean>}
 */
export function askYes(question, { input = process.stdin, output = process.stdout } = {}) {
  const rl = createInterface({ input, output });
  return new Promise((resolve) => {
    let done = false;
    const finish = (/** @type {string} */ answer) => {
      if (done) return;
      done = true;
      rl.close();
      resolve(/^\s*y(es)?\s*$/i.test(answer));
    };
    rl.question(question, finish);
    // Ctrl+C 算不同意（不然 readline 只是暂停，窗口会停在这里）
    rl.on('SIGINT', () => finish(''));
    rl.once('close', () => finish(''));
  });
}
