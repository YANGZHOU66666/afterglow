// @ts-check
/**
 * 命令参数（质检问题 5）：npm test
 *
 * npm run release --no-push 少写了中间的 --，npm 会把参数吞掉。脚本要从 npm 留下的环境变量里找回来，
 * 照用户的意思办（绝不能因此推送），并提醒下次加上 --。
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { envWithoutSwallowedFlags, formatCommand, readOptions, shellQuote } from '../lib/cli-options.mjs';

/** @type {Record<string, import('../lib/cli-options.mjs').Option>} */
const RELEASE = {
  'no-push': { type: 'boolean' },
  originals: { type: 'string' },
  force: { type: 'boolean' },
  'allow-delete': { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
};
/** @param {string[]} argv @param {Record<string, string>} [env] */
const read = (argv, env = {}) => readOptions('release', RELEASE, { argv, env });

describe('readOptions', () => {
  it('正确写法（-- 后面的参数）照常读，不提示', () => {
    assert.deepEqual(read(['--no-push', '--allow-delete', '--originals', '/x']), {
      values: { 'no-push': true, 'allow-delete': true, originals: '/x' },
      notes: [],
    });
  });

  it('少写了 --：从 npm 留下的环境变量里找回来，并提醒完整写法', () => {
    const noPush = read([], { npm_config_push: '' });
    assert.equal(noPush.values['no-push'], true);
    assert.match(noPush.notes[0], /下次请写成 npm run release -- --no-push（中间要有 --）/);
    assert.equal(read([], { npm_config_push: 'false' }).values['no-push'], true, '--push=false');
    assert.equal(read([], { npm_config_allow_delete: 'true' }).values['allow-delete'], true);
    assert.equal(read([], { npm_config_force: 'true' }).values.force, true);
    assert.equal(read(['/tmp/x'], { npm_config_originals: 'true' }).values.originals, '/tmp/x');
    assert.equal(read([], { npm_config_originals: '/tmp/y' }).values.originals, '/tmp/y');
  });

  it('和这两个命令无关的 npm 设置不当回事', () => {
    assert.deepEqual(read([], { npm_config_cache: '/c', npm_config_push: 'true', npm_config_allow_delete: '' }).values, {});
  });

  it('写错的参数：中文报错，列出能用的参数', () => {
    assert.match(read(['--nopush']).error ?? '', /^不认识的参数「--nopush」。可以用的参数：--no-push、/);
    assert.match(read(['x']).error ?? '', /^多了参数「x」/);
    assert.match(read(['--originals']).error ?? '', /^参数「--originals」后面要写一个值/);
    assert.match(read([], { npm_config_originals: 'true' }).error ?? '', /^参数「--originals」后面要写一个值/);
  });

  it('交给子进程前去掉这些环境变量', () => {
    const env = envWithoutSwallowedFlags({ npm_config_push: '', npm_config_force: 'true', npm_config_build: '', npm_config_cache: '/c', PATH: '/bin' });
    assert.deepEqual(env, { npm_config_cache: '/c', PATH: '/bin' });
  });
});

describe('用真的 npm 验证上面的假设', () => {
  const npm = spawnSync('npm', ['--version'], { encoding: 'utf8' });
  const skip = npm.status === 0 ? false : '这台电脑没有 npm';

  it('npm run x --no-push / --allow-delete / --originals <目录> 都能找回来', { skip }, async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'afterglow-npm-'));
    try {
      const lib = fileURLToPath(new URL('../lib/cli-options.mjs', import.meta.url));
      await writeFile(
        path.join(dir, 'package.json'),
        JSON.stringify({ name: 'probe', version: '1.0.0', private: true, scripts: { show: 'node show.mjs' } }),
      );
      await writeFile(
        path.join(dir, 'show.mjs'),
        `import { readOptions } from ${JSON.stringify(lib)};\n` +
          `const o = ${JSON.stringify(RELEASE)};\n` +
          `console.log('RESULT' + JSON.stringify(readOptions('release', o)));\n`,
      );
      /** @param {string[]} args */
      const run = (args) => {
        const out = spawnSync('npm', ['run', 'show', ...args], {
          cwd: dir,
          encoding: 'utf8',
          env: { ...process.env, npm_config_cache: path.join(dir, '.npm-cache'), npm_config_update_notifier: 'false' },
        });
        const line = out.stdout.split('\n').find((l) => l.startsWith('RESULT'));
        assert.ok(line, out.stdout + out.stderr);
        return JSON.parse(line.slice('RESULT'.length));
      };
      assert.equal(run(['--no-push']).values['no-push'], true);
      assert.equal(run(['--push=false']).values['no-push'], true);
      assert.equal(run(['--allow-delete']).values['allow-delete'], true);
      assert.equal(run(['--originals', '/tmp/x']).values.originals, '/tmp/x');
      assert.deepEqual(run(['--', '--no-push']), { values: { 'no-push': true }, notes: [] });
      assert.deepEqual(run([]), { values: {}, notes: [] });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('formatCommand：删除保险提示里的命令（问题 16）', () => {
  it('带上这次的其他参数，--allow-delete 放在最后，--help 不带', () => {
    assert.equal(formatCommand('release', { 'no-push': true, 'allow-delete': true }, RELEASE), 'npm run release -- --no-push --allow-delete');
    assert.equal(
      formatCommand('release', { originals: '/Volumes/硬盘/原图', force: true, 'no-push': true, help: true, 'allow-delete': true }, RELEASE),
      "npm run release -- --no-push --originals '/Volumes/硬盘/原图' --force --allow-delete",
    );
    assert.equal(formatCommand('release', { 'allow-delete': true }, RELEASE), 'npm run release -- --allow-delete');
  });

  /** 路径里各种麻烦的字符 */
  const TRICKY = ['/a/b', '/某个 空文件夹', '/x/"引号"/$HOME/`echo`/a\\b', "/it's", "/hi!there", "/a'!'b/!!", '/100%/~/*?[x]', '/tab\there'];

  it('加了引号的路径交给 sh 后原样还原（空格、中文、引号、$、反引号、反斜杠、单引号、!）', () => {
    for (const value of TRICKY) {
      const out = spawnSync('/bin/sh', ['-c', `printf %s ${shellQuote(value)}`], { encoding: 'utf8' });
      assert.equal(out.stdout, value);
    }
  });

  it('问题 21：粘贴到交互式终端（zsh、bash）也能原样运行，! 不会被当成历史命令展开', () => {
    // 交互式 shell 才会做「历史命令」展开（双引号里的 ! 会报 event not found），所以用 -i 从标准输入读命令。
    // 终端默认是 UTF-8 环境；不设的话 bash 3.2 的行编辑会把中文字节当成快捷键，和引号无关
    const shells = [
      ['zsh', ['-f', '-i']],
      ['bash', ['--norc', '--noprofile', '-i']],
    ].filter(([cmd]) => spawnSync(String(cmd), ['-c', 'exit 0']).status === 0);
    assert.ok(shells.length > 0, '至少要有 zsh 或 bash');
    for (const [cmd, args] of shells) {
      // 制表符从标准输入读进交互式 shell 会触发补全（粘贴到真终端不会），这里不测它，上面的 sh 测试里有
      for (const value of TRICKY.filter((v) => !v.includes('\t'))) {
        const script = `printf '<<%s>>' ${shellQuote(value)}\nexit\n`;
        const out = spawnSync(String(cmd), /** @type {string[]} */ (args), { input: script, encoding: 'utf8', env: { ...process.env, HISTFILE: '/dev/null', LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8' } });
        const all = `${out.stdout}${out.stderr}`;
        assert.doesNotMatch(all, /event not found/, `${cmd}：${value}`);
        assert.ok(out.stdout.includes(`<<${value}>>`), `${cmd} 还原的值不对：${value}\n${all}`);
      }
    }
  });
});
