// @ts-check
/**
 * 构建以后出分享卡片的图（DESIGN 3.18，F8，M5；ARCHITECTURE.md 5.3）。astro.config.mjs 里的集成。
 *
 * 为什么不交给 Astro 的 <Picture>、getImage：竖图、全景图要整张放进底色、补满 1200×630，
 * Astro 的 sharp 服务没有这种补边的缩放（fit: contain 只是缩小，不补边）。换一个自己的图片服务，
 * Astro 给所有网页图起的文件名都会变（文件名的指纹里有图片服务的名字），页面就不是原样了。
 *
 * 所以在 astro:build:done 里自己出：母版图文件夹里每张一张（每张照片都有单张大图页，都用得到），
 * 做法在 share-image.js，文件名由它算（页面上的网址也是它算的，两边一样）。
 * 缓存：和 Astro 的网页图放在同一个文件夹（cacheDir/assets/），文件名和 dist/_astro/ 里的一样。
 * 文件名里有母版图和做法的指纹，同名就是同一张图，直接拿来用；CI 的图片缓存（scripts/image-cache.mjs）也就把它带上了。
 */
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import sharp from 'sharp';
import { MASTER_DIR } from '../model/catalog-schema.js';
import { cssVar } from '../styles/token-value.js';
import { renderShareImage, SHARE_DIR, shareImageName, shareRecipeHash } from './share-image.js';

/** 做法的源码、底色在哪（和 HeadMeta.astro 用 ?raw 读的是同样的文件） */
const RECIPE_FILE = 'src/build/share-image.js';
const TOKENS_FILE = 'src/styles/tokens.css';

/**
 * 出全部分享图，有缓存就用缓存。
 * @param {object} dirs
 * @param {URL} dirs.root 仓库根目录
 * @param {URL} dirs.cache 图片缓存（Astro 的 cacheDir/assets/）
 * @param {URL} dirs.out 分享图放哪（dist/_astro/）
 * @returns {Promise<{ made: string[], cached: string[] }>} 新做的、用缓存的文件名
 */
export async function writeShareImages({ root, cache, out }) {
  const background = cssVar(await readFile(new URL(TOKENS_FILE, root), 'utf8'), '--bg');
  const recipe = shareRecipeHash(await readFile(new URL(RECIPE_FILE, root), 'utf8'), background);
  const masters = (await readdir(new URL(`${MASTER_DIR}/`, root))).filter((n) => n.endsWith('.jpg')).sort();
  await mkdir(cache, { recursive: true });
  await mkdir(out, { recursive: true });
  /** @type {string[]} */
  const made = [];
  /** @type {string[]} */
  const cached = [];
  for (const file of masters) {
    const name = shareImageName(file, recipe);
    const hit = new URL(name, cache);
    if (existsSync(hit)) {
      await copyFile(hit, new URL(name, out));
      cached.push(name);
      continue;
    }
    const { data } = await renderShareImage(sharp, await readFile(new URL(`${MASTER_DIR}/${file}`, root)), background);
    await writeFile(hit, data);
    await writeFile(new URL(name, out), data);
    made.push(name);
  }
  return { made, cached };
}

/** @returns {import('astro').AstroIntegration} */
export function shareImages() {
  /** @type {{ root: URL, cache: URL, assets: string } | undefined} */
  let settings;
  return {
    name: 'afterglow-share-images',
    hooks: {
      'astro:config:done': ({ config }) => {
        settings = { root: config.root, cache: new URL('assets/', config.cacheDir), assets: config.build.assets };
      },
      'astro:build:done': async ({ dir, logger }) => {
        if (!settings) throw new Error('分享图：没有拿到 astro.config 的设置');
        if (settings.assets !== SHARE_DIR) throw new Error(`分享图：页面上的网址按 ${SHARE_DIR}/ 写，astro.config 的 build.assets 却是 ${settings.assets}`);
        const started = performance.now();
        const { made, cached } = await writeShareImages({ root: settings.root, cache: settings.cache, out: new URL(`${SHARE_DIR}/`, dir) });
        logger.info(`分享图 ${made.length + cached.length} 张：新做 ${made.length} 张，用缓存 ${cached.length} 张（${((performance.now() - started) / 1000).toFixed(1)} 秒）`);
      },
    },
  };
}
