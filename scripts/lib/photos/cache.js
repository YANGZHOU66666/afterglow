// @ts-check
/**
 * 原图指纹缓存（ARCHITECTURE.md 2.3）：大小和修改时间都没变，就不再把原图整个读一遍算指纹、读拍摄参数。
 * 放在仓库的 .cache/ 里，不进 git。缓存坏了、没有都没关系，重新算就是。
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const SOURCE_CACHE_FILE = '.cache/originals.json';

/** @typedef {import('../../../src/model/catalog-schema.js').Exif} Exif */
/** @typedef {{ size: number, mtimeMs: number, hash: string, exif?: Exif }} CacheEntry */

/** @param {Buffer} buffer */
export const sha256 = (buffer) => `sha256:${createHash('sha256').update(buffer).digest('hex')}`;

/**
 * @param {string} root 仓库根目录
 */
export async function loadSourceCache(root) {
  const file = path.join(root, SOURCE_CACHE_FILE);
  /** @type {Record<string, CacheEntry>} */
  let old = {};
  try {
    const parsed = JSON.parse(await readFile(file, 'utf8'));
    if (parsed && typeof parsed === 'object') old = parsed;
  } catch {
    old = {};
  }
  /** @type {Record<string, CacheEntry>} */
  const next = {};
  return {
    /**
     * 原图的指纹和拍摄参数：缓存里有、大小和修改时间都对得上就直接用，否则调用 read 读原图再算。
     * @param {string} source 相对 originals/ 的路径
     * @param {{ size: number, mtimeMs: number }} st
     * @param {() => Promise<{ hash: string, exif?: Exif }>} read
     * @returns {Promise<CacheEntry>}
     */
    async lookup(source, st, read) {
      const hit = old[source];
      const entry = hit && hit.size === st.size && hit.mtimeMs === st.mtimeMs ? hit : { size: st.size, mtimeMs: st.mtimeMs, ...(await read()) };
      next[source] = entry;
      return entry;
    },
    /** 只留这次扫描到的照片 */
    async save() {
      await mkdir(path.dirname(file), { recursive: true });
      const tmp = `${file}.tmp-${process.pid}`;
      await writeFile(tmp, `${JSON.stringify(next, null, 2)}\n`);
      await rename(tmp, file);
    },
  };
}

/** @typedef {Awaited<ReturnType<typeof loadSourceCache>>} SourceCache */
