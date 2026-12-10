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
    // stdout 单独留一份：git push 的进度写在 stderr 里，拼在一起时会跑到最后
    return { status: out.status, output: `${out.stdout}${out.stderr}`, stdout: out.stdout };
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

  it('删除保险的提示里有完整命令，并且带着这次的 --no-push 和原图目录（问题 5、16）', () => {
    const r = npmRun(['release', '--no-push']);
    assert.equal(r.status, 1, r.output);
    assert.ok(
      r.output.includes(`这样再运行一次：npm run release -- --no-push --originals ${originals} --allow-delete`),
      r.output,
    );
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
  /** 从输出里取出「这样再运行一次：」后面的命令 @param {string} output */
  const suggested = (output) => {
    const m = output.match(/这样再运行一次：(npm run .+)$/m);
    assert.ok(m, output);
    return m[1].trim();
  };
  /** 像用户一样把命令复制到终端运行（交给 sh 解析引号） @param {string} command */
  const runInShell = (command) => {
    const out = spawnSync('/bin/sh', ['-c', command], {
      cwd: repo,
      encoding: 'utf8',
      env: { ...process.env, npm_config_cache: path.join(tmp, 'npm-cache'), npm_config_update_notifier: 'false' },
    });
    return { status: out.status, output: `${out.stdout}${out.stderr}` };
  };

  it('问题 16：照着删除保险的提示复制运行 release：放行删除，但仍然不推送', async () => {
    await rm(path.join(originals, 'test-series'), { recursive: true });
    await mkdir(path.join(originals, 'other'), { recursive: true });
    const before = Number(git(repo, 'rev-list', '--count', 'HEAD'));
    const remoteBefore = git(remote, 'rev-parse', 'main');
    const blocked = npmRun(['release', '--', '--no-push']);
    assert.equal(blocked.status, 1, blocked.output);
    const command = suggested(blocked.output);
    assert.match(command, /^npm run release -- --no-push --originals .* --allow-delete$/);

    const r = runInShell(command);
    assert.equal(r.status, 0, r.output);
    assert.match(r.output, /按 --no-push 的要求，没有推送/);
    assert.equal(Number(git(repo, 'rev-list', '--count', 'HEAD')), before + 1, '本机提交了');
    assert.equal(git(remote, 'rev-parse', 'main'), remoteBefore, '远程仓库没有收到任何东西');
  });

  it('问题 16、21：sync 用 --originals 指定目录（路径带空格、单引号、!）时，提示的命令带着同一个目录', async () => {
    // 先恢复一张照片，再指向一个空文件夹
    await writeFile(
      path.join(originals, 'other', '01.jpg'),
      await sharp({ create: { width: 300, height: 200, channels: 3, background: '#208060' } }).jpeg().toBuffer(),
    );
    assert.equal(npmRun(['sync', '--', '--allow-delete', '--no-build']).status, 0);
    const empty = path.join(tmp, "空的 '原图' 目录!"); // 问题 21：带单引号和 !
    await mkdir(empty, { recursive: true });
    const blocked = spawnSync('npm', ['run', 'sync', '--', '--originals', empty, '--no-build'], {
      cwd: repo,
      encoding: 'utf8',
      env: { ...process.env, AFTERGLOW_ORIGINALS: '', npm_config_cache: path.join(tmp, 'npm-cache'), npm_config_update_notifier: 'false' },
    });
    const output = `${blocked.stdout}${blocked.stderr}`;
    assert.equal(blocked.status, 1, output);
    const command = suggested(output);
    assert.equal(command, `npm run sync -- --originals '${empty.replace(/'/g, "'\\''")}' --no-build --allow-delete`);
    const r = runInShell(command);
    assert.equal(r.status, 0, r.output);
    assert.ok(r.output.includes(`原图目录：${empty}`), '用的是同一个目录');
  });
  /**
   * 中间数据损坏（补零）的 JPEG：照常处理，但会提醒「可能有损坏」（问题 17）
   * @param {number} where 补零的位置（占文件长度的比例）
   */
  async function damagedJpeg(where) {
    const [w, h] = [2400, 1600];
    const raw = Buffer.alloc(w * h * 3);
    let seed = 7;
    for (let i = 0; i < raw.length; i++) {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      raw[i] = ((i % (w * 3)) / 10 + (seed >>> 28)) & 0xff;
    }
    const jpeg = await sharp(raw, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 92 }).toBuffer();
    const at = Math.floor(jpeg.length * where);
    return jpeg.fill(0, at, at + 20_000);
  }
  /** 输出里某段文字之后的部分 @param {string} output @param {string} marker */
  const after_ = (output, marker) => {
    const i = output.lastIndexOf(marker);
    assert.ok(i >= 0, `输出里没有「${marker}」：\n${output}`);
    return output.slice(i + marker.length);
  };

  it('问题 23：release -- --no-push：可能有损坏的照片在输出结尾再列一次，提示用 npm run preview 看', async () => {
    await writeFile(path.join(originals, 'other', '02-damaged.jpg'), await damagedJpeg(1 / 3));
    const r = npmRun(['release', '--', '--no-push']);
    assert.equal(r.status, 0, r.output);
    const tail = after_(r.stdout, '按 --no-push 的要求，没有推送');
    assert.match(tail, /! 还没有发布。这 1 张照片可能有损坏，请用 npm run preview 看一下显示是否正常/);
    assert.match(tail, /^ {2}! other\/02-damaged\.jpg$/m);
    assert.doesNotMatch(tail, /已经发布|01\.jpg/, '只列可能有损坏的那张');
    assert.equal(tail.trim().split('\n').at(-1)?.trim(), '! other/02-damaged.jpg', '是输出的最后几行');
  });

  it('问题 23：release 推送了：结尾写「已经发布，请打开网站看一下」；没有改动时不再提醒', async () => {
    await writeFile(path.join(originals, 'other', '02-damaged.jpg'), await damagedJpeg(1 / 2)); // 改过：重新检查
    const r = npmRun(['release']);
    assert.equal(r.status, 0, r.output);
    assert.equal(git(remote, 'rev-parse', 'main'), git(repo, 'rev-parse', 'HEAD'), '推送到了（本机的假 GitHub）');
    const tail = after_(r.stdout, '✓ 已推送');
    assert.match(tail, /! 已经发布。这 1 张照片可能有损坏，请等网站更新后打开网站看一下显示是否正常；有花屏或者错位的话，重新导出一份放进来，再运行一次 npm run release/);
    assert.doesNotMatch(tail, /npm run preview/, '已经发布了，不再让用户去本机预览');
    assert.equal(tail.trim().split('\n').at(-1)?.trim(), '! other/02-damaged.jpg');

    const again = npmRun(['release']);
    assert.equal(again.status, 0, again.output);
    assert.match(again.output, /GitHub 上已经是最新的/);
    assert.doesNotMatch(again.output, /可能有损坏/, '没改过的照片不再检查，也不再提醒');
  });
  it('问题 23：推送失败时也按「还没有发布」提醒', async () => {
    await writeFile(path.join(originals, 'other', '02-damaged.jpg'), await damagedJpeg(2 / 3));
    git(repo, 'remote', 'set-url', 'origin', path.join(tmp, '不存在的远程仓库.git'));
    try {
      const r = npmRun(['release']);
      assert.equal(r.status, 1, r.output);
      assert.match(r.output, /推送失败。内容已经提交在本机/);
      assert.match(after_(r.stdout, '── 推送 ──'), /! 还没有发布。这 1 张照片可能有损坏，请用 npm run preview 看一下/);
    } finally {
      git(repo, 'remote', 'set-url', 'origin', remote);
    }
  });
});
