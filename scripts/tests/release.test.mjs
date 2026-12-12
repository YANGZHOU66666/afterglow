// @ts-check
/**
 * 一键发布的端到端测试（质检问题 5）：npm test
 *
 * 把当前代码复制到临时目录，建一个一次性的 git 仓库，再建一个本机的「假 GitHub」（裸仓库）当远程。
 * 只复制代码：仓库里用户的照片（catalog.json 和母版图）不复制，「上次发布」用自己准备的 8 张样例照片，
 * 所以用户网站上有几张照片、是什么照片，都不影响这个测试（M5 质检 E 轮第 7 项：少于 5 张时删除保险不拦，测试就对不上）。
 * 原图目录里放照片和 afterglow.json。然后照用户最容易写错的方式运行 npm run release --no-push --allow-delete
 *（少写了中间的 --），确认：没有推送、照常提交、删除保险照常生效、提示里有完整命令。
 * 不碰真实的仓库、originals/ 和网络。没有 git 或 npm 的电脑上跳过。
 */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, describe, it } from 'node:test';
import sharp from 'sharp';
import { config, jpeg, writeConfig } from './helpers.mjs';
import { BUSY_EXIT } from '../lib/lock.js';
import { CATALOG_FILE, MASTER_DIR } from '../../src/model/catalog-schema.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const has = (/** @type {string} */ cmd) => spawnSync(cmd, ['--version'], { encoding: 'utf8' }).status === 0;
const skip = has('git') && has('npm') ? false : '这台电脑没有 git 或 npm';

describe('npm run release（少写了 -- 的情况）', { skip, timeout: 600_000 }, () => {
  /** @type {string} */ let tmp;
  /** @type {string} */ let repo;
  /** @type {string} */ let remote;
  /** @type {string} */ let originals;

  /** @param {string} cwd @param {string[]} args */
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  /** @param {string[]} args @param {{ env?: Record<string, string>, input?: string }} [o] */
  const npmRun = (args, { env = {}, input } = {}) => {
    const out = spawnSync('npm', ['run', ...args], {
      cwd: repo,
      encoding: 'utf8',
      input,
      env: {
        ...process.env,
        AFTERGLOW_ORIGINALS: originals,
        npm_config_cache: path.join(tmp, 'npm-cache'),
        npm_config_update_notifier: 'false',
        ...env,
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

    // 当前代码（包括还没提交的改动）复制一份，依赖直接链接过去。用户的照片不复制（catalog.json 和母版图）
    // 已经删掉、但还没提交删除的文件也会列出来：只复制还在的。中文文件名不转义，不然会被当成不存在
    const isContent = (/** @type {string} */ f) => f === CATALOG_FILE || f.startsWith(`${MASTER_DIR}/`);
    const files = git(ROOT, '-c', 'core.quotePath=false', 'ls-files', '-co', '--exclude-standard')
      .split('\n')
      .filter((f) => f && !isContent(f) && existsSync(path.join(ROOT, f)));
    for (const f of files) await cp(path.join(ROOT, f), path.join(repo, f));
    await symlink(path.join(ROOT, 'node_modules'), path.join(repo, 'node_modules'));

    // 「上次发布」：8 张样例照片，照第一次发布的样子 sync 一次（没有 catalog.json）
    const seed = path.join(tmp, 'seed');
    const seedIds = ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'];
    await mkdir(path.join(seed, 'sample'), { recursive: true });
    for (const [i, id] of seedIds.entries()) await writeFile(path.join(seed, 'sample', `${id}.jpg`), await jpeg(`#3060${i}0`, { width: 300, height: 200 }));
    await writeConfig(seed, config({ sample: seedIds }));
    const seeded = npmRun(['sync', '--', '--no-build'], { env: { AFTERGLOW_ORIGINALS: seed } });
    assert.equal(seeded.status, 0, seeded.output);
    assert.match(seeded.output, /✓ 同步完成：1 个系列，8 张照片。/, seeded.output);

    git(repo, 'init', '-q', '-b', 'main');
    git(repo, 'config', 'user.name', 'Test');
    git(repo, 'config', 'user.email', 'test@example.invalid');
    git(repo, 'add', '-A');
    git(repo, 'commit', '-q', '-m', 'init');
    git(tmp, 'init', '-q', '--bare', remote);
    git(repo, 'remote', 'add', 'origin', remote);
    git(repo, 'push', '-q', '-u', 'origin', 'main');

    // 原图目录有 6 张照片、和「上次发布」的样例照片完全不同：原来的 8 张都会被删掉，触发删除保险
    await mkdir(path.join(originals, 'test-series'), { recursive: true });
    for (const n of [1, 2, 3, 4, 5, 6]) await writeFile(path.join(originals, 'test-series', `0${n}-a.jpg`), await jpeg(`#a0503${n}`, { width: 300, height: 200 }));
    // 没写进配置的照片（草稿）：不发布
    await writeFile(path.join(originals, 'test-series', '99-draft.jpg'), await jpeg('#000000', { width: 300, height: 200 }));
    await writeConfig(originals, {
      ...config({ 'test-series': ['01-a', '02-a', '03-a', '04-a', '05-a', '06-a'] }),
      site: { title: '测试站', languages: ['zh', 'en'] },
      series: [{ id: 'test-series', title: { zh: '测试系列', en: 'Test Series' }, intro: '系列介绍正文。', photos: ['01-a', '02-a', '03-a', '04-a', '05-a', '06-a'] }],
    });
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

  it('另一个窗口正在更新（锁还在、进程还在）：说「已经在更新了」，什么都不动（独立审查第 4 条）', async () => {
    const lock = path.join(repo, '.cache', 'update.lock');
    await mkdir(path.dirname(lock), { recursive: true });
    await writeFile(lock, JSON.stringify({ pid: process.pid, command: 'release', at: Date.now() }));
    for (const args of [['release', '--', '--no-push', '--allow-delete'], ['sync', '--', '--allow-delete', '--no-build']]) {
      const r = npmRun(args);
      assert.equal(r.status, BUSY_EXIT, `退出码 ${BUSY_EXIT}：「更新网站.command」只说「等上一个窗口跑完」\n${r.output}`);
      assert.match(r.output, /✗ 已经在更新了，请等上一个窗口跑完（npm run release 从 \d\d:\d\d 开始运行，进程号 \d+）。如果确定没有别的窗口在跑，删掉 \.cache\/update\.lock 再试。/);
    }
    assert.equal(git(repo, 'rev-list', '--count', 'HEAD'), '1', '没有提交');
    assert.equal(git(repo, 'status', '--porcelain', '--', 'src'), '', '仓库里的内容没动');
    await rm(lock);
  });

  it('双击「更新网站」时删除保险在窗口里问：列出要删哪几张；不回答 y 就什么都不改（独立审查第 8 条）', () => {
    const r = npmRun(['release', '--', '--no-push'], { env: { AFTERGLOW_ASK_DELETE: '1' }, input: 'n\n' });
    assert.equal(r.status, 3, `选了不删：不算出错，但退出码不是 0\n${r.output}`);
    assert.match(r.output, /这次会从网站上删掉 8 张照片（原来共 8 张）：\n {2}- s1\n {2}- s2\n/);
    assert.match(r.output, /确定要从网站上删掉这些照片吗？输入 y 回车就删；直接回车就不删，这次什么都不改：/);
    assert.deepEqual(r.output.split('\n').filter((l) => l.includes('✗')), ['✗ 没有删除，这次什么都没改，也没有发布。'], '只说这一句');
    assert.doesNotMatch(r.output, /同步或检查没通过|按上面的提示/);
    assert.ok(!r.output.includes('--allow-delete'), '不叫双击的人加参数');
    assert.equal(git(repo, 'rev-list', '--count', 'HEAD'), '1', '没有提交');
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
    assert.equal(existsSync(path.join(repo, '.cache', 'update.lock')), false, '跑完不留锁');
  });

  it('配置里的文字进了两种语言的网页；缺英文的退回中文并带 lang；没写进配置的照片不发布', async () => {
    const zh = await readFile(path.join(repo, 'dist', 'test-series', 'index.html'), 'utf8');
    assert.match(zh, /<html lang="zh-CN"/);
    assert.match(zh, /测试系列/);
    assert.match(zh, /系列介绍正文。/);
    const en = await readFile(path.join(repo, 'dist', 'en', 'test-series', 'index.html'), 'utf8');
    assert.match(en, /<html lang="en"/);
    assert.match(en, /Test Series/);
    assert.match(en, /lang="zh-CN"[^>]*>系列介绍正文。/);
    const catalog = await readFile(path.join(repo, 'src', 'content', 'catalog.json'), 'utf8');
    assert.ok(!catalog.includes('99-draft'), '草稿照片不进发布数据');
    assert.ok(!git(repo, 'ls-files').includes('99-draft'), '草稿照片不进仓库');
  });

  it('问题 14：没有远程仓库时，分清「已经提交到本机」和「这次没有新的提交」', async () => {
    git(repo, 'remote', 'remove', 'origin');
    const nothing = npmRun(['release']);
    assert.equal(nothing.status, 0, nothing.output);
    assert.match(nothing.output, /还没有设置远程仓库（GitHub），这次也没有新的提交，跳过推送/);
    await writeFile(path.join(originals, 'test-series', '07-b.jpg'), await jpeg('#3050a0', { width: 300, height: 200 }));
    await writeConfig(originals, config({ 'test-series': ['01-a', '02-a', '03-a', '04-a', '05-a', '06-a', '07-b'] }));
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

  it('M5 质检 D 轮问题 2：换了一张照片的图（文件名不变）：sync 说「更新 1 张」，提交说明也是「更新 1 张照片」', async () => {
    // 杂点图：和原来的纯色图完全不像，git 认不出是同一张（不会当成改名）
    const noisy = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#808080', noise: { type: 'gaussian', mean: 128, sigma: 60 } } }).jpeg().toBuffer();
    await writeFile(path.join(originals, 'test-series', '03-a.jpg'), noisy);
    const r = npmRun(['release', '--', '--no-push']);
    assert.equal(r.status, 0, r.output);
    assert.match(r.output, /✓ 同步完成：1 个系列，7 张照片。这次更新 1 张。\n/);
    assert.match(r.output, /✓ 已提交：内容更新：更新 1 张照片\n/);
    assert.equal(git(repo, 'log', '-1', '--format=%s'), '内容更新：更新 1 张照片');
    const files = git(repo, 'show', '--name-status', '--format=', 'HEAD');
    assert.match(files, /^A\tsrc\/assets\/photos\/03-a\.[0-9a-f]{8}\.jpg$/m, '前提：git 看到的是加了一个文件……');
    assert.match(files, /^D\tsrc\/assets\/photos\/03-a\.[0-9a-f]{8}\.jpg$/m, '……删了一个文件');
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
    await writeFile(path.join(originals, 'other', '01.jpg'), await jpeg('#208060', { width: 300, height: 200 }));
    await writeConfig(originals, config({ other: ['01'] }));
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
    // 先发布 6 张，再指向另一个只有一张照片的原图目录（选错了目录）
    for (const n of [2, 3, 4, 5, 6]) await writeFile(path.join(originals, 'other', `0${n}.jpg`), await jpeg(`#20806${n}`, { width: 300, height: 200 }));
    await writeConfig(originals, config({ other: ['01', '02', '03', '04', '05', '06'] }));
    const restored = npmRun(['sync', '--', '--allow-delete', '--no-build']);
    assert.equal(restored.status, 0, restored.output);
    const empty = path.join(tmp, "另一个 '原图' 目录!"); // 问题 21：带单引号和 !
    await mkdir(empty, { recursive: true });
    await writeFile(path.join(empty, 'x.jpg'), await jpeg('#102030', { width: 300, height: 200 }));
    await writeConfig(empty, config({ x: ['x'] }));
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

  it('双击「更新网站」时删除保险在窗口里问，回答 y：照常删掉、发布（独立审查第 8 条）', async () => {
    const back = npmRun(['sync', '--', '--allow-delete', '--no-build']);
    assert.equal(back.status, 0, back.output);
    const empty = path.join(tmp, "另一个 '原图' 目录!");
    const r = npmRun(['sync', '--', '--originals', empty, '--no-build'], { env: { AFTERGLOW_ASK_DELETE: '1' }, input: 'y\n' });
    assert.equal(r.status, 0, r.output);
    assert.match(r.output, /这次会从网站上删掉 6 张照片（原来共 6 张）：\n {2}- 01\n {2}- 02\n {2}- 03\n {2}- 04\n {2}- 05\n {2}- 06\n/);
    assert.match(r.output, /好的，继续。/);
    assert.ok(!r.output.includes('--allow-delete'), r.output);
    const catalog = JSON.parse(await readFile(path.join(repo, 'src', 'content', 'catalog.json'), 'utf8'));
    assert.deepEqual(catalog.photos.map((/** @type {{ id: string }} */ p) => p.id), ['x']);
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
    const data = await sharp(raw, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 92 }).toBuffer();
    const at = Math.floor(data.length * where);
    return data.fill(0, at, at + 20_000);
  }
  /** 输出里某段文字之后的部分 @param {string} output @param {string} marker */
  const after_ = (output, marker) => {
    const i = output.lastIndexOf(marker);
    assert.ok(i >= 0, `输出里没有「${marker}」：\n${output}`);
    return output.slice(i + marker.length);
  };

  it('问题 23：release -- --no-push：可能有损坏的照片在输出结尾再列一次，提示用 npm run preview 看', async () => {
    await writeFile(path.join(originals, 'other', '02-damaged.jpg'), await damagedJpeg(1 / 3));
    await writeConfig(originals, config({ other: ['01', '02', '03', '04', '05', '06', '02-damaged'] }));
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

  it('C1：GitHub 上本来就是最新的（重新处理了，但结果一样）：结尾说「请打开网站看一下」，不说「请等网站更新后」', () => {
    const r = npmRun(['release', '--', '--force']);
    assert.equal(r.status, 0, r.output);
    const tail = after_(r.stdout, 'GitHub 上已经是最新的，不用推送');
    assert.match(tail, /! 已经发布。这 1 张照片可能有损坏，请打开网站看一下显示是否正常；有花屏或者错位的话，重新导出一份放进来，再运行一次 npm run release：/);
    assert.doesNotMatch(tail, /请等网站更新后|npm run preview/);
    assert.equal(tail.trim().split('\n').at(-1)?.trim(), '! other/02-damaged.jpg');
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
