// @ts-check
/**
 * 把一张原图变成网页用的母版图和模糊占位图。
 *
 * - 按 EXIF 方向转正，长边缩到上限以内（不放大），转成 sRGB，输出 JPEG。
 * - sharp 默认丢掉全部元数据（EXIF、XMP、IPTC、ICC）。这里绝不调用
 *   withMetadata / keepExif / keepIccProfile，并在输出后再检查一遍。
 */
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { PROBLEMS, PhotoProblem, tooLarge } from './photo-errors.js';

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
 * 能确认无害的解码警告（白名单）：有这些警告的照片画面正常，不提醒「可能有损坏」。
 * 只放实测确认过画面不受影响的，每条写上来源。新加一条时，请在 photo-errors.test.mjs 里补一张构造的测试图。
 * @type {{ pattern: RegExp, isHarmless?: (match: RegExpMatchArray) => boolean, source: string }[]}
 */
export const HARMLESS_WARNINGS = [
  {
    // 两个标记之间多出几个字节，解码器跳过它们，画面不受影响。
    // 真正损坏时这个数一般很大（实测几万），所以只放过少于 100 个的。
    pattern: /^Corrupt JPEG data: (\d+) extraneous bytes before marker 0x[0-9a-f]{2}$/i,
    isHarmless: (match) => Number(match[1]) < 100,
    source: '有些相机、手机的正常照片会有；质检第 2、3 轮实测 3、50、99 个字节画面正常',
  },
  {
    // 扫描头（SOS）里的参数不符合普通（顺序式）JPEG 的规定，解码器会忽略这些参数，画面不受影响。
    pattern: /^Invalid SOS parameters for sequential JPEG$/i,
    source:
      '三星手机的照片：sharp issue #1578（Galaxy S9）、GraphicsMagick bug 539（Galaxy S3）；' +
      '质检第 3 轮和工程实测，Ss、Se、Ah/Al 改错后解码结果和原图逐像素相同',
  },
];

/**
 * 从严格解码的报错里取出解码器的警告，看是不是都在白名单里。
 * libvips 的写法是「VipsJpeg: <警告>」，前面可能带「Input buffer has corrupt header: 」，可能有几行。
 * @param {string} message
 */
export function onlyHarmlessWarnings(message) {
  const warnings = [...message.matchAll(/VipsJpeg: ([^\n]+)/g)].map((m) => m[1].trim());
  if (warnings.length === 0) return false; // 认不出来的（比如 PNG 的报错），按可能有损坏算
  return warnings.every((warning) =>
    HARMLESS_WARNINGS.some(({ pattern, isHarmless }) => {
      const match = warning.match(pattern);
      return match !== null && (isHarmless === undefined || isHarmless(match));
    }),
  );
}

/**
 * 用最严格的方式（遇到任何解码警告就停）再完整解码一遍，看照片中间有没有损坏的数据。
 *
 * 正常处理用的是 failOn: 'error'：中间数据损坏（拷贝中断后被补零、磁盘坏了）的 JPEG 照样能处理，
 * 只是会花屏。不直接改成 'warning' 拦下，是怕误伤带无害警告的正常照片（见 HARMLESS_WARNINGS）。
 * 所以照常处理，这里只用来提醒用户看一眼预览。只对新增或改过的照片做，600 万像素约 20–50 毫秒。
 *
 * 已知局限：严格解码在第一个警告处就停下。第一个警告是白名单里的无害警告时，
 * 后面如果还有损坏就查不到了。字节翻转之类的损坏有时解码层面也查不出来，只能靠看预览。
 * @param {Buffer} input
 * @returns {Promise<boolean>} true = 可能有损坏
 */
export async function looksDamaged(input) {
  try {
    await sharp(input, { failOn: 'warning', limitInputPixels: MAX_INPUT_PIXELS }).stats();
    return false;
  } catch (error) {
    return !onlyHarmlessWarnings(error instanceof Error ? error.message : String(error));
  }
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
    /** 母版图内容的指纹（8 位）：写进文件名，内容变了文件名就变 */
    hash8: createHash('sha256').update(data).digest('hex').slice(0, 8),
    width: info.width,
    height: info.height,
    placeholder: `data:image/webp;base64,${placeholderBuffer.toString('base64')}`,
    /** 平均色：占位图出来之前的底色 */
    color: await averageColor(data),
    /** 解码时发现数据可能损坏（照常处理了，但要提醒用户看预览） */
    possiblyDamaged: await looksDamaged(input),
  };
}

/**
 * 平均色，例如 "#917988"。
 * @param {Buffer} image
 */
export async function averageColor(image) {
  const { channels } = await sharp(image).removeAlpha().toColorspace('srgb').stats();
  return `#${channels.slice(0, 3).map((c) => Math.round(c.mean).toString(16).padStart(2, '0')).join('')}`;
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
