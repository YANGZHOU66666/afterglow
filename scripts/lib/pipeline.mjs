// @ts-check
/**
 * 把一张原图变成网页用的母版图和模糊占位图。
 *
 * - 按 EXIF 方向转正，长边缩到上限以内（不放大），转成 sRGB，输出 JPEG。
 * - sharp 默认丢掉全部元数据（EXIF、XMP、IPTC、ICC）。这里绝不调用
 *   withMetadata / keepExif / keepIccProfile，并在输出后再检查一遍。
 */
import sharp from 'sharp';
import { PROBLEMS, PhotoProblem, tooLarge } from './photo-errors.mjs';

/**
 * 能处理的最大像素数，和 sharp 的默认上限一样（约 2.68 亿像素）。防止一张异常大的图把内存吃光。
 * 超过的话直接说清楚尺寸，让用户先缩小。
 */
export const MAX_INPUT_PIXELS = 0x3fff * 0x3fff;

/** 处理逻辑有变化时把这个数字加一，所有照片会重新生成。 */
export const PIPELINE_VERSION = 1;

/**
 * @typedef {object} PipelineSettings
 * @property {number} maxEdge
 * @property {number} jpegQuality
 * @property {number} placeholderWidth
 */

/**
 * 处理参数的指纹，存进数据文件。参数变了，脚本就知道要重新生成。
 * @param {PipelineSettings} s
 */
export function settingsKey(s) {
  return `v${PIPELINE_VERSION};edge=${s.maxEdge};q=${s.jpegQuality};ph=${s.placeholderWidth}`;
}

/**
 * @param {Buffer} input 原图内容
 * @param {PipelineSettings} settings
 */
export async function renderMaster(input, settings) {
  if (input.length === 0) throw new PhotoProblem(PROBLEMS.empty);
  // 先只读文件头，拿到尺寸。太大的图在这里就停下，并说出具体尺寸
  const head = await sharp(input, { limitInputPixels: false }).metadata();
  if (head.width && head.height && head.width * head.height > MAX_INPUT_PIXELS) {
    throw new PhotoProblem(tooLarge(head.width, head.height, MAX_INPUT_PIXELS));
  }

  const { data, info } = await sharp(input, { failOn: 'error', limitInputPixels: MAX_INPUT_PIXELS })
    .autoOrient()
    .resize({
      width: settings.maxEdge,
      height: settings.maxEdge,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .toColorspace('srgb')
    .jpeg({ quality: settings.jpegQuality, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });

  await assertNoMetadata(data, '母版图');

  const placeholderBuffer = await sharp(data)
    .resize({ width: settings.placeholderWidth })
    .webp({ quality: 60 })
    .toBuffer();
  await assertNoMetadata(placeholderBuffer, '占位图');

  return {
    data,
    width: info.width,
    height: info.height,
    placeholder: `data:image/webp;base64,${placeholderBuffer.toString('base64')}`,
  };
}

/**
 * 检查一张图里有没有任何元数据，有就抛错。
 * @param {Buffer | string} image 图片内容或路径
 * @param {string} label
 */
export async function assertNoMetadata(image, label) {
  const found = await findMetadata(image);
  if (found.length) throw new Error(`${label}里还有元数据：${found.join('、')}`);
}

/**
 * 列出一张图里带的元数据种类，空数组表示干净。
 * @param {Buffer | string} image
 */
export async function findMetadata(image) {
  const meta = await sharp(image).metadata();
  /** @type {string[]} */
  const found = [];
  if (meta.exif?.length) found.push('EXIF');
  if (meta.xmp?.length) found.push('XMP');
  if (meta.iptc?.length) found.push('IPTC');
  if (meta.icc?.length) found.push('ICC');
  if (meta.tifftagPhotoshop?.length) found.push('Photoshop');
  if (meta.comments?.length) found.push('注释');
  return found;
}
