// @ts-check
/**
 * 视图测试的夹具（ARCHITECTURE.md 2.4「测试」）：示例配置（17 张，中英双语）组装出发布数据，
 * 去掉两处英文（测退回中文），再加一张只在精选里的照片。不读真实的 originals/，不用 Astro、不用构建。
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseConfig } from '../../scripts/lib/config/read-config.js';
import { completeCatalog, planCatalog } from '../../scripts/lib/catalog/plan-catalog.js';
import { createSite } from '../../src/views/site.js';

const EXAMPLE = fileURLToPath(new URL('../../schema/afterglow.example.json', import.meta.url));
/** 全景（宽高比 > 2）：示例里的上海三张 */
const PANORAMAS = new Set(['12-shanghai-storefront-dusk', '16-shanghai-bund-night-panorama', '17-shanghai-candy-store-night']);
/** 只在精选里的照片（不在任何系列里） */
export const FEATURED_ONLY = '99-featured-only';
/** 夹具里去掉了英文图片描述的照片 */
export const MISSING_EN_ALT = '06-nyc-f-train-skyline';

/**
 * @param {(config: any) => void} [edit] 改一下示例配置再组装
 */
export function exampleCatalog(edit) {
  const raw = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  raw.home.featured.push(FEATURED_ONLY);
  // 故意缺两处英文，测退回中文：blue-hour 的介绍、06 的图片描述
  const blueHour = raw.series.find((/** @type {any} */ s) => s.id === 'blue-hour');
  blueHour.intro = blueHour.intro.zh;
  raw.photos[MISSING_EN_ALT].alt = raw.photos[MISSING_EN_ALT].alt.zh;
  edit?.(raw);
  const loaded = parseConfig(JSON.stringify(raw, null, 2), 'afterglow.json');
  if (!loaded.value) throw new Error(JSON.stringify(loaded.problems));
  const ids = [...new Set([...raw.series.flatMap((/** @type {any} */ s) => s.photos), ...raw.home.featured])];
  const files = ids.map((id) => ({ id, source: `x/${id}.jpg`, hash: `sha256:${id}`, size: 1, mtimeMs: 1 }));
  const plan = planCatalog(loaded.value, files);
  if (!plan.value) throw new Error(JSON.stringify(plan.problems));
  const masters = new Map(
    plan.value.photos.map((p) => [
      p.id,
      {
        file: `${p.id}.0000abcd.jpg`,
        width: 2000,
        height: PANORAMAS.has(p.id) ? 738 : p.id.includes('nyc-f-train') ? 3000 : 1333,
        placeholder: 'data:image/webp;base64,AA',
        color: '#808080',
        possiblyDamaged: false,
        pipeline: 'v1',
      },
    ]),
  );
  return completeCatalog(plan.value, masters).catalog;
}

/** 图片对象的占位：记下是哪个母版图 @param {(config: any) => void} [edit] */
export const exampleSite = (edit) =>
  createSite(exampleCatalog(edit), { basePath: '/afterglow', resolveImage: (file) => ({ placeholder: file }), resolveImageUrl: (file) => `/afterglow/_astro/${file}` });
