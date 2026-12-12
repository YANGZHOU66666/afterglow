// @ts-check
/**
 * 每种用途的网页图（ARCHITECTURE.md 5.3）：宽度、格式、sizes。构建时 Astro <Picture> 按它出图。
 * 母版图（长边 2400 的 JPEG）由 sync 生成，参数在 site.config.mjs；这里只管从母版图出哪几档。
 * 图片和语言无关：中文页、英文页用同一批文件。
 */

/** @typedef {{ widths: number[], formats: ('avif' | 'webp')[], sizes: string }} ImagePreset */

/**
 * 等高行的基准行高 H（DESIGN 4.1）：min(19vw, 320px)。只用来估每一格显示多宽（gridSizes），
 * 排版用的是 tokens.css 的 --rows-h，两处一样（tests/styles/tokens.test 核对）。
 */
export const ROWS_H = Object.freeze({ vw: 19, max: 320 });

/**
 * 电脑上估一格多宽时按多高的行估：1.3 H。更高的行（少数照片组合怎么分都超出，DESIGN 4.1）由等高行脚本排好后
 * 把 sizes 改成实际的像素宽（rows-runtime.js 的 fitSizes；JustifiedRows 把这个数写在 data-rows 上交给它）。
 */
export const ROWS_ESTIMATE = 1.3;

/**
 * 手机上（≤720px）的等高行，和 tokens.css 的 @media (max-width: 720px) 一样（tests/styles/tokens.test 核对）：
 * 脚本不接手，CSS 按顺序换行（DESIGN 4.2）。基准行高 = 可用宽度 / 1.8，间距 6px，
 * 左右留白 --pad = clamp(20px, 5vw, 72px)：400px 以下是 20px，400–720px 是 5vw。
 * viewports：按哪几种手机宽度算谁和谁并排（只有 6px 间距是固定的，宽度不同时极少数组合会不一样）。
 */
export const ROWS_MOBILE = Object.freeze({ ratio: 1.8, gap: 6, pad: { px: 20, vw: 5, until: 400 }, viewports: [300, 720] });

/**
 * 手机上按 CSS 的换行规则，一行放哪几张：每张先按「宽高比 × 行高」排，放不下就换行（flex-wrap）
 * @param {number[]} ratios @param {number} width 容器宽（屏幕宽减两边留白）
 * @returns {number[][]} 每一行是哪几格（下标）
 */
export function mobileLines(ratios, width) {
  const h = width / ROWS_MOBILE.ratio;
  /** @type {number[][]} */
  const lines = [];
  /** @type {number[]} */
  let line = [];
  let used = 0;
  ratios.forEach((r, i) => {
    const add = (line.length ? ROWS_MOBILE.gap : 0) + r * h;
    if (line.length && used + add > width + 0.01) {
      lines.push(line);
      line = [];
      used = 0;
    }
    used += line.length ? ROWS_MOBILE.gap + r * h : r * h;
    line.push(i);
  });
  if (line.length) lines.push(line);
  return lines;
}

/**
 * 手机上每一格占它那一行的多少（宽高比 / 这一行宽高比之和）、这一行几张。几种手机宽度算出来不一样时取占得多的：
 * 宁可多下载一点，不放大发虚（M2 质检问题 1：单独一行的竖图原来按半行宽下载）。
 * @param {number[]} ratios 一个等高行容器里每格的宽高比，按顺序
 * @returns {{ share: number, count: number }[]}
 */
export function mobileShares(ratios) {
  const out = ratios.map(() => ({ share: 0, count: 1 }));
  const { px, vw } = ROWS_MOBILE.pad;
  for (const v of ROWS_MOBILE.viewports) {
    for (const line of mobileLines(ratios, v - 2 * Math.max(px, (v * vw) / 100))) {
      const sum = line.reduce((a, i) => a + ratios[i], 0);
      for (const i of line) if (ratios[i] / sum > out[i].share) out[i] = { share: ratios[i] / sum, count: line.length };
    }
  }
  return out;
}

/**
 * 等高行一格的 sizes：这一格显示多宽，浏览器按它挑档位（DESIGN 第 4 节）。
 * - 手机上（≤720px）：（屏幕宽 − 两边留白 − 这一行的间距）× 占这一行的比例，构建时按顺序算好（mobileShares）；
 *   只用 calc，不用 clamp、max；
 * - 电脑上：一格宽约「宽高比 × 行高」，按 1.3 H 估，不超过整屏宽。更高的行由脚本改成实际宽度（ROWS_ESTIMATE）。
 * @param {number} ratio 宽高比
 * @param {{ share: number, count: number }} mobile 手机上占一行的多少、这一行几张
 * @returns {string}
 */
export function gridSizes(ratio, mobile) {
  const r = ratio * ROWS_ESTIMATE;
  const { px, vw, until } = ROWS_MOBILE.pad;
  const gaps = ROWS_MOBILE.gap * (mobile.count - 1);
  const share = Math.ceil(mobile.share * 1e4) / 1e4;
  const phone = (/** @type {string} */ full) => (share === 1 && !gaps ? full : `calc((${full.replace(/^calc\((.*)\)$/, '$1')}${gaps ? ` - ${gaps}px` : ''}) * ${share})`);
  return `(max-width: ${until}px) ${phone(`calc(100vw - ${2 * px}px)`)}, (max-width: 720px) ${phone(`${100 - 2 * vw}vw`)}, min(100vw, ${+(r * ROWS_H.vw).toFixed(1)}vw, ${Math.round(r * ROWS_H.max)}px)`;
}

/** 回退图格式：WebP（Chrome、Safari 都支持，不再另出 JPEG） */
export const FALLBACK_FORMAT = 'webp';

export const IMAGE_PRESETS = Object.freeze({
  /** 等高行的格子，也给大图用（大图把 sizes 换成 100vw） */
  grid: { widths: [400, 800, 1200, 1600, 2400], formats: ['avif', 'webp'], sizes: '(max-width: 720px) 100vw, 33vw' },
  /** 首图轮播 */
  hero: { widths: [960, 1600, 2400], formats: ['avif', 'webp'], sizes: '100vw' },
  /** 系列卡片 */
  card: { widths: [400, 800], formats: ['avif', 'webp'], sizes: '(max-width: 720px) 80vw, 360px' },
  /** 目录里的小图：显示 48px 宽（tokens.css 的 --thumb-w，测试对照）。1 倍屏、2 倍屏下载 120 那一档，3 倍屏 240（质检 M1 问题 3） */
  thumb: { widths: [120, 240], formats: ['avif', 'webp'], sizes: '48px' },
});

/** @typedef {keyof typeof IMAGE_PRESETS} ImagePresetName */

/**
 * 分享卡片的图（DESIGN 3.18，F8，M5）：每张照片一张 1200×630 的 JPEG（社交网站不一定认 AVIF、WebP），
 * 中文页、英文页共用。构建以后由 src/build/share-images.js 从母版图做出来，做法在 src/build/share-image.js。
 * - cover：宽高比在这个范围里的横图（3:2、16:9 等）居中裁满；竖图、方图、全景图整张放进底色，不裁；
 *   空出来的两边（或上下）填网站底色 --bg（颜色只写在 tokens.css，出图时从那里读）；
 * - maxBytes：一张不超过 300KB（WhatsApp 官方上限 600KB，300KB 更稳）。从 quality.start 开始，
 *   放不下就每次降 quality.step，最低 quality.min。
 */
export const SHARE_IMAGE = Object.freeze({
  width: 1200,
  height: 630,
  format: 'jpeg',
  type: 'image/jpeg',
  cover: Object.freeze({ min: 1.4, max: 2.4 }),
  maxBytes: 300 * 1024,
  quality: Object.freeze({ start: 80, step: 5, min: 50 }),
});

/** 每页最先看到的那一块：前几张不懒加载（8.6） */
export const EAGER_COUNT = 6;
