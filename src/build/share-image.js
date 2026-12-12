// @ts-check
/**
 * 分享卡片的图怎么做（DESIGN 3.18，F8，M5；ARCHITECTURE.md 5.3）：从一张母版图做一张 1200×630 的 JPEG。
 *
 * - 宽高比在 SHARE_IMAGE.cover 里的横图：居中裁满。3:2 上下各裁掉约 11%，16:9 左右各裁掉约 3.5%；
 * - 竖图、方图、全景图：按比例缩到正好放进 1200×630，整张放进网站底色 --bg（从 tokens.css 读），不裁；
 * - 图上没有字；不带任何元数据（sharp 默认不写 EXIF、ICC，颜色按 sRGB）；
 * - 质量从 80 往下调到放得下 300KB 为止。
 *
 * 文件名：「母版图名.share-〔做法的指纹〕.jpg」，放在 dist/_astro/，和别的网页图在一起。
 * 指纹是这个文件的源码、SHARE_IMAGE 和底色的指纹：做法改了，网址就变，App 会重新抓；缓存里的旧图也不会被认错。
 * 母版图换了，母版图名里的指纹就变（sync），网址也跟着变。
 *
 * 这个文件只有做法，不读写文件，sharp 由调用的人交进来：
 * - 页面（HeadMeta.astro）只用 shareImageName、shareRecipeHash 算网址，源码和 tokens.css 由 ?raw 读进来；
 * - 构建以后真正出图的是 share-images.js（Astro 的集成），它读同一个文件的源码和 tokens.css，算出同样的指纹；
 * - verify-dist 也照这样算，对照页面上的网址。
 */
import { createHash } from 'node:crypto';
import { SHARE_IMAGE } from '../model/image-presets.js';

/** 分享图放在哪个文件夹：Astro 的 build.assets（默认 _astro，tests/architecture.test 核对没改） */
export const SHARE_DIR = '_astro';

/** 分享图的文件名都是这样结尾的（verify-dist 认它） */
export const SHARE_NAME = /\.share-[0-9a-f]{8}\.jpg$/;

/**
 * 做法的指纹：这个文件的源码、SHARE_IMAGE 和底色。
 * @param {string} source src/build/share-image.js 的内容
 * @param {string} background 底色（tokens.css 的 --bg）
 * @returns {string} 8 位十六进制
 */
export function shareRecipeHash(source, background) {
  return createHash('sha256').update(source).update('\0').update(JSON.stringify({ ...SHARE_IMAGE, background })).digest('hex').slice(0, 8);
}

/**
 * @param {string} masterFile 母版图文件名，例如 01-sf-golden-gate-pink-dusk.a5b48345.jpg
 * @param {string} recipe shareRecipeHash 算出来的
 * @returns {string} 例如 01-sf-golden-gate-pink-dusk.a5b48345.share-1a2b3c4d.jpg
 */
export function shareImageName(masterFile, recipe) {
  return `${masterFile.replace(/\.[^.]+$/, '')}.share-${recipe}.jpg`;
}

/**
 * 这张照片裁满还是整张放进底色。
 * @param {number} width @param {number} height 照片摆正以后的宽高
 * @returns {'cover' | 'contain'}
 */
export function shareLayout(width, height) {
  const r = width / height;
  return r >= SHARE_IMAGE.cover.min && r <= SHARE_IMAGE.cover.max ? 'cover' : 'contain';
}

/**
 * 从母版图做分享图。
 * @param {import('sharp').SharpConstructor} sharp
 * @param {Buffer} master 母版图的内容
 * @param {string} background 底色（tokens.css 的 --bg）
 * @returns {Promise<{ data: Buffer, layout: 'cover' | 'contain', quality: number }>}
 *   放不下 300KB 时返回最低质量的那一张，由 verify-dist 报出来
 */
export async function renderShareImage(sharp, master, background) {
  const { width, height, quality } = SHARE_IMAGE;
  const meta = await sharp(master).metadata();
  const size = meta.autoOrient ?? meta;
  const layout = shareLayout(size.width, size.height);
  const resized = await sharp(master, { failOn: 'none' })
    .rotate()
    .resize({ width, height, fit: layout, position: 'centre', background })
    .raw()
    .toBuffer({ resolveWithObject: true });
  /** @type {{ data: Buffer, layout: 'cover' | 'contain', quality: number } | undefined} */
  let out;
  for (let q = quality.start; q >= quality.min; q -= quality.step) {
    const { data, info } = resized;
    const jpeg = await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } }).jpeg({ quality: q }).toBuffer();
    out = { data: jpeg, layout, quality: q };
    if (jpeg.length <= SHARE_IMAGE.maxBytes) break;
  }
  return /** @type {NonNullable<typeof out>} */ (out);
}
