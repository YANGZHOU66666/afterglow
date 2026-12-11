// @ts-check
/**
 * 入口最外层的错误处理（scripts/lib/crash.js，独立审查第 5 条）。
 * 命令行里的整体效果见 read-config.test.mjs「意外的错误」。
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Halt, describeFailure } from '../lib/crash.js';

describe('describeFailure', () => {
  it('程序故意停下（Halt）：原样显示中文说明，没有技术信息', () => {
    assert.equal(describeFailure(new Halt('临时目录在原图目录里面，拒绝运行')), '✗ 临时目录在原图目录里面，拒绝运行');
  });

  it('意外的错误：中文说明在前，技术信息（带堆栈）在后', () => {
    const text = describeFailure(new RangeError('Maximum call stack size exceeded'));
    const lines = text.split('\n');
    assert.equal(lines[0], '✗ 出了意外的错误，这次没有做完。');
    assert.ok(lines.indexOf('── 技术信息 ──') > 0);
    assert.match(text, /RangeError: Maximum call stack size exceeded\n\s+at /);
    assert.match(describeFailure('奇怪的东西'), /── 技术信息 ──\n奇怪的东西$/);
  });
});
