// @ts-check
/**
 * 测试共用：生成测试照片、写配置文件。不是测试文件（文件名不以 .test.mjs 结尾）。
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { CATALOG_FILE, MASTER_DIR } from '../../src/model/catalog-schema.js';

/**
 * 一张纯色 JPEG。gps：带上 GPS、序列号和白名单里的拍摄参数（测试隐私用）。
 * @param {string} color
 * @param {{ gps?: boolean, width?: number, height?: number, taken?: string }} [opts]
 */
export async function jpeg(color, { gps = false, width = 600, height = 400, taken } = {}) {
  let img = sharp({ create: { width, height, channels: 3, background: color } });
  if (gps || taken) {
    img = img.withExif({
      IFD0: { Make: 'FUJIFILM', Model: 'X-T5' },
      IFD2: {
        ...(gps ? { BodySerialNumber: 'SN-0001', FNumber: '28/10', ExposureTime: '1/125', ISOSpeedRatings: '200' } : {}),
        ...(taken ? { DateTimeOriginal: taken } : {}),
      },
      ...(gps ? { IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '37/1 48/1 30/1', GPSLongitudeRef: 'W', GPSLongitude: '122/1 28/1 45/1' } } : {}),
    });
  }
  return img.jpeg().toBuffer();
}

/** 写一个文件，文件夹不存在就建 @param {string} file @param {string | Buffer} data */
export async function put(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, data);
}

/**
 * 最简单的配置：每个系列列出照片；其余字段可以覆盖。
 * @param {Record<string, string[]>} series 系列 id → 照片
 * @param {Record<string, unknown>} [extra]
 */
export function config(series, extra = {}) {
  return {
    version: 1,
    series: Object.entries(series).map(([id, photos]) => ({ id, title: id, photos })),
    ...extra,
  };
}

/** 把配置写进原图目录的 afterglow.json @param {string} originals @param {unknown} value */
export const writeConfig = (originals, value) => put(path.join(originals, 'afterglow.json'), `${JSON.stringify(value, null, 2)}\n`);

/**
 * 把仓库现在的代码（包括还没提交的改动）复制到 dest，依赖链接过去（端到端测试用）。
 * 用户的照片不复制（catalog.json 和母版图）：测试用自己准备的内容，不跟着用户网站上的照片变（M5 质检 E 轮）。
 * 已经删掉、但还没提交删除的文件也会列出来：只复制还在的。中文文件名不转义，不然会被当成不存在。
 * @param {string} root 仓库 @param {string} dest
 */
export async function copyCode(root, dest) {
  const isContent = (/** @type {string} */ f) => f === CATALOG_FILE || f.startsWith(`${MASTER_DIR}/`);
  const files = execFileSync('git', ['-c', 'core.quotePath=false', 'ls-files', '-co', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
    .split('\n')
    .filter((f) => f && !isContent(f) && existsSync(path.join(root, f)));
  for (const f of files) await cp(path.join(root, f), path.join(dest, f));
  await symlink(path.join(root, 'node_modules'), path.join(dest, 'node_modules'));
}
