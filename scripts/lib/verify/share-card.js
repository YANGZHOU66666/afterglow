// @ts-check
/**
 * 分享卡片的检查（DESIGN 3.18，F8，M5；verify-dist 用）：
 * - 每页 <head> 的标签：齐不齐、和视图对不对得上（标题、描述、哪张图、替代文字）；
 * - 每张分享图：1200×630 的 JPEG、不超过 300KB（有没有元数据由 verify-dist 和别的图一起查）；
 * - 404 没有分享卡片的标签。
 * 都是纯函数：verify-dist 读好 HTML、图片的信息交进来，拿回中文的问题清单。
 */
import { SHARE_IMAGE } from '../../../src/model/image-presets.js';

/** @typedef {{ attrs: Record<string, string> }} MetaElement scanHtml 里的 <meta> */

/**
 * 一页应该有的分享卡片标签：[哪种属性, 名字, 内容]。和 HeadMeta.astro 写的一一对应（DESIGN 3.18 的标签表）。
 * @param {{ title: string, description: string, siteName: string, image: string, alt: string }} want
 * @returns {[string, string, string][]}
 */
export function expectedShareTags({ title, description, siteName, image, alt }) {
  return [
    ['name', 'description', description],
    ['property', 'og:title', title],
    ['property', 'og:description', description],
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', siteName],
    ['property', 'og:image', image],
    ['property', 'og:image:width', String(SHARE_IMAGE.width)],
    ['property', 'og:image:height', String(SHARE_IMAGE.height)],
    ['property', 'og:image:type', SHARE_IMAGE.type],
    ['property', 'og:image:alt', alt],
    ['name', 'twitter:card', 'summary_large_image'],
    ['name', 'twitter:image:alt', alt],
    ['itemprop', 'name', title],
    ['itemprop', 'description', description],
    ['itemprop', 'image', image],
  ];
}

/**
 * 一页的分享卡片标签对不对。
 * @param {MetaElement[]} metas 这一页所有的 <meta>（属性值已经解开 &amp; 这类转义）
 * @param {{ title: string, description: string, siteName: string, image: string, alt: string }} want
 * @param {string} siteRoot 网站的完整网址，以 / 结尾，例如 https://yangzhou66666.github.io/afterglow/
 * @returns {string[]} 问题（不带页面位置，由调用的人加）
 */
export function checkShareTags(metas, want, siteRoot) {
  /** @type {string[]} */
  const problems = [];
  if (!want.description.trim()) problems.push('描述是空的');
  if (!want.alt.trim()) problems.push('分享图的替代文字是空的');
  if (!want.image.startsWith(siteRoot)) problems.push(`分享图的网址 ${want.image} 要写完整的网址，以 ${siteRoot} 开头`);
  for (const [attr, name, content] of expectedShareTags(want)) {
    const found = metas.filter((m) => m.attrs[attr] === name);
    const tag = `<meta ${attr}="${name}">`;
    if (found.length === 0) problems.push(`没有 ${tag}`);
    else if (found.length > 1) problems.push(`${tag} 有 ${found.length} 个，应该只有一个`);
    else if ((found[0].attrs.content ?? '') !== content) problems.push(`${tag} 是「${found[0].attrs.content ?? ''}」，应该是「${content}」`);
  }
  return problems;
}

/**
 * 404 不加分享卡片（DESIGN 3.18「404」）：没有 og:、twitter:、itemprop 标签。
 * @param {MetaElement[]} metas
 * @returns {string[]}
 */
export function checkNoShareTags(metas) {
  const extra = metas.filter((m) => /^(og|twitter):/.test(m.attrs.property ?? m.attrs.name ?? '') || 'itemprop' in m.attrs);
  return extra.map((m) => `不该有分享卡片的标签 <meta ${'itemprop' in m.attrs ? `itemprop="${m.attrs.itemprop}"` : m.attrs.property ? `property="${m.attrs.property}"` : `name="${m.attrs.name}"`}>`);
}

/**
 * 一张分享图对不对：大小、尺寸、格式。
 * @param {{ name: string, bytes: number, width: number, height: number, format: string }} image
 * @returns {string[]}
 */
export function checkShareImage({ name, bytes, width, height, format }) {
  /** @type {string[]} */
  const problems = [];
  if (format !== 'jpeg') problems.push(`分享图 ${name} 是 ${format}，应该是 JPEG`);
  if (width !== SHARE_IMAGE.width || height !== SHARE_IMAGE.height) problems.push(`分享图 ${name} 是 ${width}×${height}，应该是 ${SHARE_IMAGE.width}×${SHARE_IMAGE.height}`);
  if (bytes > SHARE_IMAGE.maxBytes) {
    problems.push(
      `分享图 ${name} 有 ${(bytes / 1024).toFixed(1)} KB，超过 ${SHARE_IMAGE.maxBytes / 1024} KB（WhatsApp 等 App 可能不显示大图）。` +
        `质量降到 ${SHARE_IMAGE.quality.min} 还放不下，多半是照片噪点特别多：修图时降噪再重新导出，或者调低 src/model/image-presets.js 里 SHARE_IMAGE 的 quality.min`,
    );
  }
  return problems;
}
