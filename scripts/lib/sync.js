// @ts-check
/**
 * 同步：读配置 → 扫描 → 组装 → 处理图片 → 发布（ARCHITECTURE.md 1.1）。前一步有 error 就停，仓库什么都不动。
 * 所有问题一次列出来，不是遇到第一个就停。npm run sync、npm run release 都用它；测试直接调用它。
 */
import { existsSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { CATALOG_FILE, CATALOG_FORMAT, CatalogSchema, catalogInconsistencies } from '../../src/model/catalog-schema.js';
import { readConfig } from './config/read-config.js';
import { loadSourceCache } from './photos/cache.js';
import { scanOriginals } from './photos/scan.js';
import { findHeicConverter } from './photos/heic.js';
import { planCatalog, completeCatalog } from './catalog/plan-catalog.js';
import { processImages } from './catalog/process.js';
import { diffCatalog } from './catalog/diff.js';
import { publish } from './publish.js';
import { hasErrors } from './problems.js';
import { Halt } from './crash.js';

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
 * 读上次发布的 catalog.json。
 * - 没有这个文件：第一次同步，返回 {}；
 * - 有、但读不出来或格式不对（git 合并留下的冲突标记、手改坏了、以后改了格式版本）：返回 { unreadable: 原因 }。
 *   这时不知道上次发布了哪些照片，删除保险算不出这次要删几张，不能照常发布（见 syncOnce）。
 * @param {string} root
 * @returns {Promise<{ catalog?: Catalog, unreadable?: string }>}
 */
export async function readPreviousCatalog(root) {
  const file = path.join(root, CATALOG_FILE);
  if (!existsSync(file)) return {};
  /** @type {string} */
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    return { unreadable: `打不开（${/** @type {NodeJS.ErrnoException} */ (error).code ?? String(error)}）` };
  }
  if (/^(<{7}|={7}|>{7})(\s|$)/m.test(text)) return { unreadable: '里面有 git 合并留下的冲突标记（<<<<<<<、=======、>>>>>>>）' };
  /** @type {unknown} */
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    return { unreadable: '不是完整的 JSON，可能被手改过，或者只写了一半' };
  }
  const r = CatalogSchema.safeParse(json);
  if (r.success) return { catalog: r.data };
  const format = json && typeof json === 'object' && 'format' in json ? json.format : undefined;
  if (format !== CATALOG_FORMAT) return { unreadable: `格式版本是 ${JSON.stringify(format) ?? '（没写）'}，这个程序只认 ${CATALOG_FORMAT}` };
  return { unreadable: '内容和发布数据的格式对不上，可能被手改过' };
}

/** 母版图文件名（照片 id.指纹.jpg）里的照片 id @param {string} file */
const idOfMaster = (file) => path.posix.basename(file).split('.')[0];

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
 * @property {import('./confirm-delete.js').BlockedDelete} [blockedDelete] 删除保险拦下时：拦下的是哪一种，要删哪些
 * @property {string} [previousUnreadable] 上次的发布数据读不出来（用户确认了照样继续）：为什么读不出来。
 *   这时没法和上次比，每张都会算成「新增」，结尾不报新增多少张（M1 质检问题 7）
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
    if (!rel.startsWith('..') && !path.isAbsolute(rel)) throw new Halt(`临时目录 ${dir} 在原图目录里面，拒绝运行`);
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
  const last = await readPreviousCatalog(root);
  const allowDelete = o.allowDeleteCommand ?? 'npm run sync -- --allow-delete';
  if (last.unreadable && !o.allowMassDelete) {
    report.blockedDelete = { kind: 'catalog-unreadable', file: CATALOG_FILE, reason: last.unreadable };
    // 不知道上次发布了哪些照片，就算不出这次会删掉哪些：整次停下，仓库什么都不动
    report.problems.push({
      level: 'error',
      code: 'sync.catalog-unreadable',
      message:
        `上次发布的 ${CATALOG_FILE} ${last.unreadable}。不知道上次发布了哪些照片，就算不出这次会从网站上删掉哪些；为了不误删，这次什么都没改。` +
        `可以这样处理：用 git 把它恢复成上一次提交的样子（git checkout -- ${CATALOG_FILE}），再运行一次；` +
        `或者，确定现在配置里的就是网站上要有的全部照片，这样再运行一次：${allowDelete}（配置里没有的旧母版图会被删掉）`,
    });
    return report;
  }
  if (last.unreadable) report.previousUnreadable = last.unreadable;
  const previous = last.catalog;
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
    report.blockedDelete = { kind: 'mass-delete', ids: removed, before };
    const shown = removed.length > 8 ? `${removed.slice(0, 8).join('、')}……等 ${removed.length} 张` : removed.join('、');
    report.problems.push({
      level: 'error',
      code: 'sync.mass-delete',
      message:
        `这次会从网站上删掉 ${removed.length} 张照片（原来共 ${before} 张）：${shown}。` +
        `请先确认用的是对的配置文件和原图目录（外接硬盘插好了吗？）。` +
        `确实要删的话，这样再运行一次：${allowDelete}`,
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
  // 没有上次的发布数据时（第一次、或者读不出来但用户确认了），按实际删掉的母版图报
  const removedIds = previous ? removed : [...new Set(published.removed.map(idOfMaster))];
  report.changes = { added: processed.changes.added, updated: processed.changes.updated, removed: removedIds, unchanged: processed.changes.unchanged, textChanged: diff.textChanged, written: published.written };
  report.totals = { series: done.catalog.series.length, photos: done.catalog.photos.length };
  return report;
}
