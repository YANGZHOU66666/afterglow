// @ts-check
/**
 * 图片处理失败时，给用户看的中文说明：出了什么事、该怎么办。
 * sharp / libvips / sips 的英文原文不直接给用户看。
 */

/** 已经是中文说明的错误，原样给用户看。 */
export class PhotoProblem extends Error {}

const MOVE_OUT = '或者先在配置里去掉它（这次就不发布它）';

export const PROBLEMS = {
  empty: `是空文件（0 字节），可能没拷完整。请重新拷一份，${MOVE_OUT}`,
  broken: `打不开，可能没拷完整或者已经损坏。请重新导出一份放进来，${MOVE_OUT}`,
  notImage: `打不开：文件内容不是能识别的图片（可能只是改了扩展名）。请用看图软件另存为 JPEG 再放进来，${MOVE_OUT}`,
  heic: `HEIC 转换失败：这张照片打不开，可能没拷完整或者已经损坏。请在「照片」App 里重新导出一份，${MOVE_OUT}`,
};

/** 照常处理了、但解码时发现数据可能损坏时的提醒（不拦下，见 pipeline.mjs 的 looksDamaged）。 */
export const POSSIBLY_DAMAGED =
  '这张照片可能有损坏（解码时发现有数据不完整）。已经照常处理，请用 npm run preview 在预览里看一下显示是否正常；' +
  '有花屏或者错位的话，请重新导出一份放进来';

/**
 * release 结尾的提醒：这几张照片可能有损坏，按发布到了哪一步说该怎么检查。
 * - pushed：刚推送，GitHub 还要几分钟才更新网站；
 * - live：GitHub 上本来就是最新的，网站已经是这个版本，直接打开看；
 * - local：没有推送（--no-push、没有远程仓库、推送失败），先在本机预览。
 * @param {string[]} photos 原图路径
 * @param {'pushed' | 'live' | 'local'} state
 */
export function damagedReminder(photos, state) {
  const fix = '有花屏或者错位的话，重新导出一份放进来，再运行一次 npm run release：';
  const head = {
    pushed: `! 已经发布。这 ${photos.length} 张照片可能有损坏，请等网站更新后打开网站看一下显示是否正常；${fix}`,
    live: `! 已经发布。这 ${photos.length} 张照片可能有损坏，请打开网站看一下显示是否正常；${fix}`,
    local: `! 还没有发布。这 ${photos.length} 张照片可能有损坏，请用 npm run preview 看一下显示是否正常；有花屏或者错位的话，重新导出一份放进来再发布：`,
  }[state];
  return [head, ...photos.map((photo) => `  ! ${photo}`)].join('\n');
}

/**
 * 图片太大时的说明。
 * @param {number} width @param {number} height @param {number} limit 像素上限
 */
export function tooLarge(width, height, limit) {
  const yi = (/** @type {number} */ n) => (n / 1e8).toFixed(2);
  return (
    `图片太大：${width}×${height}，约 ${yi(width * height)} 亿像素，超过了能处理的上限（约 ${yi(limit)} 亿像素）。` +
    `网站上最大只显示 2400 像素，请先把它缩小（比如长边 10000 像素以内）再放进来，${MOVE_OUT}`
  );
}

/**
 * 任意错误 → 中文说明。
 * @param {unknown} error
 * @returns {string}
 */
export function explainPhotoError(error) {
  if (error instanceof PhotoProblem) return error.message;
  const code = /** @type {NodeJS.ErrnoException} */ (error)?.code;
  if (code === 'ENOENT') return '同步的时候这个文件不见了（被移走或改名了？）。请再运行一次';
  if (code === 'EACCES' || code === 'EPERM') return '没有权限读这个文件。请在「显示简介」里检查它的权限';
  const raw = error instanceof Error ? error.message : String(error);
  if (/buffer is empty/i.test(raw)) return PROBLEMS.empty;
  if (/unsupported image format/i.test(raw)) return PROBLEMS.notImage;
  if (/premature end|corrupt|truncat|invalid|damaged|bad (?:huffman|marker|header)|not a .* file|read error|unable to read|out of order/i.test(raw)) {
    return PROBLEMS.broken;
  }
  // 认不出来的错误：仍然给出做法，原文放在最后，方便告诉工程
  return `处理失败，原因不明。请重新导出一份放进来，${MOVE_OUT}。如果一直这样，请把这句话告诉工程（技术信息：${raw.split('\n')[0].slice(0, 200)}）`;
}
