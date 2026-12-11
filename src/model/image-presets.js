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
 * 等高行一格的 sizes：按这张照片的宽高比估它显示多宽，浏览器按它挑档位（DESIGN 第 4 节）。
 * - 电脑上：一格宽约「宽高比 × 行高」，行高在 H 上下浮动，按 1.3 H 估，不超过整屏宽；
 * - 手机上（≤720px）：横图、方图一行一张（整行宽），竖图一行两张（半行宽）。
 * @param {number} ratio 宽高比
 * @returns {string}
 */
export function gridSizes(ratio) {
  const r = ratio * 1.3;
  return `(max-width: 720px) ${ratio < 0.9 ? 50 : 100}vw, min(100vw, ${+(r * ROWS_H.vw).toFixed(1)}vw, ${Math.round(r * ROWS_H.max)}px)`;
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

/** 分享卡片：1200 宽的 JPEG（社交网站不一定认 AVIF、WebP） */
export const SHARE_IMAGE = Object.freeze({ width: 1200, format: 'jpeg' });

/** 每页最先看到的那一块：前几张不懒加载（8.6） */
export const EAGER_COUNT = 6;
