// @ts-check
/**
 * 同步：读配置 → 扫描 → 组装 → 处理图片 → 发布（ARCHITECTURE.md 1.1）。前一步有 error 就停，仓库什么都不动。
 * 所有问题一次列出来，不是遇到第一个就停。npm run sync、npm run release 都用它；测试直接调用它。
 */
import { existsSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { CATALOG_FILE, CatalogSchema, catalogInconsistencies } from '../../src/model/catalog-schema.js';
import { readConfig } from './config/read-config.js';
import { loadSourceCache } from './photos/cache.js';
import { scanOriginals } from './photos/scan.js';
import { findHeicConverter } from './photos/heic.js';
import { planCatalog, completeCatalog } from './catalog/plan-catalog.js';
import { processImages } from './catalog/process.js';
import { diffCatalog } from './catalog/diff.js';
import { publish } from './publish.js';
import { hasErrors } from './problems.js';

/** @typedef {import('./problems.js').Problem} Problem */
/** @typedef {import('../../src/model/catalog-schema.js').Catalog} Catalog */

/**
 * HEIC 转换用的临时目录。每次同步开始时先清空（上次被 Ctrl+C 打断时可能留下带 GPS 的临时 JPEG），结束时删掉。
 */
export const HEIC_TMP_DIR = '.cache/heic';
/** 新母版图的暂存区 */
export const STAGE_DIR = '.cache/stage';

/** 删除保险：一次删掉超过一半（且至少 5 张）时要求确认。防止配置写错、选错了配置文件时清空网站 */
const MASS_DELETE_MIN = 5;

/**
 * 读上次发布的 catalog.json。没有、或者格式不对（旧格式），就当作第一次同步。
 * @param {string} root
 * @returns {Promise<Catalog | undefined>}
 */
export async function readPreviousCatalog(root) {
  try {
    const r = CatalogSchema.safeParse(JSON.parse(await readFile(path.join(root, CATALOG_FILE), 'utf8')));
    return r.success ? r.data : undefined;
  } catch {
    return undefined;
  }
}

/**
 * @typedef {object} SyncOptions
 * @property {string} root 仓库根目录
 * @property {string} originalsDir 原图目录
 * @property {string} configFile 配置文件
 * @property {string} [configName] 报错时显示的配置文件名
 * @property {import('./photos/pipeline.js').PipelineSettings} settings
 * @property {boolean} [force] 全部重新生成
 * @property {boolean} [allowMassDelete]
 * @property {import('./photos/heic.js').HeicConverter | null} [heicConverter] 不传就自动找 sips；null 表示不转换
 * @property {(line: string) => void} [log]
 * @property {string} [allowDeleteCommand] 删除保险拦下时，提示「确实要删就这样再运行一次」的完整命令
 * @property {(step: 'masters' | 'catalog' | 'cleanup') => void} [onPublishStep] 测试用
 */

/**
 * @typedef {object} SyncReport
 * @property {Problem[]} problems
 * @property {string[]} possiblyDamaged 这次处理的照片里可能有损坏的（原图路径）
 * @property {{ added: string[], updated: string[], removed: string[], unchanged: number, textChanged: boolean, written: boolean }} changes
 * @property {{ series: number, photos: number }} totals
 * @property {import('./catalog/plan-catalog.js').MissingEnglish[]} missingEnglish
 */

/**
 * @param {SyncOptions} options
 * @returns {Promise<SyncReport>}
 */
export async function syncSite(options) {
  const { root, originalsDir } = options;
  const heicTmpDir = path.join(root, HEIC_TMP_DIR);
  const stageDir = path.join(root, STAGE_DIR);
  // 临时文件绝不能写进原图目录
  for (const dir of [heicTmpDir, stageDir]) {
    const rel = path.relative(originalsDir, dir);
    if (!rel.startsWith('..') && !path.isAbsolute(rel)) throw new Error(`临时目录 ${dir} 在原图目录里面，拒绝运行`);
  }
  await rm(heicTmpDir, { recursive: true, force: true });
  await rm(stageDir, { recursive: true, force: true });
  try {
    return await syncOnce(options, heicTmpDir, stageDir);
  } finally {
    await rm(heicTmpDir, { recursive: true, force: true });
    await rm(stageDir, { recursive: true, force: true });
  }
}

/**
 * @param {SyncOptions} o
 * @param {string} heicTmpDir
 * @param {string} stageDir
 * @returns {Promise<SyncReport>}
 */
async function syncOnce(o, heicTmpDir, stageDir) {
  const { root, originalsDir, settings, log = () => {} } = o;
  /** @type {SyncReport} */
  const report = {
    problems: [],
    possiblyDamaged: [],
    changes: { added: [], updated: [], removed: [], unchanged: 0, textChanged: false, written: false },
    totals: { series: 0, photos: 0 },
    missingEnglish: [],
  };

  // 1. 读配置、扫描：两样都做完再停，问题一次列全
  const cache = await loadSourceCache(root);
  const [config, scan] = await Promise.all([
    readConfig(o.configFile, { displayName: o.configName ?? path.basename(o.configFile) }),
    existsSync(originalsDir)
      ? scanOriginals(originalsDir, { cache })
      : Promise.resolve({ files: [], problems: [/** @type {Problem} */ ({ level: 'error', code: 'scan.missing', message: `找不到原图目录 ${originalsDir}` })] }),
  ]);
  report.problems.push(...config.problems, ...scan.problems);
  if (!config.value || hasErrors(report.problems)) return report;
  await cache.save();

  // 2. 组装
  const previous = await readPreviousCatalog(root);
  const plan = planCatalog(config.value, scan.files, previous);
  report.problems.push(...plan.problems);
  report.missingEnglish = plan.missingEnglish;
  if (!plan.value || hasErrors(report.problems)) return report;
  const draft = plan.value;

  // 删除保险
  const nextIds = new Set(draft.photos.map((p) => p.id));
  const removed = (previous?.photos ?? []).filter((p) => !nextIds.has(p.id)).map((p) => p.id);
  const before = previous?.photos.length ?? 0;
  if (!o.allowMassDelete && removed.length >= MASS_DELETE_MIN && removed.length > before / 2) {
    const shown = removed.length > 8 ? `${removed.slice(0, 8).join('、')}……等 ${removed.length} 张` : removed.join('、');
    report.problems.push({
      level: 'error',
      code: 'sync.mass-delete',
      message:
        `这次会从网站上删掉 ${removed.length} 张照片（原来共 ${before} 张）：${shown}。` +
        `请先确认用的是对的配置文件和原图目录（外接硬盘插好了吗？）。` +
        `确实要删的话，这样再运行一次：${o.allowDeleteCommand ?? 'npm run sync -- --allow-delete'}`,
    });
    return report;
  }

  // 3. 处理图片（新母版图先放暂存区）
  const convertHeic = o.heicConverter === undefined ? findHeicConverter(heicTmpDir) : o.heicConverter;
  const processed = await processImages({ root, originalsDir, stageDir, draft, previous, settings, force: o.force, convertHeic, log });
  report.problems.push(...processed.problems);
  report.possiblyDamaged = processed.possiblyDamaged;
  if (hasErrors(report.problems)) return report;

  const done = completeCatalog(draft, processed.masters);
  report.problems.push(...done.problems);
  // 写之前再检查一遍，保证构建时读得进去
  const checked = CatalogSchema.safeParse(done.catalog);
  const wrong = checked.success ? catalogInconsistencies(checked.data) : checked.error.issues.map((i) => `${i.path.join('.')} ${i.message}`);
  if (wrong.length) {
    report.problems.push({ level: 'error', code: 'sync.internal', message: `生成的发布数据不对（这是程序的问题，请告诉工程）：${wrong.slice(0, 5).join('；')}` });
    return report;
  }

  // 4. 发布
  const published = await publish({ root, catalog: done.catalog, stageDir, staged: processed.staged, log, onStep: o.onPublishStep });
  const diff = diffCatalog(previous, done.catalog);
  report.changes = { added: processed.changes.added, updated: processed.changes.updated, removed, unchanged: processed.changes.unchanged, textChanged: diff.textChanged, written: published.written };
  report.totals = { series: done.catalog.series.length, photos: done.catalog.photos.length };
  return report;
}
