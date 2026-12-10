#!/usr/bin/env node
// @ts-check
/**
 * npm run sync：按配置文件把 originals/ 里的照片同步到网站，然后在本地构建并检查。
 *
 *   npm run sync                              自动找原图目录和 originals/afterglow.json
 *   npm run sync -- --originals <目录>         指定原图目录（也可以用环境变量 AFTERGLOW_ORIGINALS）
 *   npm run sync -- --config <文件>            指定配置文件（也可以用环境变量 AFTERGLOW_CONFIG）
 *   npm run sync -- --force                   全部图片重新生成
 *   npm run sync -- --allow-delete            确认这次要删掉大量照片
 *   npm run sync -- --no-build                只同步，不构建
 *
 * 参数要写在 -- 后面。少写了 --，npm 会吞掉参数；这里会找回来并提醒（见 lib/cli-options.js）。
 * 退出码：0 成功；1 有错误（这时不要发布）。
 */
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PHOTO_PIPELINE } from '../site.config.mjs';
import { envWithoutSwallowedFlags, formatCommand, readOptions } from './lib/cli-options.js';
import { describeFailure } from './lib/crash.js';
import { holdLock } from './lib/lock.js';
import { ASK_DELETE_ENV, DELETE_DECLINED_EXIT, askYes, deletePrompt } from './lib/confirm-delete.js';
import { explainLoadFailure, preflight } from './lib/preflight.js';
import { displayPath, findOriginalsDir } from './lib/locate.js';
// 用到依赖（sharp、astro……）的模块在 main() 里检查过依赖之后再加载，见 lib/preflight.js

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** @type {Record<string, import('./lib/cli-options.js').Option>} */
const OPTIONS = {
  originals: { type: 'string' },
  config: { type: 'string' },
  force: { type: 'boolean' },
  'allow-delete': { type: 'boolean' },
  'no-build': { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
};
/** 被 release 调用时，提示里的命令写 release。 */
const COMMAND = process.env.AFTERGLOW_COMMAND === 'release' ? 'release' : 'sync';
const options = readOptions(COMMAND, OPTIONS);
const args = options.values;

/**
 * 运行一个命令。quiet 时只在失败时打印它的输出，成功时只打印最后几行。
 * @param {string} title @param {string[]} cmd @param {boolean} [quiet]
 */
function run(title, cmd, quiet = false) {
  console.log(`\n── ${title} ──`);
  const env = envWithoutSwallowedFlags();
  if (!quiet) return spawnSync(cmd[0], cmd.slice(1), { cwd: ROOT, env, stdio: 'inherit' }).status === 0;
  const result = spawnSync(cmd[0], cmd.slice(1), { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.replace(/npm notice.*\n/g, '').trimEnd();
  if (result.status === 0) {
    console.log(output.split('\n').slice(-3).join('\n'));
    return true;
  }
  console.log(output);
  return false;
}

async function main() {
  if (options.error) {
    console.error(`✗ ${options.error}`);
    return 1;
  }
  for (const note of options.notes) console.log(note);
  if (args.help) {
    console.log(
      [
        `用法：npm run ${COMMAND} -- [参数]（参数写在 -- 后面）`,
        '  --originals <目录>   指定原图目录',
        '  --config <文件>      指定配置文件（默认是原图目录里的 afterglow.json）',
        '  --force             全部图片重新生成',
        '  --allow-delete      确认这次要删掉大量照片',
        '  --no-build          只同步，不构建',
      ].join('\n'),
    );
    return 0;
  }
  const problems = preflight(ROOT);
  if (problems.length) {
    for (const p of problems) console.error(`✗ ${p}`);
    return 1;
  }
  // 同时只能跑一个（release 启动的 sync 用 release 的锁）
  const busy = holdLock(ROOT, COMMAND);
  if (busy) {
    console.error(`✗ ${busy}`);
    return 1;
  }
  /** @type {typeof import('./lib/sync.js')} */
  let core;
  /** @type {typeof import('./lib/problems.js')} */
  let fmt;
  /** @type {typeof import('./lib/config/read-config.js')} */
  let cfg;
  try {
    [core, fmt, cfg] = await Promise.all([import('./lib/sync.js'), import('./lib/problems.js'), import('./lib/config/read-config.js')]);
  } catch (error) {
    console.error(`✗ ${explainLoadFailure(error, ROOT)}`);
    return 1;
  }

  const explicitOriginals = /** @type {string | undefined} */ (args.originals) ?? process.env.AFTERGLOW_ORIGINALS;
  const originals = findOriginalsDir({ root: ROOT, explicit: explicitOriginals, command: COMMAND });
  if ('error' in originals) {
    console.error(`✗ ${originals.error}`);
    return 1;
  }
  const config = cfg.findConfigFile({ root: ROOT, config: /** @type {string | undefined} */ (args.config), originals: originals.dir });
  if ('error' in config) {
    console.error(`✗ ${config.error}`);
    return 1;
  }
  const configName = displayPath(ROOT, config.file);
  console.log(`── 同步 originals → 网站 ──\n原图目录：${originals.dir}\n配置文件：${configName}`);

  /** @type {Parameters<typeof core.syncSite>[0]} */
  const syncOptions = {
    root: ROOT,
    originalsDir: originals.dir,
    configFile: config.file,
    configName,
    settings: PHOTO_PIPELINE,
    force: Boolean(args.force),
    allowMassDelete: Boolean(args['allow-delete']),
    // 被 release 调用时，release 把它自己的完整命令（带着 --no-push 等）传过来
    allowDeleteCommand:
      process.env.AFTERGLOW_ALLOW_DELETE_COMMAND ??
      formatCommand('sync', { ...args, originals: explicitOriginals, 'allow-delete': true }, OPTIONS),
    log: (line) => console.log(line),
  };
  let report = await core.syncSite(syncOptions);

  // 双击「更新网站」运行时没法加 --allow-delete：删除保险拦下时在窗口里问，回答 y 才继续
  if (report.blockedDelete && process.env[ASK_DELETE_ENV] === '1') {
    const prompt = deletePrompt(report.blockedDelete);
    console.log(`\n${prompt.text}`);
    if (await askYes(prompt.question)) {
      console.log('好的，继续。');
      report = await core.syncSite({ ...syncOptions, allowMassDelete: true });
    } else {
      const others = report.problems.filter((p) => p.code !== 'sync.mass-delete' && p.code !== 'sync.catalog-unreadable');
      const otherLines = fmt.formatProblems(others, { maxWarnings: 10, moreHint: '运行 npm run config:check 看全部' });
      if (otherLines.length) console.log(`\n${otherLines.join('\n')}`);
      console.log('\n✗ 没有删除，这次什么都没改，也没有发布。');
      return DELETE_DECLINED_EXIT;
    }
  }

  // 被 release 调用时，把可能有损坏的照片交给 release，它在输出的结尾再列一次
  if (process.env.AFTERGLOW_REPORT_FILE) {
    writeFileSync(process.env.AFTERGLOW_REPORT_FILE, JSON.stringify({ possiblyDamaged: report.possiblyDamaged }));
  }
  const lines = fmt.formatProblems(report.problems, { maxWarnings: 10, moreHint: '运行 npm run config:check 看全部' });
  if (lines.length) console.log(`\n${lines.join('\n')}`);
  if (fmt.hasErrors(report.problems)) return 1;

  const c = report.changes;
  const parts = [
    c.added.length && `新增 ${c.added.length} 张`,
    c.updated.length && `更新 ${c.updated.length} 张`,
    c.removed.length && `删除 ${c.removed.length} 张`,
    c.textChanged && '文字或排序有改动',
  ].filter(Boolean);
  for (const id of c.removed) console.log(`  - ${id}`);
  console.log(
    `\n✓ 同步完成：${report.totals.series} 个系列，${report.totals.photos} 张照片。` +
      `${parts.length ? `这次${parts.join('，')}。` : '和上次相比没有变化。'}`,
  );

  if (args['no-build']) return 0;
  if (!run('构建网站', ['npx', 'astro', 'build'], true) || !run('检查构建结果', ['node', 'scripts/verify-dist.mjs'])) {
    console.error('\n✗ 构建或检查没通过，先不要发布');
    return 1;
  }
  console.log('\n✓ 本地构建和检查都通过了。用 npm run preview 可以在本机预览。');
  return 0;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (error) => {
    console.error(`\n${describeFailure(error)}`);
    process.exitCode = 1;
  },
);
