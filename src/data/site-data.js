// @ts-check
/**
 * 唯一读 catalog.json 和母版图的地方（ARCHITECTURE.md 2.5）：检查格式，用 import.meta.glob 找到母版图，再交给 createSite。
 * 格式或引用不对就抛错：构建失败，线上保持上一个版本。
 */
import catalogJson from '../content/catalog.json';
import { parseCatalog } from '../model/catalog-schema.js';
import { createSite } from '../views/site.js';
import { BASE_PATH } from '../../site.config.mjs';

/** @type {Record<string, import('astro').ImageMetadata>} */
const masters = import.meta.glob('../assets/photos/*.jpg', { eager: true, import: 'default' });
const byFile = new Map(Object.entries(masters).map(([file, image]) => [file.slice(file.lastIndexOf('/') + 1), image]));

/** @param {string} file */
const master = (file) => {
  const image = byFile.get(file);
  if (!image) throw new Error(`找不到母版图 src/assets/photos/${file}。重新运行 npm run sync 即可`);
  return image;
};

export const site = createSite(parseCatalog(catalogJson), {
  basePath: BASE_PATH,
  // 只交出图片对象，由 <Picture> 出各档。不用母版图本身的网址（.src）：用到它，Astro 就会把母版图放进 dist/（ARCHITECTURE.md 5.3）
  resolveImage: master,
});
