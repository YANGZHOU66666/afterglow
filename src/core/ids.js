// @ts-check
/**
 * 照片 id 和系列 id 的规则（ARCHITECTURE.md 3.2）。
 * L0 纯算法：不能有任何 import，构建时、浏览器里、sync 里用的是同一份。
 */

/** 系列 id 的格式：英文小写字母、数字、连字符，不以连字符开头或结尾。 */
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * 一个字符串的固定短码（FNV-1a，32 位，8 个十六进制字符）。
 * 只用来给「文件名里没有英文和数字」的照片起 id，不用于安全。
 * @param {string} text
 */
function shortHash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * 文件名 → 照片 id（沿用 M0 的规则）："DSC_1234.JPG" → "dsc-1234"。
 * - 去掉扩展名，转小写，不是英文字母或数字的字符换成连字符；
 * - 文件名里没有英文和数字时（「金门大桥.jpg」），用文件名算一个固定的短码 "p-1a2b3c4d"。
 * 配置里写的照片引用也先过一遍它再查，所以带不带扩展名、直接粘贴文件名都能对上。
 * @param {string} filename
 * @returns {string}
 */
export function photoIdFromFilename(filename) {
  const name = filename.split('/').pop() ?? filename;
  const base = /\.[A-Za-z0-9]{1,5}$/.test(name) ? name.replace(/\.[^.]+$/, '') : name;
  const slug = base
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (slug) return slug;
  return `p-${shortHash(base.normalize('NFC'))}`;
}
