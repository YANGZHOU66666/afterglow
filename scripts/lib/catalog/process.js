// @ts-check
/**
 * 处理图片（ARCHITECTURE.md 1.1、5.2、5.3）：只处理新增、改过、处理参数变了的照片，其余沿用上次的结果。
 * 新母版图只写进暂存区（.cache/stage/），由 publish 一次性搬进仓库，所以中途出错时仓库一点都不动。
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { MASTER_DIR } from '../../../src/model/catalog-schema.js';
import { isHeic } from '../photos/heic.js';
import { POSSIBLY_DAMAGED, explainPhotoError } from '../photos/photo-errors.js';
import { renderMaster, settingsKey } from '../photos/pipeline.js';

/** @typedef {import('../problems.js').Problem} Problem */
/** @typedef {import('./plan-catalog.js').CatalogDraft} CatalogDraft */
/** @typedef {import('./plan-catalog.js').MasterImage} MasterImage */
/** @typedef {import('../../../src/model/catalog-schema.js').Catalog} Catalog */

/**
 * @typedef {object} ProcessOptions
 * @property {string} root 仓库根目录
 * @property {string} originalsDir
 * @property {string} stageDir 新母版图先写到这里
 * @property {CatalogDraft} draft
 * @property {Catalog} [previous] 上次发布的
 * @property {import('../photos/pipeline.js').PipelineSettings} settings
 * @property {boolean} [force] 全部重新生成
 * @property {import('../photos/heic.js').HeicConverter | null} convertHeic 这台电脑转换不了 HEIC 时是 null
 * @property {(line: string) => void} [log]
 */

/**
 * @param {ProcessOptions} o
 */
export async function processImages({ root, originalsDir, stageDir, draft, previous, settings, force = false, convertHeic, log = () => {} }) {
  const key = settingsKey(settings);
  const prevById = new Map((previous?.photos ?? []).map((p) => [p.id, p]));
  /** @type {Map<string, MasterImage>} */
  const masters = new Map();
  /** @type {string[]} 暂存区里的新母版图 */
  const staged = [];
  /** @type {Problem[]} */
  const problems = [];
  /** @type {string[]} */
  const possiblyDamaged = [];
  const changes = { added: /** @type {string[]} */ ([]), updated: /** @type {string[]} */ ([]), unchanged: 0 };

  await mkdir(stageDir, { recursive: true });
  for (const photo of draft.photos) {
    const old = prevById.get(photo.id);
    const oldUsable = Boolean(old && existsSync(path.join(root, MASTER_DIR, old.file)));
    /** @param {NonNullable<typeof old>} o @returns {MasterImage} */
    const keep = (o) => ({ file: o.file, width: o.width, height: o.height, placeholder: o.placeholder, color: o.color, possiblyDamaged: o.possiblyDamaged, pipeline: o.pipeline });

    if (old && oldUsable && !force && old.sourceHash === photo.sourceHash && old.pipeline === key) {
      masters.set(photo.id, keep(old));
      changes.unchanged += 1;
      continue;
    }
    if (isHeic(photo.source) && !convertHeic) {
      const why = '这台电脑上没有 sips（Mac 自带），HEIC 不能自动转换';
      if (old && oldUsable) {
        // 已经发布过的：先保留旧版本（拍摄参数、文字照常更新）。
        // 指纹也留旧的：下次在 Mac 上同步时还能发现它改过，重新转换
        masters.set(photo.id, { ...keep(old), sourceHash: old.sourceHash });
        changes.unchanged += 1;
        const reason = old.sourceHash !== photo.sourceHash ? '改过了' : '这次要重新生成（用了 --force，或者图片参数改了）';
        const kept = old.sourceHash !== photo.sourceHash ? '旧版本' : '现有版本';
        problems.push({ level: 'warning', code: 'process.heic-kept', message: `${photo.source}：${reason}，但${why}，网站上先保留${kept}` });
      } else {
        problems.push({ level: 'error', code: 'process.heic', message: `${photo.source}：${why}。请在 Mac 上同步，或者先导出成 JPEG` });
      }
      continue;
    }
    try {
      const sourcePath = path.join(originalsDir, photo.source);
      const input = await readFile(sourcePath);
      // HEIC 先转成临时 JPEG（拍摄参数在扫描时已经从 HEIC 原图读过了）
      const decodable = isHeic(photo.source) && convertHeic ? await convertHeic(sourcePath) : input;
      const m = await renderMaster(decodable, settings);
      const file = `${photo.id}.${m.hash8}.jpg`;
      await writeFile(path.join(stageDir, file), m.data);
      staged.push(file);
      masters.set(photo.id, { file, width: m.width, height: m.height, placeholder: m.placeholder, color: m.color, possiblyDamaged: m.possiblyDamaged, pipeline: key });
      changes[old ? 'updated' : 'added'].push(photo.id);
      log(`  ✓ ${photo.source}  ${m.width}×${m.height}  ${Math.round(m.data.length / 1024)} KB`);
      if (m.possiblyDamaged) {
        problems.push({ level: 'warning', code: 'process.damaged', message: `${photo.source}：${POSSIBLY_DAMAGED}` });
        possiblyDamaged.push(photo.source);
      }
    } catch (error) {
      problems.push({ level: 'error', code: 'process.failed', message: `${photo.source}：${explainPhotoError(error)}` });
    }
  }
  return { masters, staged, problems, possiblyDamaged, changes };
}
