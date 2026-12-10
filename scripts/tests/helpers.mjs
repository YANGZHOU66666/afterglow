// @ts-check
/**
 * 测试共用：生成测试照片、写配置文件。不是测试文件（文件名不以 .test.mjs 结尾）。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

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
