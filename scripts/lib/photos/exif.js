// @ts-check
/**
 * 从原图里读出拍摄参数。
 *
 * 安全做法是「白名单」：只解析下面 PICK 列出的标签，其余一概不读。
 * GPS、相机序列号（BodySerialNumber）、镜头序列号（LensSerialNumber）、
 * 机主名字等都不在名单里，所以根本不会进入数据文件。
 */
import exifr from 'exifr';

/** 只读这些 EXIF 标签。 */
export const PICK = [
  'Make',
  'Model',
  'LensMake',
  'LensModel',
  'FocalLength',
  'FNumber',
  'ExposureTime',
  'ISO',
  'DateTimeOriginal',
];

/**
 * @param {unknown} value
 * @returns {string | undefined}
 */
function cleanText(value) {
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/\0/g, '').replace(/\s+/g, ' ').trim();
  return text || undefined;
}

/**
 * @param {unknown} value
 * @returns {number | undefined}
 */
function positiveNumber(value) {
  const n = Array.isArray(value) ? value[0] : value;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : undefined;
}

/**
 * 相机名去掉重复的品牌："Canon" + "Canon EOS R5" → "Canon EOS R5"。
 * @param {string | undefined} make
 * @param {string | undefined} model
 */
export function formatCamera(make, model) {
  if (!model) return make;
  if (!make) return model;
  const brand = make.split(' ')[0].toLowerCase();
  return model.toLowerCase().startsWith(brand) ? model : `${make} ${model}`;
}

/**
 * 快门速度：0.004 → "1/250"，0.5 → "0.5"，2 → "2"。
 * @param {number | undefined} seconds
 */
export function formatShutter(seconds) {
  if (seconds === undefined) return undefined;
  if (seconds < 1) {
    const denominator = 1 / seconds;
    if (Math.abs(denominator - Math.round(denominator)) < 0.05 && Math.round(denominator) > 1) {
      return `1/${Math.round(denominator)}`;
    }
  }
  return String(Math.round(seconds * 10) / 10);
}

/**
 * EXIF 日期 "2025:10:12 18:03:21" → "2025-10-12T18:03:21"。
 * 保留相机里的本地时间，不做时区换算。
 * @param {unknown} value
 */
export function formatDate(value) {
  const text = cleanText(value);
  const m = text?.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m || m[1] === '0000') return undefined;
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] ?? '00'}`;
}

/**
 * 读出拍摄参数。没有 EXIF、读不出来，都返回 undefined，不报错。
 * @param {Buffer} buffer 原图内容
 * @returns {Promise<import('../../../src/model/catalog-schema.js').Exif | undefined>}
 */
export async function extractExif(buffer) {
  /** @type {Record<string, unknown> | undefined} */
  let raw;
  try {
    raw = await exifr.parse(buffer, {
      pick: PICK,
      reviveValues: false,
      gps: false,
      xmp: false,
      iptc: false,
      icc: false,
      jfif: false,
      ihdr: false,
      interop: false,
      ifd1: false,
      makerNote: false,
      userComment: false,
    });
  } catch {
    return undefined;
  }
  if (!raw) return undefined;

  const lens = cleanText(raw.LensModel);
  const exif = {
    camera: formatCamera(cleanText(raw.Make), cleanText(raw.Model)),
    lens: lens && lens !== '----' ? lens : undefined,
    focalLength: positiveNumber(raw.FocalLength),
    aperture: positiveNumber(raw.FNumber),
    shutter: formatShutter(positiveNumber(raw.ExposureTime)),
    iso: positiveNumber(raw.ISO),
    takenAt: formatDate(raw.DateTimeOriginal),
  };

  // 去掉空字段；数值统一保留合理的精度
  /** @type {Record<string, string | number>} */
  const out = {};
  for (const [key, value] of Object.entries(exif)) {
    if (value === undefined) continue;
    out[key] = typeof value === 'number' ? Math.round(value * 10) / 10 : value;
  }
  if (typeof out.iso === 'number') out.iso = Math.round(out.iso);
  return Object.keys(out).length ? out : undefined;
}
