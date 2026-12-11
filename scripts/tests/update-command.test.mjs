// @ts-check
/**
 * 「更新网站.command」（双击更新网站，M0 质检问题 15）：用一个假的 npm 代替真的发布，
 * 确认放在哪里都能找到网站代码、运行的是 npm run release、提示是中文、跑完停住等按键。npm test
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const NAME = '更新网站.command';
const skip = process.platform === 'win32' ? '只在 Mac、Linux 上运行' : false;

describe('更新网站.command', { skip }, () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'afterglow-command-'));
  after(() => rmSync(tmp, { recursive: true, force: true }));
  const ws = path.join(tmp, '工作区');
  const repo = path.join(ws, 'photos');
  mkdirSync(repo, { recursive: true });
  writeFileSync(path.join(repo, 'package.json'), '{\n  "name": "afterglow-photos"\n}\n');
  copyFileSync(path.join(ROOT, NAME), path.join(repo, NAME));
  // 假的 npm：记下在哪个文件夹、用什么参数运行，按 FAKE_STATUS 退出
  const bin = path.join(tmp, 'bin');
  mkdirSync(bin);
  writeFileSync(path.join(bin, 'npm'), '#!/bin/sh\necho "假 npm：$* @ $(pwd)"\necho "询问删除：${AFTERGLOW_ASK_DELETE:-没有}"\necho "npm 更新提示：${npm_config_update_notifier:-没关}"\nexit "${FAKE_STATUS:-0}"\n');
  chmodSync(path.join(bin, 'npm'), 0o755);

  /** @param {string} file @param {Record<string, string>} [env] */
  const run = (file, env = {}) => {
    const r = spawnSync('/bin/bash', [file], {
      cwd: os.homedir(), // 双击打开时，终端从个人文件夹开始
      encoding: 'utf8',
      input: 'x',
      env: { ...process.env, PATH: `${bin}:/usr/bin:/bin`, ...env },
    });
    return { status: r.status, output: `${r.stdout}${r.stderr}` };
  };

  it('仓库里有这个文件，并且可以执行（双击才能打开）', () => {
    const r = spawnSync('git', ['ls-files', '-s', NAME], { cwd: ROOT, encoding: 'utf8' });
    if (r.stdout.trim()) assert.match(r.stdout, /^100755 /, '要用 chmod +x 加上可执行权限');
  });

  it('放在 photos/ 里：在 photos/ 里运行 npm run release，跑完说「做完了」，等按键', () => {
    const r = run(path.join(repo, NAME));
    assert.equal(r.status, 0, r.output);
    assert.ok(r.output.includes(`假 npm：run release @ ${repo}`), r.output);
    assert.match(r.output, /询问删除：1/, '删除保险拦下时在窗口里问（双击的人没法加 --allow-delete）');
    assert.match(r.output, /npm 更新提示：false/, 'npm 自己的英文更新提示关掉了（M1 质检问题 7）');
    assert.match(r.output, /── 更新网站 ──/);
    assert.match(r.output, /✓ 做完了。/);
    assert.match(r.output, /按任意键关闭这个窗口……/);
  });

  it('复制到上一层（挨着 photos/）：一样找得到', () => {
    copyFileSync(path.join(repo, NAME), path.join(ws, NAME));
    const r = run(path.join(ws, NAME));
    assert.equal(r.status, 0, r.output);
    assert.ok(r.output.includes(`假 npm：run release @ ${repo}`), r.output);
    rmSync(path.join(ws, NAME));
  });

  it('上一层放一个链接：一样找得到', () => {
    const link = path.join(tmp, '链接', NAME);
    mkdirSync(path.dirname(link));
    mkdirSync(path.join(tmp, '链接', 'photos'));
    writeFileSync(path.join(tmp, '链接', 'photos', 'package.json'), '{\n  "name": "afterglow-photos"\n}\n');
    symlinkSync(path.join(repo, NAME), link);
    const r = run(link);
    assert.equal(r.status, 0, r.output);
    assert.match(r.output, /假 npm：run release @ /);
  });

  it('发布没做完：照实说，退出码不是 0', () => {
    const r = run(path.join(repo, NAME), { FAKE_STATUS: '1' });
    assert.equal(r.status, 1);
    assert.match(r.output, /✗ 没有做完。请看上面带 ✗ 的提示，照着改好以后，再双击一次这个文件。/);
    assert.doesNotMatch(r.output, /做完了。/);
  });

  it('删除保险问的时候选了不删（退出码 3）：不再说「没有做完」「请看上面带 ✗ 的提示」，退出码照旧不是 0', () => {
    const r = run(path.join(repo, NAME), { FAKE_STATUS: '3' });
    assert.equal(r.status, 3);
    assert.doesNotMatch(r.output, /没有做完|请看上面带 ✗ 的提示|做完了。/);
    assert.match(r.output, /按任意键关闭这个窗口……/);
  });

  it('另一个窗口正在更新（退出码 4）：只说等上一个窗口跑完再双击，不说「照着改好」（M1 质检问题 7）', () => {
    const r = run(path.join(repo, NAME), { FAKE_STATUS: '4' });
    assert.equal(r.status, 4);
    assert.match(r.output, /等上一个窗口跑完，再双击一次这个文件。\n\n按任意键关闭这个窗口……/);
    assert.doesNotMatch(r.output, /没有做完|照着改好|做完了。/);
  });

  it('放错了地方：说清楚要放在哪，不运行发布', () => {
    const lost = path.join(tmp, '别处');
    mkdirSync(lost);
    copyFileSync(path.join(repo, NAME), path.join(lost, NAME));
    const r = run(path.join(lost, NAME));
    assert.equal(r.status, 1);
    assert.match(r.output, /✗ 没找到网站代码的文件夹（photos）。\n {2}这个文件要放在 photos 文件夹里，或者放在 photos 文件夹的上一层/);
    assert.doesNotMatch(r.output, /假 npm/);
    assert.match(r.output, /按任意键关闭这个窗口……/);
  });
});
