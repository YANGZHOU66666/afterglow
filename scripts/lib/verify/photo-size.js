// @ts-check
/**
 * 每张照片的体积预算（ARCHITECTURE 5.3、14.3，M5）：一张照片在 dist/ 里所有档位、两种格式的网页图加起来。
 * 超过 1.8MB 提醒，超过 3MB 报错；都说明是哪张、最大的是哪一档、可以怎么减。另外报平均每张多大、照这个平均整站能放多少张。
 *
 * 为什么是这几个数（M5 实测 main 3c25862 的构建，示例 17 张）：
 * - 平均每张 0.77MB，中位 0.65MB，最小 0.21MB，最大 1.61MB（人群、街景这类细节多的）；
 * - 整站预算 950MB（site-size.js）。想放约 1000 张（5.3 的估算），连 HTML 在内平均每张要在 0.95MB 以内，网页图约 0.9MB；
 * - 提醒 1.8MB：这个平均的 2 倍。细节多、噪点多的照片会到这里，一两张不要紧，多了整站放不下 1000 张。现在最大的 1.61MB 不提醒；
 * - 报错 3MB：一张顶三张多，最大一档的 WebP 一个文件就有 1MB 上下，打开大图要等很久。多半是噪点特别多，或者图片参数不对。
 */

const MB = 1024 * 1024;
export const PHOTO_WARN_BYTES = 1.8 * MB;
export const PHOTO_LIMIT_BYTES = 3 * MB;
/** 平均每张网页图的目标：整站 950MB 放约 1000 张 */
export const PHOTO_TARGET_AVERAGE = 0.9 * MB;

/** @param {number} bytes */
const mb = (bytes) => `${(bytes / MB).toFixed(2)} MB`;
/** @param {number} bytes */
const kb = (bytes) => `${Math.round(bytes / 1024)} KB`;

/** @typedef {{ width: number, format: string, bytes: number }} PhotoFile 一张照片的一个网页图文件 */

/** 可以怎么减（报错、提醒都说） */
const HOW =
  '可以减的办法：① 修图时降噪，或者裁掉不要的部分，重新导出原图再更新网站；' +
  '② 请维护网站的人整站调低图片质量，或者 1600 宽以上只出 AVIF（ARCHITECTURE 14.3 列了每种办法省多少）';

/**
 * @param {Map<string, PhotoFile[]>} photos 照片 id → 它在 dist/ 里的所有网页图
 * @param {number} distBytes dist/ 一共多大（算整站能放多少张）
 * @param {number} siteLimit 整站预算
 * @returns {{ errors: string[], warnings: string[], summary: string }}
 */
export function checkPhotoSizes(photos, distBytes, siteLimit) {
  /** @type {string[]} */
  const errors = [];
  /** @type {string[]} */
  const warnings = [];
  let all = 0;
  /** @type {{ id: string, bytes: number } | undefined} */
  let largest;
  for (const [id, files] of [...photos].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const bytes = files.reduce((a, f) => a + f.bytes, 0);
    all += bytes;
    if (!largest || bytes > largest.bytes) largest = { id, bytes };
    if (bytes <= PHOTO_WARN_BYTES) continue;
    const top = files.reduce((a, f) => (f.bytes > a.bytes ? f : a));
    const what = `照片「${id}」的网页图（${files.length} 个文件，各档宽度、AVIF 和 WebP）一共 ${mb(bytes)}`;
    const which = `最大的是 ${top.width} 宽的 ${top.format.toUpperCase()}（${kb(top.bytes)}）`;
    if (bytes > PHOTO_LIMIT_BYTES) errors.push(`${what}，超过每张的上限 ${mb(PHOTO_LIMIT_BYTES)}。${which}。${HOW}`);
    else warnings.push(`${what}，超过提醒线 ${mb(PHOTO_WARN_BYTES)}（上限 ${mb(PHOTO_LIMIT_BYTES)}）。${which}。${HOW}`);
  }
  const count = photos.size;
  if (!count || !largest) return { errors, warnings, summary: '没有照片' };
  const average = all / count;
  const fits = Math.floor(siteLimit / (distBytes / count));
  if (average > PHOTO_TARGET_AVERAGE) {
    warnings.push(`平均每张照片的网页图 ${mb(average)}，超过目标 ${mb(PHOTO_TARGET_AVERAGE)}：照这个平均，整站 ${mb(siteLimit)} 只能放约 ${fits} 张（目标约 1000 张）。${HOW}`);
  }
  const summary =
    `${count} 张，平均每张 ${mb(average)}（目标 ≤ ${mb(PHOTO_TARGET_AVERAGE)}），最大 ${mb(largest.bytes)}（${largest.id}）；` +
    `每张提醒线 ${mb(PHOTO_WARN_BYTES)}、上限 ${mb(PHOTO_LIMIT_BYTES)}；照现在的平均，整站 ${mb(siteLimit)} 约能放 ${fits} 张`;
  return { errors, warnings, summary };
}
