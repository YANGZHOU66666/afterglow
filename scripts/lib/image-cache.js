// @ts-check
/**
 * CI 上缓存处理好的网页图（ARCHITECTURE.md 5.3，M5）。
 *
 * Astro 把 <Picture> 出的每一档图存在 cacheDir/assets/ 里，一档一个文件，文件名和 dist/_astro/ 里的一样。
 * 文件名里有母版图内容的指纹和这一档参数（宽度、格式、质量）的指纹：母版图、档位变了，文件名跟着变，Astro 只处理新的。
 * 文件名里**没有** sharp、Astro 的版本，也没有 astro.config 的图片设置（image.service.config 里的编码参数）：
 * 这几样变了，旧图还会被原样拿来用。
 *
 * 所以缓存的键分两段：
 * - 前一段（也是 restore-keys）：系统、sharp 版本、Astro 版本、astro.config 的图片设置。前一段不一样的缓存一律不用，全部重新处理；
 * - 后一段：母版图内容和图片档位（src/model/image-presets.js、src/components/Photo.astro）的指纹。
 *   前一段一样、后一段不一样：取回最近的一份，Astro 只处理变了的，处理完存一份新的；两段都一样：整份取回，不再存。
 */
import { createHash } from 'node:crypto';
import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';

/** 键的版本：缓存的做法改了就加一，旧缓存全部不用 */
export const CACHE_VERSION = 1;

/**
 * @typedef {object} ImageCacheInput
 * @property {string} os 系统和架构，例如 linux-x64（处理结果可能和系统有关）
 * @property {string} sharp sharp 的版本
 * @property {string} astro Astro 的版本
 * @property {unknown} imageConfig astro.config 的 image 设置（没写是 undefined）
 * @property {{ name: string, content: Buffer | string }[]} files 母版图和图片档位的文件：路径和内容
 */

/** @param {string} s */
const short = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);

/**
 * @param {ImageCacheInput} input
 * @returns {{ prefix: string, key: string }}
 */
export function imageCacheKey({ os, sharp, astro, imageConfig, files }) {
  const settings = short(JSON.stringify(imageConfig ?? null));
  const prefix = `afterglow-images-v${CACHE_VERSION}-${os}-sharp${sharp}-astro${astro}-${settings}-`;
  const h = createHash('sha256');
  for (const f of [...files].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    h.update(`${f.name}\0`);
    h.update(f.content);
    h.update('\0');
  }
  return { prefix, key: `${prefix}${h.digest('hex').slice(0, 20)}` };
}

/**
 * 删掉缓存里这次构建没用到的图（dist/_astro/ 里没有同名文件的）：换掉、删掉的照片，改过的档位留下的旧图，
 * 不跟着缓存一直存下去。远程图片的缓存另有一个「文件名.json」，跟着它的图走（本站没有远程图片）。
 * @param {string} cacheDir Astro 的图片缓存，例如 node_modules/.astro/assets
 * @param {string} assetsDir 构建出来的 dist/_astro
 * @returns {Promise<{ kept: number, removed: string[] }>}
 */
export async function pruneImageCache(cacheDir, assetsDir) {
  const used = new Set(await readdir(assetsDir));
  /** @type {string[]} */
  const removed = [];
  let kept = 0;
  for (const name of (await readdir(cacheDir)).sort()) {
    const image = name.endsWith('.json') ? name.slice(0, -'.json'.length) : name;
    if (used.has(image)) {
      kept += 1;
      continue;
    }
    await rm(path.join(cacheDir, name), { recursive: true, force: true });
    removed.push(name);
  }
  return { kept, removed };
}
