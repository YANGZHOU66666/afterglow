// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { SITE_URL, BASE_PATH } from './site.config.mjs';
import { DEFAULT_LOCALE, LOCALES, LOCALE_CODES } from './src/i18n/locales.js';
import { shareImages } from './src/build/share-images.js';

// 网址规则见工作区 docs/INTEGRATION.md 第 2 节。
export default defineConfig({
  site: SITE_URL,
  base: BASE_PATH,
  trailingSlash: 'always',
  integrations: [
    // 站点地图两种语言都列，每个网址写上另一种语言的对应网址（ARCHITECTURE.md 6.4）。语言表只在 locales.js
    sitemap({
      i18n: {
        defaultLocale: LOCALES[DEFAULT_LOCALE].pathPrefix || DEFAULT_LOCALE,
        locales: Object.fromEntries(LOCALE_CODES.map((l) => [LOCALES[l].pathPrefix || l, LOCALES[l].tag])),
      },
    }),
    // 分享卡片的图：构建以后从母版图出，放进 dist/_astro/（DESIGN 3.18，ARCHITECTURE.md 5.3）
    shareImages(),
  ],
});
