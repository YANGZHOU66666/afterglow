// @ts-check
/**
 * 双击「更新网站」时删除保险怎么问（scripts/lib/confirm-delete.js，独立审查第 8 条）。
 * 命令行里的整体效果见 release.test.mjs。
 */
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { DELETE_DECLINED_EXIT, askYes, deletePrompt } from '../lib/confirm-delete.js';

/** @param {string | null} typed null：没有输入就结束（窗口关了） */
const answer = async (typed) => {
  const input = new PassThrough();
  const output = new PassThrough();
  const asked = askYes('确定吗？', { input, output });
  if (typed === null) input.end();
  else input.write(typed);
  return asked;
};

describe('删除保险在窗口里问', () => {
  it('列出要删的每一张', () => {
    const p = deletePrompt({ kind: 'mass-delete', ids: ['01-a', '02-b', '03-c', '04-d', '05-e'], before: 6 });
    assert.equal(p.text.split('\n')[0], '这次会从网站上删掉 5 张照片（原来共 6 张）：');
    assert.deepEqual(p.text.split('\n').slice(1, 6), ['  - 01-a', '  - 02-b', '  - 03-c', '  - 04-d', '  - 05-e']);
    assert.match(p.question, /输入 y 回车就删；直接回车就不删/);
    const u = deletePrompt({ kind: 'catalog-unreadable', file: 'src/content/catalog.json', reason: '里面有 git 合并留下的冲突标记' });
    assert.match(u.text, /^上次发布的 src\/content\/catalog\.json 里面有 git 合并留下的冲突标记。/);
  });

  it('选了不删的退出码：「更新网站.command」认的是同一个数', () => {
    const command = readFileSync(new URL('../../更新网站.command', import.meta.url), 'utf8');
    assert.match(command, new RegExp(`elif \\[ "\\$status" -eq ${DELETE_DECLINED_EXIT} \\]; then`));
    assert.notEqual(DELETE_DECLINED_EXIT, 0);
  });

  it('只有 y、yes（不分大小写）算同意；直接回车、n、没有输入都不删', async () => {
    for (const yes of ['y\n', 'Y\n', ' yes \n']) assert.equal(await answer(yes), true, yes);
    for (const no of ['\n', 'n\n', '是的吧\n', null]) assert.equal(await answer(no), false, String(no));
  });
});
