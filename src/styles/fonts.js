// @ts-check
/**
 * 自托管的西文字体（ARCHITECTURE.md 7.4，DESIGN 2.2）：Albert Sans 300、400，拉丁子集，woff2。
 * 文件在 public/fonts/，许可证 OFL.txt 放在一起（SIL Open Font License 1.1，没有保留字体名）。
 * 文件来自开源包 @fontsource/albert-sans 5.3.1（Google Fonts 的同一份字体，已经按拉丁字符子集化）。
 * Document.astro 按这张表写 @font-face 和预加载，文件名只写在这里。
 */

/** 拉丁子集包含的字符（含 © · × – —），和字体文件的子集一致 */
const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';

export const FONT_FAMILY = 'Albert Sans';

export const FONTS = Object.freeze([
  { file: 'albert-sans-latin-300-normal.woff2', weight: 300, unicodeRange: LATIN },
  { file: 'albert-sans-latin-400-normal.woff2', weight: 400, unicodeRange: LATIN },
]);

/**
 * @font-face 规则。
 * @param {string} base 网站根路径，以 / 结尾（例如 "/afterglow/"）
 */
export function fontFaceCss(base) {
  return FONTS.map(
    (f) =>
      `@font-face{font-family:"${FONT_FAMILY}";font-style:normal;font-weight:${f.weight};font-display:swap;` +
      `src:url(${base}fonts/${f.file}) format("woff2");unicode-range:${f.unicodeRange}}`,
  ).join('');
}
