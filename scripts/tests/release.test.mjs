// @ts-check
/**
 * 一键发布的端到端测试（质检问题 5）：npm test
 *
 * 把当前代码复制到临时目录，建一个一次性的 git 仓库，再建一个本机的「假 GitHub」（裸仓库）当远程。
 * 然后照用户最容易写错的方式运行 npm run release --no-push --allow-delete（少写了中间的 --），
 * 确认：没有推送、照常提交、删除保险照常生效、提示里有完整命令。
 * 不碰真实的仓库、originals/ 和网络。没有 git 或 npm 的电脑上跳过。
 */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, describe, it } from 'node:test';
import sharp from 'sharp';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const has = (/** @type {string} */ cmd) => spawnSync(cmd, ['--version'], { encoding: 'utf8' }).status === 0;
const skip = has('git') && has('npm') ? false : '这台电脑没有 git 或 npm';

describe('npm run release（少写了 -- 的情况）', { skip, timeout: 240_000 }, () => {
  /** @type {string} */ let tmp;
  /** @type {string} */ let repo;
  /** @type {string} */ let remote;
  /** @type {string} */ let originals;

  /** @param {string} cwd @param {string[]} args */
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  /** @param {string[]} args */
  const npmRun = (args) => {
    const out = spawnSync('npm', ['run', ...args], {
      cwd: repo,
      encoding: 'utf8',
      env: {
        ...process.env,
        AFTERGLOW_ORIGINALS: originals,
        npm_config_cache: path.join(tmp, 'npm-cache'),
        npm_config_update_notifier: 'false',
      },
    });
    return { status: out.status, output: `${out.stdout}${out.stderr}` };
  };

  before(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'afterglow-release-'));
    repo = path.join(tmp, 'photos');
    remote = path.join(tmp, 'github.git');
    originals = path.join(tmp, 'originals');

    // 当前代码（包括还没提交的改动）复制一份，依赖直接链接过去
    const files = git(ROOT, 'ls-files', '-co', '--exclude-standard').split('\n').filter(Boolean);
    for (const f of files) await cp(path.join(ROOT, f), path.join(repo, f));
    await symlink(path.join(ROOT, 'node_modules'), path.join(repo, 'node_modules'));
    git(repo, 'init', '-q', '-b', 'main');
    git(repo, 'config', 'user.name', 'Test');
    git(repo, 'config', 'user.email', 'test@example.invalid');
    git(repo, 'add', '-A');
    git(repo, 'commit', '-q', '-m', 'init');
    git(tmp, 'init', '-q', '--bare', remote);
    git(repo, 'remote', 'add', 'origin', remote);
    git(repo, 'push', '-q', '-u', 'origin', 'main');

    // 原图目录只有一张照片：仓库里原来的示例照片会被删掉，触发删除保险
    await mkdir(path.join(originals, 'test-series'), { recursive: true });
    await writeFile(
      path.join(originals, 'test-series', '01-a.jpg'),
      await sharp({ create: { width: 300, height: 200, channels: 3, background: '#a05030' } }).jpeg().toBuffer(),
    );
    // 正文里的注释（问题 13）：不能出现在网站上，连网页源代码里都不能有
    await writeFile(path.join(originals, '_site.md'), '---\n标题: 测试站\n---\n<!--\n这是写给自己看的注释甲\n-->\n首页介绍正文。<!-- 注释乙 -->\n');
    await writeFile(path.join(originals, 'test-series', '01-a.md'), '---\n标题: 照片甲\n---\n照片说明正文。\n\n<!-- 注释丙 -->\n');
  });

  after(async () => {
    if (tmp) await rm(tmp, { recursive: true, force: true });
  });

  it('删除保险的提示里有完整命令 npm run release -- --allow-delete', () => {
    const r = npmRun(['release', '--no-push']);
    assert.equal(r.status, 1, r.output);
    assert.match(r.output, /这样再运行一次：npm run release -- --allow-delete/);
    assert.equal(git(repo, 'rev-list', '--count', 'HEAD'), '1', '被拦下时没有提交');
  });

  it('npm run release --no-push --allow-delete：照常提交，但绝不推送', () => {
    const remoteBefore = git(remote, 'rev-parse', 'main');
    const r = npmRun(['release', '--no-push', '--allow-delete']);
    assert.equal(r.status, 0, r.output);
    assert.match(r.output, /下次请写成 npm run release -- --no-push --allow-delete（中间要有 --）/);
    assert.match(r.output, /✓ 已提交/);
    assert.match(r.output, /按 --no-push 的要求，没有推送/);
    assert.equal(git(repo, 'rev-list', '--count', 'HEAD'), '2', '本机多了一个提交');
    assert.equal(git(remote, 'rev-parse', 'main'), remoteBefore, '远程仓库没有收到任何东西');
  });

  it('问题 13：正文里的 <!-- --> 注释不会出现在构建出来的网页里', async () => {
    const html = await readFile(path.join(repo, 'dist', 'index.html'), 'utf8');
    assert.match(html, /首页介绍正文。/);
    assert.match(html, /照片说明正文。/);
    for (const secret of ['注释甲', '注释乙', '注释丙', '<!--']) assert.ok(!html.includes(secret), `网页里出现了「${secret}」`);
    const json = await readFile(path.join(repo, 'src', 'content', 'gallery.json'), 'utf8');
    for (const secret of ['注释甲', '注释乙', '注释丙']) assert.ok(!json.includes(secret), `数据里出现了「${secret}」`);
  });

  it('问题 14：没有远程仓库时，分清「已经提交到本机」和「这次没有新的提交」', async () => {
    git(repo, 'remote', 'remove', 'origin');
    const nothing = npmRun(['release']);
    assert.equal(nothing.status, 0, nothing.output);
    assert.match(nothing.output, /还没有设置远程仓库（GitHub），这次也没有新的提交，跳过推送/);
    await writeFile(
      path.join(originals, 'test-series', '02-b.jpg'),
      await sharp({ create: { width: 300, height: 200, channels: 3, background: '#3050a0' } }).jpeg().toBuffer(),
    );
    const committed = npmRun(['release']);
    assert.equal(committed.status, 0, committed.output);
    assert.match(committed.output, /还没有设置远程仓库（GitHub），这次的改动已经提交到本机，跳过推送/);
    git(repo, 'remote', 'add', 'origin', remote);
  });

  it('正确写法 npm run release -- --no-push 也不推送', () => {
    const remoteBefore = git(remote, 'rev-parse', 'main');
    const r = npmRun(['release', '--', '--no-push']);
    assert.equal(r.status, 0, r.output);
    assert.doesNotMatch(r.output, /下次请写成/);
    assert.match(r.output, /按 --no-push 的要求，没有推送/);
    assert.equal(git(remote, 'rev-parse', 'main'), remoteBefore);
  });
});
