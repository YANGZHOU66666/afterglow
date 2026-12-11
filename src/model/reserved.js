// @ts-check
/**
 * 系列 id 不能用的名字（ARCHITECTURE.md 3.2）。不手写，由三样合起来：
 * 网址用到的顶层网址段、静态文件夹、所有语言代码。以后加页面、加文件夹、加语言，名单自动跟上。
 */
import { TOP_SEGMENTS, ASSET_DIRS } from '../core/routes.js';
import { LOCALE_CODES } from '../i18n/locales.js';

export const RESERVED_SERIES_IDS = Object.freeze([...new Set([...TOP_SEGMENTS, ...ASSET_DIRS, ...LOCALE_CODES])]);
