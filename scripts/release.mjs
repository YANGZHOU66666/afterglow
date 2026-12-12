#!/usr/bin/env node
// @ts-check
/**
 * npm run release：一键发布 = 同步 + 构建检查 + 提交 + 推送。
 * 推送到 GitHub 后，GitHub Actions 会自动构建并更新网站。
 *
 *   npm run release                      完整流程
 *   npm run release -- --no-push         只同步、检查、提交，不推送
 *   npm run release -- --allow-delete    这次确实要删掉大量照片（同 npm run sync）
 *   npm run release -- --originals <目录>
 *   npm run release -- --config <文件>
 *
 * 参数要写在 -- 后面。少写了 --（npm run release --no-push），npm 会吞掉参数；
 * 这里会找回来照办并提醒，绝不会因为参数被吞掉而推送（见 lib/cli-options.js）。
 *
 * 只提交同步生成的文件（src/assets/photos/ 和 src/content/catalog.json），不碰其他改动。
 * 同步、构建或检查有任何问题，就停下，不提交也不推送。
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE_PATH, SITE_URL } from '../site.config.mjs';
import { envWithoutSwallowedFlags, formatCommand, readOptions } from './lib/cli-options.js';
import { damagedReminder } from './lib/photos/photo-errors.js';
import { describeFailure } from './lib/crash.js';
import { BUSY_EXIT, LOCK_OWNER_ENV, holdLock } from './lib/lock.js';
import { DELETE_DECLINED_EXIT } from './lib/confirm-delete.js';
import { explainLoadFailure, preflight } from './lib/preflight.js';
import { commitMessage } from './lib/commit-message.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RELEASE_BRANCH = 'main';

/** @type {Record<string, import('./lib/cli-options.js').Option>} */
const OPTIONS = {
  'no-push': { type: 'boolean' },
  originals: { type: 'string' },
  config: { type: 'string' },
  force: { type: 'boolean' },
  'allow-delete': { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
};
const options = readOptions('release', OPTIONS);
const args = options.values;

/** @param {string[]} gitArgs */
function git(...gitArgs) {
  const r = spawnSync('git', gitArgs, { cwd: ROOT, encoding: 'utf8' });
  return { ok: r.status === 0, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim() };
}

/** @param {string} message @returns {never} */
function stop(message) {
  console.error(`\n✗ ${message}`);
  process.exit(1);
}

/**
 * 上一次提交里的发布数据（提交说明拿它和这次的比）。第一次发布、读不出来、格式不对时没有：全部算新增
 * @param {typeof import('../src/model/catalog-schema.js')} model
 * @returns {import('../src/model/catalog-schema.js').Catalog | undefined}
 */
function committedCatalog(model) {
  const r = spawnSync('git', ['show', `HEAD:${model.CATALOG_FILE}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) return undefined;
  try {
    const parsed = model.CatalogSchema.safeParse(JSON.parse(r.stdout));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/**
 * 这次的提交说明：和 sync 的汇总说法一致（见 lib/commit-message.js）
 * @param {typeof import('../src/model/catalog-schema.js')} model
 */
function describeChanges(model) {
  try {
    const next = model.CatalogSchema.parse(JSON.parse(readFileSync(path.join(ROOT, model.CATALOG_FILE), 'utf8')));
    return commitMessage(committedCatalog(model), next);
  } catch {
    // sync 刚检查过、写好的文件，一般不会走到这里；万一读不出来，也不因为一句说明停下
    return '内容更新';
  }
}

async function main() {
  if (options.error) stop(options.error);
  for (const note of options.notes) console.log(note);
  if (args.help) {
    console.log(
      [
        '用法：npm run release -- [参数]（参数写在 -- 后面）',
        '  --no-push           只同步、检查、提交，不推送',
        '  --allow-delete      确认这次要删掉大量照片',
        '  --originals <目录>   指定原图目录',
        '  --config <文件>      指定配置文件（默认是原图目录里的 afterglow.json）',
        '  --force             全部图片重新生成',
      ].join('\n'),
    );
    return;
  }

  // 1. 发布前检查：依赖装好了、有 git、在仓库里、在 main 分支上
  const problems = preflight(ROOT, { git: true });
  if (problems.length) stop(problems.join('\n✗ '));
  // 依赖检查过了，再加载用到 astro 的模块
  const model = await import('../src/model/catalog-schema.js').catch((error) => stop(explainLoadFailure(error, ROOT)));
  const CONTENT_PATHS = [model.MASTER_DIR, model.CATALOG_FILE];
  const top = git('rev-parse', '--show-toplevel');
  if (!top.ok || path.resolve(top.out) !== ROOT) stop(`${ROOT} 不是 git 仓库的根目录`);
  const branch = git('branch', '--show-current').out;
  if (branch !== RELEASE_BRANCH) stop(`发布要在 ${RELEASE_BRANCH} 分支上进行，现在是「${branch || '没有分支'}」`);
  // 同时只能跑一个（双击两次「更新网站」）。下面启动的 sync 用这把锁
  const busy = holdLock(ROOT, 'release');
  if (busy) {
    console.error(`\n✗ ${busy}`);
    process.exit(BUSY_EXIT);
  }

  // 2. 同步 + 构建 + 检查。sync 把可能有损坏的照片写进 reportFile，最后再列一次
  const reportDir = mkdtempSync(path.join(os.tmpdir(), 'afterglow-release-'));
  const reportFile = path.join(reportDir, 'sync-report.json');
  const syncArgs = ['scripts/sync.mjs'];
  if (args.originals) syncArgs.push('--originals', String(args.originals));
  if (args.config) syncArgs.push('--config', String(args.config));
  if (args.force) syncArgs.push('--force');
  if (args['allow-delete']) syncArgs.push('--allow-delete');
  const synced = spawnSync(process.execPath, syncArgs, {
    cwd: ROOT,
    stdio: 'inherit',
    // 参数已经明确传给 sync；npm 吞参数留下的环境变量不再往下传
    env: {
      ...envWithoutSwallowedFlags(),
      AFTERGLOW_COMMAND: 'release',
      [LOCK_OWNER_ENV]: String(process.pid),
      AFTERGLOW_REPORT_FILE: reportFile,
      // 删除保险拦下时提示的命令：这次的参数原样带上（--no-push 绝不能丢），再加 --allow-delete。
      // 原图目录来自环境变量时也写进命令里，照着复制运行一定是同一个目录
      AFTERGLOW_ALLOW_DELETE_COMMAND: formatCommand(
        'release',
        { ...args, originals: /** @type {string | undefined} */ (args.originals) ?? process.env.AFTERGLOW_ORIGINALS, 'allow-delete': true },
        OPTIONS,
      ),
    },
  });
  /** @type {string[]} */
  let possiblyDamaged = [];
  try {
    possiblyDamaged = JSON.parse(readFileSync(reportFile, 'utf8')).possiblyDamaged ?? [];
  } catch {
    // sync 提前出错时没有写
  }
  rmSync(reportDir, { recursive: true, force: true });
  // 用户在窗口里选了不删：sync 已经说过「没有删除……也没有发布」，这里不再接一句「没通过」
  if (synced.status === DELETE_DECLINED_EXIT) process.exit(DELETE_DECLINED_EXIT);
  if (synced.status !== 0) stop('同步或检查没通过，这次不发布。按上面的提示改好后再运行 npm run release');

  // 3. 提交（只提交同步生成的文件）
  console.log('\n── 提交 ──');
  if (!git('add', '-A', '--', ...CONTENT_PATHS).ok) stop('git add 失败');
  const staged = git('diff', '--cached', '--name-status', '--', ...CONTENT_PATHS).out;
  const committedNow = Boolean(staged);
  if (staged) {
    const message = describeChanges(model);
    const committed = git('commit', '-m', message, '--', ...CONTENT_PATHS);
    if (!committed.ok) stop(`提交失败：${committed.err || committed.out}`);
    console.log(`✓ 已提交：${message}`);
  } else {
    console.log('网站内容和上次发布时一样，没有新的提交');
  }

  // 4. 推送
  console.log('\n── 推送 ──');
  const result = push(committedNow);

  // 5. 可能有损坏的照片在结尾再列一次（同步时的提醒在输出中间，容易被埋掉），按发布到了哪一步改写：
  //    刚推送的要等 GitHub 更新网站；GitHub 上本来就是最新的，网站已经是这个版本
  if (possiblyDamaged.length) {
    const state = result === 'pushed' ? 'pushed' : result === 'up-to-date' ? 'live' : 'local';
    console.log(`\n${damagedReminder(possiblyDamaged, state)}`);
  }
  if (result === 'failed') stop('推送失败。内容已经提交在本机，网络恢复后再运行一次 npm run release 即可');
}

/**
 * @param {boolean} committedNow 这次有没有新的提交
 * @returns {'pushed' | 'up-to-date' | 'skipped' | 'failed'}
 */
function push(committedNow) {
  if (args['no-push']) {
    console.log('按 --no-push 的要求，没有推送');
    return 'skipped';
  }
  const remotes = git('remote').out.split('\n').filter(Boolean);
  if (remotes.length === 0) {
    console.log(
      committedNow
        ? '还没有设置远程仓库（GitHub），这次的改动已经提交到本机，跳过推送'
        : '还没有设置远程仓库（GitHub），这次也没有新的提交，跳过推送',
    );
    return 'skipped';
  }
  const upstream = git('rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}');
  if (upstream.ok) {
    const ahead = Number(git('rev-list', '--count', '@{u}..HEAD').out || '0');
    if (ahead === 0) {
      console.log('GitHub 上已经是最新的，不用推送');
      return 'up-to-date';
    }
  }
  const remote = remotes.includes('origin') ? 'origin' : remotes[0];
  const pushed = upstream.ok
    ? spawnSync('git', ['push'], { cwd: ROOT, stdio: 'inherit' })
    : spawnSync('git', ['push', '-u', remote, RELEASE_BRANCH], { cwd: ROOT, stdio: 'inherit' });
  if (pushed.status !== 0) return 'failed';
  console.log(`\n✓ 已推送。GitHub 会在几分钟内自动更新网站：${SITE_URL}${BASE_PATH}/`);
  return 'pushed';
}

main().catch((error) => {
  console.error(`\n${describeFailure(error)}`);
  process.exit(1);
});
