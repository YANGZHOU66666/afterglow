// @ts-check
/**
 * 一次性发布（ARCHITECTURE.md 1.1）：
 * ① 把暂存区里的新母版图搬进仓库。文件名带内容指纹，不会覆盖旧的；
 * ② 一次性替换 catalog.json：先写临时文件再改名；
 * ③ 删掉不再用的旧母版图。
 * ①、② 之间中断时，catalog.json 还是旧的，旧母版图也都在：仓库里永远是一个完整的版本。
 */
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rename, rm, rmdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CATALOG_FILE, MASTER_DIR } from '../../src/model/catalog-schema.js';

/** @typedef {import('../../src/model/catalog-schema.js').Catalog} Catalog */

/** 先写临时文件再改名；失败时把写了一半的临时文件删掉 @param {string} file @param {string | Buffer} data */
export async function writeAtomic(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  try {
    await writeFile(tmp, data);
    await rename(tmp, file);
  } catch (error) {
    await rm(tmp, { force: true });
    throw error;
  }
}

/** catalog.json 的内容：固定的格式，方便在 git 里看改了什么 @param {Catalog} catalog */
export const renderCatalog = (catalog) => `${JSON.stringify(catalog, null, 2)}\n`;

/** @param {string} dir @returns {Promise<string[]>} 相对路径，用 / 分隔 */
async function listFiles(dir) {
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries.filter((e) => e.isFile()).map((e) => path.relative(dir, path.join(e.parentPath, e.name)).split(path.sep).join('/')).sort();
}

/** @param {string} dir */
async function removeEmptyDirs(dir) {
  if (!existsSync(dir)) return;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const sub = path.join(dir, entry.name);
    await removeEmptyDirs(sub);
    if ((await readdir(sub)).length === 0) await rmdir(sub);
  }
}

/**
 * @param {object} o
 * @param {string} o.root 仓库根目录
 * @param {Catalog} o.catalog
 * @param {string} o.stageDir
 * @param {string[]} o.staged 暂存区里要搬进仓库的母版图
 * @param {(line: string) => void} [o.log]
 * @param {(step: 'masters' | 'catalog' | 'cleanup') => void} [o.onStep] 每一步做完调用（测试用来模拟中途失败）
 * @returns {Promise<{ written: boolean, removed: string[] }>}
 */
export async function publish({ root, catalog, stageDir, staged, log = () => {}, onStep = () => {} }) {
  const masterDir = path.join(root, MASTER_DIR);
  await mkdir(masterDir, { recursive: true });
  // ① 新母版图
  for (const file of staged) {
    const to = path.join(masterDir, file);
    if (existsSync(to)) continue; // 同样的内容（同一个指纹）已经在了
    const tmp = `${to}.tmp-${process.pid}`;
    try {
      await rename(path.join(stageDir, file), tmp);
    } catch {
      await copyFile(path.join(stageDir, file), tmp); // 暂存区和仓库不在同一个磁盘时
    }
    await rename(tmp, to);
  }
  onStep('masters');

  // ② catalog.json
  const catalogPath = path.join(root, CATALOG_FILE);
  const json = renderCatalog(catalog);
  const old = existsSync(catalogPath) ? await readFile(catalogPath, 'utf8') : '';
  const written = json !== old;
  if (written) await writeAtomic(catalogPath, json);
  onStep('catalog');

  // ③ 不再用的旧母版图
  const keep = new Set(catalog.photos.map((p) => p.file));
  /** @type {string[]} */
  const removed = [];
  for (const rel of await listFiles(masterDir)) {
    if (keep.has(rel)) continue;
    await rm(path.join(masterDir, rel));
    removed.push(rel);
    log(`  - 删除 ${MASTER_DIR}/${rel}`);
  }
  await removeEmptyDirs(masterDir);
  onStep('cleanup');
  return { written, removed };
}
