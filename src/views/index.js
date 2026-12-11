// @ts-check
/**
 * 视图的入口（ARCHITECTURE.md 2.4）。页面和组件只用这里给的数据：不自己拼网址、不自己排序分页、不自己挑语言。
 */
import { chrome } from './chrome.js';
import { about, allPages, allPhotosPages, allSeries, homePages, notFound, seriesPages } from './pages.js';
import { photoPages } from './photo.js';

export { createSite } from './site.js';
export { keyOf } from './keys.js';

export const views = Object.freeze({ chrome, homePages, seriesPages, photoPages, allPhotosPages, allSeries, about, notFound, allPages });
