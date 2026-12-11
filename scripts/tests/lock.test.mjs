// @ts-check
/**
 * 同时只能跑一个更新（scripts/lib/lock.js，独立审查第 4 条）。
 * 命令行里的整体效果（锁住时 release 不动仓库、跑完不留锁）见 release.test.mjs。
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { BUSY_EXIT, LOCK_FILE, acquireLock, describeBusy } from '../lib/lock.js';
import { DELETE_DECLINED_EXIT } from '../lib/confirm-delete.js';

const tmp = mkdtempSync(path.join(os.tmpdir(), 'afterglow-lock-'));
after(() => rmSync(tmp, { recursive: true, force: true }));
const file = path.join(tmp, LOCK_FILE);
/** 一个已经结束的进程的进程号 */
const deadPid = () => /** @type {number} */ (spawnSync(process.execPath, ['-e', '']).pid);
/** @param {object} info */
const plant = (info) => writeFileSync(file, JSON.stringify(info));

describe('acquireLock', () => {
  it('拿到锁：记下进程号和命令；放掉后文件删掉；放两次也没事', () => {
    const lock = acquireLock(tmp, { command: 'release', owner: undefined });
    assert.ok('release' in lock);
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).pid, process.pid);
    lock.release();
    lock.release();
    assert.equal(existsSync(file), false);
  });

  it('另一个还在跑：拿不到，告诉是谁、几点开始的', () => {
    const at = new Date(2026, 11, 10, 14, 3).getTime();
    plant({ pid: process.pid, command: 'release', at });
    const lock = acquireLock(tmp, { command: 'sync', owner: undefined, now: at + 60_000 });
    assert.deepEqual(lock, { busy: { pid: process.pid, command: 'release', at } });
    if ('busy' in lock) {
      assert.equal(
        describeBusy(lock.busy),
        `已经在更新了，请等上一个窗口跑完（npm run release 从 14:03 开始运行，进程号 ${process.pid}）。如果确定没有别的窗口在跑，删掉 .cache/update.lock 再试。`,
      );
    }
    rmSync(file);
  });

  it('release 启动的 sync：锁是它的父进程的，不拦，也不删父进程的锁', () => {
    plant({ pid: process.pid, command: 'release', at: Date.now() });
    const lock = acquireLock(tmp, { command: 'sync', owner: String(process.pid) });
    assert.ok('release' in lock);
    lock.release();
    assert.equal(existsSync(file), true, '锁还是 release 的');
    rmSync(file);
  });

  it('上次被强制关掉留下的锁（进程已经不在）、太旧的锁、写坏的锁：清掉重拿', () => {
    for (const leftover of [
      JSON.stringify({ pid: deadPid(), command: 'release', at: Date.now() }),
      JSON.stringify({ pid: process.pid, command: 'release', at: Date.now() - 13 * 60 * 60 * 1000 }),
      '<<<坏的',
    ]) {
      writeFileSync(file, leftover);
      const lock = acquireLock(tmp, { command: 'sync', owner: undefined });
      assert.ok('release' in lock, leftover);
      assert.equal(JSON.parse(readFileSync(file, 'utf8')).pid, process.pid);
      lock.release();
    }
  });

  it('被锁拦下的退出码：「更新网站.command」认的是同一个数，和「选了不删」、普通出错都不一样（M1 质检问题 7）', () => {
    const command = readFileSync(new URL('../../更新网站.command', import.meta.url), 'utf8');
    assert.match(command, new RegExp(`elif \\[ "\\$status" -eq ${BUSY_EXIT} \\]; then\\n  echo "等上一个窗口跑完，再双击一次这个文件。"`));
    assert.ok(![0, 1, DELETE_DECLINED_EXIT].includes(BUSY_EXIT));
  });
});
