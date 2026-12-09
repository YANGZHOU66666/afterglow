// @ts-check
/**
 * 运行 sync / release 之前的检查：Node.js 版本、依赖装没装、git 有没有。
 *
 * 只用 Node 自带的模块，这样依赖还没装时也能运行，用中文说明该怎么办，
 * 而不是一大段英文堆栈（Cannot find package 'astro'……）。
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** "v22.23.4" → [22, 23, 4] @param {string} v */
const parseVersion = (v) => v.replace(/^v/, '').split('.').map((n) => Number.parseInt(n, 10) || 0);

/** a 比 b 旧 @param {number[]} a @param {number[]} b */
function older(a, b) {
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  return false;
}

/** @param {string} root */
const installHint = (root) => `先在终端里运行下面两行（只需要一次，以后代码更新了再运行一次）：\n      cd "${root}"\n      npm ci\n    装好以后再运行这个命令。详见 README 的「第一次使用」`;

/**
 * @param {string} root 项目根目录（photos/）
 * @param {{ git?: boolean, nodeVersion?: string }} [options]
 * @returns {string[]} 发现的问题，空数组表示没问题
 */
export function preflight(root, { git = false, nodeVersion = process.version } = {}) {
  /** @type {string[]} */
  const problems = [];
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));

  const need = String(pkg.engines?.node ?? '').match(/\d+\.\d+\.\d+/)?.[0];
  if (need && older(parseVersion(nodeVersion), parseVersion(need))) {
    problems.push(
      `Node.js 版本太旧：现在是 ${nodeVersion}，需要 ${need} 以上。` +
        '请到 https://nodejs.org 下载安装 LTS 版本，装好后关掉终端重新打开',
    );
  }

  const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
  const missing = deps.filter((d) => !existsSync(path.join(root, 'node_modules', d, 'package.json')));
  if (missing.length) {
    const list = missing.length > 4 ? `${missing.slice(0, 4).join('、')} 等 ${missing.length} 个` : missing.join('、');
    problems.push(`还没有安装依赖（缺少 ${list}）。${installHint(root)}`);
  }

  if (git) {
    const probe = spawnSync('git', ['--version'], { encoding: 'utf8' });
    if (probe.error || probe.status !== 0) {
      problems.push('没找到 git。Mac 上在终端里运行 xcode-select --install，按提示安装「命令行开发者工具」，装好后再试');
    }
  }
  return problems;
}

/**
 * 依赖都在、但加载失败时的说明（例如 node_modules 是从别的电脑拷过来的，sharp 用不了）。
 * @param {unknown} error
 * @param {string} root
 */
export function explainLoadFailure(error, root) {
  const raw = error instanceof Error ? error.message.split('\n')[0] : String(error);
  return `依赖没装好，或者不适合这台电脑。${installHint(root)}\n    （技术信息：${raw.slice(0, 200)}）`;
}
