#!/usr/bin/env node
// @ts-check
/**
 * npm run sync：把 originals/ 文件夹同步到网站，然后在本地构建并检查。
 *
 *   npm run sync                              自动找原图目录
 *   npm run sync -- --originals <目录>         指定原图目录（也可以用环境变量 AFTERGLOW_ORIGINALS）
 *   npm run sync -- --force                   全部图片重新生成
 *   npm run sync -- --allow-delete            确认这次要删掉大量照片
 *   npm run sync -- --no-build                只同步，不构建
 *
 * 参数要写在 -- 后面。少写了 --，npm 会吞掉参数；这里会找回来并提醒（见 lib/cli-options.mjs）。
 * 退出码：0 成功；1 有错误（这时不要发布）。
 */
import { spawnSync } from 'node:child_process';
import { existsSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PHOTO_PIPELINE } from '../site.config.mjs';
import { envWithoutSwallowedFlags, formatCommand, readOptions } from './lib/cli-options.mjs';
import { explainLoadFailure, preflight } from './lib/preflight.mjs';
// 用到依赖（sharp、astro……）的模块在 main() 里检查过依赖之后再加载，见 lib/preflight.mjs

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** @type {Record<string, import('./lib/cli-options.mjs').Option>} */
const OPTIONS = {
  originals: { type: 'string' },
  force: { type: 'boolean' },
  'allow-delete': { type: 'boolean' },
  'no-build': { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
};
/** 被 release 调用时，提示里的命令写 release。 */
const COMMAND = process.env.AFTERGLOW_COMMAND === 'release' ? 'release' : 'sync';
const options = readOptions(COMMAND, OPTIONS);
const args = options.values;

/** @param {string} child @param {string} parent */
function isInside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * 原图目录：--originals > 环境变量 AFTERGLOW_ORIGINALS > 从仓库往上逐级找名叫 originals 的文件夹。
 * 往上找是因为仓库可能在 photo gallery/photos，也可能在 photo gallery/work/m0。
 */
function resolveOriginalsDir(explicit = /** @type {string | undefined} */ (args.originals) ?? process.env.AFTERGLOW_ORIGINALS) {
  let dir;
  if (explicit) {
    dir = path.resolve(explicit);
  } else {
    for (let d = path.dirname(ROOT); ; d = path.dirname(d)) {
      const candidate = path.join(d, 'originals');
      if (existsSync(candidate) && statSync(candidate).isDirectory()) {
        dir = candidate;
        break;
      }
      if (path.dirname(d) === d) break;
    }
  }
  if (!dir || !existsSync(dir) || !statSync(dir).isDirectory()) {
    throw new Error(
      `找不到原图目录${dir ? `：${dir}` : ''}。用 npm run ${COMMAND} -- --originals <目录> 或环境变量 AFTERGLOW_ORIGINALS 指定`,
    );
  }
  if (isInside(dir, ROOT)) throw new Error(`原图目录 ${dir} 在仓库里面。原图不能进仓库，请放在仓库外。`);
  return dir;
}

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
    process.exitCode = 1;
    return;
  }
  for (const note of options.notes) console.log(note);
  if (args.help) {
    console.log(
      [
        '用法：npm run sync -- [参数]（参数写在 -- 后面）',
        '  --originals <目录>   指定原图目录',
        '  --force             全部图片重新生成',
        '  --allow-delete      确认这次要删掉大量照片',
        '  --no-build          只同步，不构建',
      ].join('\n'),
    );
    return;
  }
  const problems = preflight(ROOT);
  if (problems.length) {
    for (const p of problems) console.error(`✗ ${p}`);
    process.exitCode = 1;
    return;
  }
  /** @type {typeof import('./lib/sync-core.mjs')} */
  let core;
  try {
    core = await import('./lib/sync-core.mjs');
  } catch (error) {
    console.error(`✗ ${explainLoadFailure(error, ROOT)}`);
    process.exitCode = 1;
    return;
  }

  const originalsDir = resolveOriginalsDir();
  console.log(`── 同步 originals → 网站 ──\n原图目录：${originalsDir}`);

  const report = await core.syncGallery({
    root: ROOT,
    originalsDir,
    settings: PHOTO_PIPELINE,
    force: Boolean(args.force),
    allowMassDelete: Boolean(args['allow-delete']),
    // 被 release 调用时，release 把它自己的完整命令（带着 --no-push 等）传过来
    allowDeleteCommand:
      process.env.AFTERGLOW_ALLOW_DELETE_COMMAND ??
      formatCommand(
        'sync',
        { ...args, originals: /** @type {string | undefined} */ (args.originals) ?? process.env.AFTERGLOW_ORIGINALS, 'allow-delete': true },
        OPTIONS,
      ),
    log: (line) => console.log(line),
  });

  // 被 release 调用时，把可能有损坏的照片交给 release，它在输出的结尾再列一次
  if (process.env.AFTERGLOW_REPORT_FILE) {
    writeFileSync(process.env.AFTERGLOW_REPORT_FILE, JSON.stringify({ possiblyDamaged: report.possiblyDamaged }));
  }
  for (const w of report.warnings) console.log(`  ! ${w}`);
  if (report.errors.length) {
    console.error(`\n✗ 有 ${report.errors.length} 个问题需要先改：`);
    for (const e of report.errors) console.error(`  ✗ ${e}`);
    process.exitCode = 1;
    return;
  }

  const c = report.changes;
  const parts = [
    c.added.length && `新增 ${c.added.length} 张`,
    c.updated.length && `更新 ${c.updated.length} 张`,
    c.removed.length && `删除 ${c.removed.length} 张`,
    c.textChanged && '文字有改动',
  ].filter(Boolean);
  for (const src of c.removed) console.log(`  - ${src}`);
  console.log(
    `\n✓ 同步完成：${report.totals.series} 个系列，${report.totals.photos} 张照片。` +
      `${parts.length ? `这次${parts.join('，')}。` : '和上次相比没有变化。'}`,
  );

  if (args['no-build']) return;
  if (!run('构建网站', ['npx', 'astro', 'build'], true) || !run('检查构建结果', ['node', 'scripts/verify-dist.mjs'])) {
    console.error('\n✗ 构建或检查没通过，先不要发布');
    process.exitCode = 1;
    return;
  }
  console.log('\n✓ 本地构建和检查都通过了。用 npm run preview 可以在本机预览。');
}

main().catch((error) => {
  console.error(`\n✗ ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
});
