// @ts-check
/**
 * 整站体积（ARCHITECTURE 5.3、独立审查第 7 条）：dist/ 超过 700MB 提醒，超过 950MB 报错（GitHub Pages 上限 1GB）。
 * 两种情况都说明哪几档宽度最占地方，可以在 src/model/image-presets.js 里减掉。
 */

const MB = 1024 * 1024;
export const SITE_WARN_BYTES = 700 * MB;
export const SITE_LIMIT_BYTES = 950 * MB;

/** @param {number} bytes */
const mb = (bytes) => `${(bytes / MB).toFixed(2)} MB`;

/**
 * @param {number} distBytes dist/ 一共多大
 * @param {Map<number, number>} bytesByWidth 输出图片按宽度合计的体积
 * @returns {{ level: 'ok' } | { level: 'warning' | 'error', message: string }}
 */
export function checkSiteSize(distBytes, bytesByWidth) {
  if (distBytes <= SITE_WARN_BYTES) return { level: 'ok' };
  const biggest = [...bytesByWidth]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([width, bytes]) => `${width} 宽的共 ${mb(bytes)}`);
  const how = biggest.length
    ? `最占地方的几档：${biggest.join('、')}。可以在 src/model/image-presets.js 里去掉一档宽度，或者把最大的一档改小`
    : '可以在 src/model/image-presets.js 里减少图片的宽度档位';
  if (distBytes > SITE_LIMIT_BYTES) {
    return { level: 'error', message: `整站 ${mb(distBytes)}，超过预算 ${mb(SITE_LIMIT_BYTES)}（GitHub Pages 上限 1GB）。${how}` };
  }
  return {
    level: 'warning',
    message: `整站 ${mb(distBytes)}，已经超过 ${mb(SITE_WARN_BYTES)}，离预算 ${mb(SITE_LIMIT_BYTES)} 不远了（GitHub Pages 上限 1GB）。${how}`,
  };
}
