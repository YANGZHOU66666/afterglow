// @ts-check
/**
 * 依赖没装、Node 太旧、没有 git 时的提示（质检问题 8）：npm test
 *
 * 照新手最容易遇到的情况：刚拿到代码、还没运行 npm ci 就运行 npm run sync / release。
 * 要看到中文的「先运行 npm ci」，而不是英文堆栈。
 */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, describe, it } from 'node:test';
import { preflight } from '../lib/preflight.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

describe('preflight', () => {
  /** @type {string} */ let tmp;
  before(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'afterglow-preflight-'));
    await writeFile(
      path.join(tmp, 'package.json'),
      JSON.stringify({ engines: { node: '>=22.23.4' }, dependencies: { astro: '1', sharp: '1' }, devDependencies: { exifr: '1' } }),
    );
  });
  after(() => rm(tmp, { recursive: true, force: true }));

  it('依赖没装：列出缺了什么，告诉用户在哪个文件夹运行 npm ci', () => {
    const [problem, ...rest] = preflight(tmp, { nodeVersion: 'v24.0.0' });
    assert.equal(rest.length, 0);
    assert.match(problem, /^还没有安装依赖（缺少 astro、sharp、exifr）/);
    assert.ok(problem.includes(`cd "${tmp}"`));
    assert.match(problem, /npm ci/);
  });

  it('依赖都在、版本够新：没有问题', async () => {
    for (const d of ['astro', 'sharp', 'exifr']) {
      await mkdir(path.join(tmp, 'node_modules', d), { recursive: true });
      await writeFile(path.join(tmp, 'node_modules', d, 'package.json'), '{}');
    }
    assert.deepEqual(preflight(tmp, { nodeVersion: 'v22.23.4' }), []);
    assert.deepEqual(preflight(tmp, { nodeVersion: 'v24.18.0' }), []);
  });

  it('Node.js 太旧：说出现在的版本和需要的版本', () => {
    const [problem] = preflight(tmp, { nodeVersion: 'v22.9.0' });
    assert.match(problem, /^Node\.js 版本太旧：现在是 v22\.9\.0，需要 22\.23\.4 以上/);
    assert.equal(preflight(tmp, { nodeVersion: 'v20.20.0' }).length, 1);
  });
});

describe('没运行 npm ci 就运行命令', () => {
  /** @type {string} */ let tmp;
  /** @type {string} */ let bare;
  /** @type {string} */ let linked;

  before(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'afterglow-fresh-'));
    bare = path.join(tmp, 'bare');
    linked = path.join(tmp, 'linked');
    const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
      .split('\n')
      .filter((f) => f && existsSync(path.join(ROOT, f))); // 删掉了、还没提交删除的文件也会列出来
    for (const f of files) {
      await cp(path.join(ROOT, f), path.join(bare, f));
      await cp(path.join(ROOT, f), path.join(linked, f));
    }
    await symlink(path.join(ROOT, 'node_modules'), path.join(linked, 'node_modules'));
  });
  after(() => rm(tmp, { recursive: true, force: true }));

  for (const script of ['sync', 'release']) {
    it(`node scripts/${script}.mjs：中文提示先运行 npm ci，没有英文堆栈`, () => {
      const r = spawnSync(process.execPath, [`scripts/${script}.mjs`], { cwd: bare, encoding: 'utf8' });
      const output = `${r.stdout}${r.stderr}`;
      assert.equal(r.status, 1, output);
      assert.match(output, /✗ 还没有安装依赖（缺少 .*）。先在终端里运行下面两行/);
      assert.match(output, /npm ci/);
      assert.doesNotMatch(output, /ERR_MODULE_NOT_FOUND|Cannot find package|at .*\.mjs:\d+/);
    });
  }

  it('release：没有 git 时说明怎么装', async () => {
    // PATH 里只放一个空文件夹：找不到 git（脚本自己用 process.execPath 运行 node）
    const emptyBin = path.join(tmp, 'empty-bin');
    await mkdir(emptyBin, { recursive: true });
    const r = spawnSync(process.execPath, ['scripts/release.mjs'], {
      cwd: linked,
      encoding: 'utf8',
      env: { ...process.env, PATH: emptyBin },
    });
    const output = `${r.stdout}${r.stderr}`;
    assert.equal(r.status, 1, output);
    assert.match(output, /没找到 git。Mac 上在终端里运行 xcode-select --install/);
  });
});
