// @ts-check
/**
 * HEIC / HEIF（iPhone 默认的照片格式）转换。
 *
 * sharp 的免费版本解不了 HEIC，所以在 Mac 上借用系统自带的 sips 先转成临时 JPEG，
 * 再走和普通照片完全一样的流程（转正、缩放、转 sRGB、去掉全部元数据）。
 *
 * - 临时 JPEG 放在项目的 .cache/ 里，用完马上删；原图目录里不写任何东西。
 * - sips 转出来的 JPEG 会保留 GPS 等元数据，这没关系：后面的流程会全部去掉，并再检查一遍。
 * - 拍摄参数在转换之前，直接从 HEIC 原图里按白名单读（见 sync-core.mjs）。
 * - 没有 sips 的电脑（比如 Linux），HEIC 照片会被跳过，并提示先导出成 JPEG。
 */
import { execFile, spawnSync } from 'node:child_process';
import { mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { PROBLEMS, PhotoProblem } from './photo-errors.mjs';

const execFileAsync = promisify(execFile);

export const HEIC_EXTENSIONS = ['.heic', '.heif'];

/** 把一张 HEIC 原图转成 JPEG，返回 JPEG 内容。 @typedef {(sourcePath: string) => Promise<Buffer>} HeicConverter */

/** @param {string} file */
export const isHeic = (file) => HEIC_EXTENSIONS.includes(path.extname(file).toLowerCase());

/** 这台电脑上有没有能读 HEIC 的 sips。 */
export function hasSips() {
  if (process.platform !== 'darwin') return false;
  const probe = spawnSync('sips', ['--formats'], { encoding: 'utf8' });
  return probe.status === 0 && /public\.heic/.test(probe.stdout ?? '');
}

let counter = 0;

/**
 * 用 sips 转换。
 * @param {string} tmpDir 临时 JPEG 放这里，必须在原图目录之外
 * @returns {HeicConverter}
 */
export function sipsConverter(tmpDir) {
  return async (sourcePath) => {
    await mkdir(tmpDir, { recursive: true });
    const out = path.join(tmpDir, `heic-${process.pid}-${(counter += 1)}.jpg`);
    try {
      // 用最高质量转，避免后面再压一次时损失叠加
      await execFileAsync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', 'best', sourcePath, '--out', out]);
      return await readFile(out);
    } catch {
      // sips 的报错是英文、而且很笼统（「Error 13: an unknown error occurred」），换成中文说明
      throw new PhotoProblem(PROBLEMS.heic);
    } finally {
      await rm(out, { force: true });
    }
  };
}

/**
 * 有 sips 就返回转换函数，没有返回 null。
 * @param {string} tmpDir
 * @returns {HeicConverter | null}
 */
export function findHeicConverter(tmpDir) {
  return hasSips() ? sipsConverter(tmpDir) : null;
}
