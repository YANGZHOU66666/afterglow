#!/usr/bin/env node
// @ts-check
/**
 * npm run config:check：只检查配置，不处理图片，几秒出结果。手改配置后先跑一遍。
 *
 *   npm run config:check                          自动找 originals/afterglow.json
 *   npm run config:check -- --config <文件>        指定配置文件（也可以用环境变量 AFTERGLOW_CONFIG）
 *   npm run config:check -- --originals <目录>     指定原图目录，配置在里面
 *   npm run config:check -- --missing-en          列出所有还没写英文的地方（带行号）
 *
 * 查三关（ARCHITECTURE.md 4.4）：写法（逗号、引号……）、字段（缺什么、写错什么）、
 * 和照片文件对照（引用的照片在不在、重复、没用上的照片、缺英文），以及「$schema」找不找得到。
 * 找不到原图目录时只查前两关。
 * 退出码：0 没有要改的；1 有要改的。
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readOptions } from './lib/cli-options.js';
import { displayPath, findOriginalsDir } from './lib/locate.js';
import { describeFailure } from './lib/crash.js';
import { formatProblems, hasErrors } from './lib/problems.js';
import { CATALOG_FILE } from '../src/model/catalog-schema.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCHEMA_FILE = path.join(ROOT, 'schema', 'afterglow.schema.json');

/** @type {Record<string, import('./lib/cli-options.js').Option>} */
const OPTIONS = {
  config: { type: 'string' },
  originals: { type: 'string' },
  'missing-en': { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
};

async function main() {
  const options = readOptions('config:check', OPTIONS);
  if (options.error) {
    console.error(`✗ ${options.error}`);
    return 1;
  }
  for (const note of options.notes) console.log(note);
  const args = options.values;
  if (args.help) {
    console.log(
      [
        '用法：npm run config:check -- [参数]（参数写在 -- 后面）',
        '  --config <文件>      指定配置文件',
        '  --originals <目录>   指定原图目录，配置在里面',
        '  --missing-en        列出所有还没写英文的地方',
      ].join('\n'),
    );
    return 0;
  }
  // 用到依赖（astro/zod、sharp、exifr）的模块在这里才加载：依赖没装好时，上面的参数错误也能照常提示
  const { findConfigFile, readConfig, checkSchemaPointer } = await import('./lib/config/read-config.js');
  const explicitOriginals = /** @type {string | undefined} */ (args.originals) ?? process.env.AFTERGLOW_ORIGINALS;
  const found = findConfigFile({ root: ROOT, config: /** @type {string | undefined} */ (args.config), originals: explicitOriginals });
  if ('error' in found) {
    console.error(`✗ ${found.error}`);
    return 1;
  }
  const shown = displayPath(ROOT, found.file);
  console.log(`── 检查配置 ──\n配置文件：${shown}`);
  const result = await readConfig(found.file, { displayName: shown });
  const problems = [...result.problems, ...(result.value ? checkSchemaPointer(found.file, result.value, SCHEMA_FILE) : [])];

  /** @type {import('./lib/catalog/plan-catalog.js').MissingEnglish[]} */
  let missingEnglish = [];
  /** @type {string | undefined} */
  let summary;
  if (result.value && !hasErrors(problems)) {
    // 第 3 关：和照片文件对照。原图目录：--originals > 环境变量 > 配置文件所在的目录（它通常就在 originals/ 里）> 往上找
    const originals = explicitOriginals
      ? findOriginalsDir({ root: ROOT, explicit: explicitOriginals, command: 'config:check' })
      : path.basename(path.dirname(found.file)) === 'originals'
        ? { dir: path.dirname(found.file) }
        : findOriginalsDir({ root: ROOT, command: 'config:check' });
    if ('error' in originals) {
      problems.push({ level: 'warning', code: 'check.no-originals', message: `${originals.error}。这次只检查了写法和字段，没有和照片文件对照` });
    } else {
      const [{ scanOriginals }, { loadSourceCache }, { planCatalog }, { readPreviousCatalog }] = await Promise.all([
        import('./lib/photos/scan.js'),
        import('./lib/photos/cache.js'),
        import('./lib/catalog/plan-catalog.js'),
        import('./lib/sync.js'),
      ]);
      console.log(`原图目录：${originals.dir}`);
      const cache = await loadSourceCache(ROOT);
      const scan = await scanOriginals(originals.dir, { cache });
      problems.push(...scan.problems);
      if (!hasErrors(scan.problems)) {
        await cache.save();
        const last = await readPreviousCatalog(ROOT);
        if (last.unreadable) {
          problems.push({ level: 'warning', code: 'check.catalog-unreadable', message: `上次发布的 ${CATALOG_FILE} ${last.unreadable}。npm run sync 会停下来说明怎么处理` });
        }
        const plan = planCatalog(result.value, scan.files, last.catalog);
        problems.push(...plan.problems);
        missingEnglish = plan.missingEnglish;
        if (plan.value) {
          const c = plan.value.catalog;
          summary = `${c.series.length} 个系列，要发布 ${plan.value.photos.length} 张照片（原图共 ${scan.files.length} 张），精选 ${c.home.featured.length} 张`;
        }
      }
    }
  }

  const lines = formatProblems(problems);
  if (lines.length) console.log(`\n${lines.join('\n')}`);
  if (args['missing-en'] && missingEnglish.length) {
    console.log(`\n还没写英文的 ${missingEnglish.length} 处（英文页上会先显示中文）：`);
    for (const m of missingEnglish) console.log(`  ${m.line ? `第 ${m.line} 行` : ''}  ${m.what}`);
  }
  if (hasErrors(problems)) return 1;
  if (summary) console.log(`\n✓ 没有要改的：${summary}`);
  else {
    const c = /** @type {NonNullable<typeof result.value>} */ (result.value).config;
    console.log(`\n✓ 写法和字段都没有问题：${c.series.length} 个系列，${Object.keys(c.photos).length} 张照片写了文字，精选 ${c.home.featured.length} 张`);
  }
  return 0;
}

process.exitCode = await main().catch((error) => {
  console.error(`\n${describeFailure(error)}`);
  return 1;
});
