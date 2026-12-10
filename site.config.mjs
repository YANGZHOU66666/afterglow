// @ts-check
// 全站集中配置。Astro 配置和图片处理脚本都从这里读取。

/**
 * 网站所在的域名（不含路径）。
 * 待确认：GitHub 用户名还没定，确认后只需要改这一行。
 */
export const SITE_URL = 'https://yangzhou66666.github.io';

/** 默认站名。originals/_site.md 里写了「标题」就用那个。 */
export const SITE_NAME = 'Afterglow';

/** 摄影站的路径前缀，对应 GitHub 仓库名 `photos`。见 docs/INTEGRATION.md 第 2 节。 */
export const BASE_PATH = '/photos';

/** 图片处理参数。改动后再跑 `npm run sync`，脚本会自动重新处理全部照片。 */
export const PHOTO_PIPELINE = {
  /** 母版图的长边上限（像素）。原图更小时不放大。 */
  maxEdge: 2400,
  /** 母版图的 JPEG 质量。 */
  jpegQuality: 85,
  /** 模糊占位图的宽度（像素）。 */
  placeholderWidth: 16,
};
