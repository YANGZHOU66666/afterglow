#!/usr/bin/env node
// @ts-check
/**
 * npm run config:check：只检查配置文件，不处理图片，几秒出结果。手改配置后先跑一遍。
 *
 *   npm run config:check                          自动找 originals/afterglow.json
 *   npm run config:check -- --config <文件>        指定配置文件（也可以用环境变量 AFTERGLOW_CONFIG）
 *   npm run config:check -- --originals <目录>     指定原图目录，配置在里面
 *
 * 现在查两关：写法（逗号、引号……）和字段（缺什么、写错什么），以及「$schema」找不找得到。
 * 和照片文件对照（引用、缺英文）在新的 sync 做好后加上（ARCHITECTURE.md 10.2 第 3 步）。
 * 退出码：0 没有要改的；1 有要改的。
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readOptions } from './lib/cli-options.mjs';
import { formatProblems, hasErrors } from './lib/problems.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCHEMA_FILE = path.join(ROOT, 'schema', 'afterglow.schema.json');

/** @type {Record<string, import('./lib/cli-options.mjs').Option>} */
const OPTIONS = {
  config: { type: 'string' },
  originals: { type: 'string' },
  help: { type: 'boolean', short: 'h' },
};

/** 给用户看的路径：在仓库里写相对仓库的，在工作区里写相对工作区的（originals/afterglow.json），否则写完整路径 */
function displayPath(/** @type {string} */ file) {
  for (const base of [ROOT, path.dirname(ROOT)]) {
    const rel = path.relative(base, file);
    if (!rel.startsWith('..') && !path.isAbsolute(rel)) return rel.split(path.sep).join('/');
  }
  return file;
}

async function main() {
  const options = readOptions('config:check', OPTIONS);
  if (options.error) {
    console.error(`✗ ${options.error}`);
    return 1;
  }
  for (const note of options.notes) console.log(note);
  const args = options.values;
  if (args.help) {
    console.log(['用法：npm run config:check -- [参数]（参数写在 -- 后面）', '  --config <文件>      指定配置文件', '  --originals <目录>   指定原图目录，配置在里面'].join('\n'));
    return 0;
  }
  // 用到依赖（astro/zod）的模块在这里才加载：依赖没装好时，上面的参数错误也能照常提示
  const { findConfigFile, readConfig, checkSchemaPointer } = await import('./lib/config/read-config.js');
  const found = findConfigFile({
    root: ROOT,
    config: /** @type {string | undefined} */ (args.config),
    originals: /** @type {string | undefined} */ (args.originals),
  });
  if ('error' in found) {
    console.error(`✗ ${found.error}`);
    return 1;
  }
  const shown = displayPath(found.file);
  console.log(`── 检查配置 ──\n配置文件：${shown}`);
  const result = await readConfig(found.file, { displayName: shown });
  const problems = [...result.problems, ...(result.value ? checkSchemaPointer(found.file, result.value, SCHEMA_FILE) : [])];
  const lines = formatProblems(problems);
  if (lines.length) console.log(`\n${lines.join('\n')}`);
  if (hasErrors(problems)) return 1;
  const c = /** @type {NonNullable<typeof result.value>} */ (result.value).config;
  console.log(`\n✓ 写法和字段都没有问题：${c.series.length} 个系列，${Object.keys(c.photos).length} 张照片写了文字，精选 ${c.home.featured.length} 张`);
  return 0;
}

process.exitCode = await main();
