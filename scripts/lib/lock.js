// @ts-check
/**
 * 同一个仓库同时只能跑一个更新（独立审查第 4 条）：双击「更新网站」两次，就会同时跑两个 release。
 * 锁是 .cache/update.lock，里面记着进程号、哪个命令、什么时候开始的。
 * - 记的进程已经不在了（上次被强制关掉），或者锁太旧，就当作没锁，清掉重拿；
 * - release 会启动 sync：release 把自己的进程号放在环境变量 AFTERGLOW_LOCK_OWNER 里，sync 看到锁是它的就不再拦。
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const LOCK_FILE = '.cache/update.lock';
/** 锁的主人放在这个环境变量里传给它启动的子进程 */
export const LOCK_OWNER_ENV = 'AFTERGLOW_LOCK_OWNER';
/** 被锁拦下时的退出码：「更新网站.command」看到它就只说「等上一个窗口跑完」，不说「照着改好」（M1 质检问题 7） */
export const BUSY_EXIT = 4;
/** 超过这么久的锁当作是旧的（进程号可能已经被别的程序用了） */
const STALE_MS = 12 * 60 * 60 * 1000;

/** @typedef {{ pid: number, command: string, at: number }} LockInfo */

/** @param {number} pid */
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM：进程在，只是不是我们的
    return /** @type {NodeJS.ErrnoException} */ (error).code === 'EPERM';
  }
}

/** @param {string} file @returns {LockInfo | undefined} */
function readLock(file) {
  try {
    const info = JSON.parse(readFileSync(file, 'utf8'));
    return typeof info?.pid === 'number' && typeof info?.at === 'number' ? info : undefined;
  } catch {
    return undefined;
  }
}

/**
 * 拿锁。
 * @param {string} root 仓库根目录
 * @param {{ command: string, owner?: string, now?: number }} o owner：环境变量里传下来的锁主人（父进程的进程号）
 * @returns {{ release: () => void } | { busy: LockInfo }}
 */
export function acquireLock(root, { command, owner = process.env[LOCK_OWNER_ENV], now = Date.now() }) {
  const file = path.join(root, LOCK_FILE);
  mkdirSync(path.dirname(file), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      writeFileSync(file, JSON.stringify({ pid: process.pid, command, at: now }), { flag: 'wx' });
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        if (readLock(file)?.pid === process.pid) rmSync(file, { force: true });
      };
      return { release };
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'EEXIST') throw error;
    }
    const info = readLock(file);
    // 锁是启动我的那个 release 的：不拦，也不由我来删
    if (info && owner && String(info.pid) === owner) return { release: () => {} };
    if (info && alive(info.pid) && now - info.at < STALE_MS) return { busy: info };
    rmSync(file, { force: true });
  }
  throw new Error(`拿不到 ${LOCK_FILE}`);
}

/**
 * 被锁住时给用户看的话。
 * @param {LockInfo} info
 * @returns {string}
 */
export function describeBusy(info) {
  const at = new Date(info.at);
  const time = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
  return (
    `已经在更新了，请等上一个窗口跑完（npm run ${info.command} 从 ${time} 开始运行，进程号 ${info.pid}）。` +
    `如果确定没有别的窗口在跑，删掉 ${LOCK_FILE} 再试。`
  );
}

/**
 * 拿锁并在进程结束时放掉（正常结束、出错、Ctrl+C、关掉终端窗口）。拿不到时返回给用户看的话。
 * @param {string} root
 * @param {string} command
 * @returns {string | undefined}
 */
export function holdLock(root, command) {
  const lock = acquireLock(root, { command });
  if ('busy' in lock) return describeBusy(lock.busy);
  process.on('exit', lock.release);
  for (const signal of /** @type {const} */ (['SIGINT', 'SIGTERM', 'SIGHUP'])) {
    process.once(signal, () => {
      lock.release();
      process.exit(130);
    });
  }
  return undefined;
}
