// @ts-check
/**
 * 网站图标（DESIGN 3.17）是设计给的成品，原样放在 public/，颜色写死在文件里。
 * 颜色只出自 tokens.css：图标里的颜色要等于 --acc（圆点）、--bg（主屏幕图标的底）。
 * 以后改了 token，这里会失败，提醒按 design/m1/favicon/_build/make.py 重新生成三个文件。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import sharp from 'sharp';
import { cssVar } from '../../src/styles/token-value.js';

const TOKENS = readFileSync(new URL('../../src/styles/tokens.css', import.meta.url), 'utf8');
const ACC = cssVar(TOKENS, '--acc');
const BG = cssVar(TOKENS, '--bg');
const file = (/** @type {string} */ name) => readFileSync(new URL(`../../public/${name}`, import.meta.url));
const hex = (/** @type {number[]} */ rgb) => `#${rgb.map((n) => n.toString(16).padStart(2, '0')).join('').toUpperCase()}`;

/** PNG 某一点的颜色和透明度 @param {Buffer} png @param {number} x @param {number} y */
async function pixel(png, x, y) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * 4;
  return { width: info.width, height: info.height, color: hex([data[i], data[i + 1], data[i + 2]]), alpha: data[i + 3] };
}

/** ICO 里的每一张（DESIGN 3.17：两张 PNG） @param {Buffer} ico */
function icoImages(ico) {
  assert.equal(ico.readUInt16LE(2), 1, '不是 ICO 文件');
  return Array.from({ length: ico.readUInt16LE(4) }, (_, n) => {
    const entry = 6 + n * 16;
    const size = ico.readUInt32LE(entry + 8);
    const offset = ico.readUInt32LE(entry + 12);
    return ico.subarray(offset, offset + size);
  });
}

describe('网站图标的颜色出自 tokens.css（DESIGN 3.17）', () => {
  it('favicon.svg 的 fill 等于 --acc', () => {
    const svg = file('favicon.svg').toString('utf8');
    const fills = [...svg.matchAll(/fill="([^"]+)"/g)].map((m) => m[1].toUpperCase());
    assert.deepEqual(fills, [ACC.toUpperCase()], `圆点应该是 --acc（${ACC}），改了 token 要重新生成图标`);
  });

  it('favicon.ico：16、32 两张 PNG，中间是 --acc，四角透明', async () => {
    const images = icoImages(file('favicon.ico'));
    const sizes = [];
    for (const png of images) {
      assert.equal(png.subarray(1, 4).toString('latin1'), 'PNG', 'ICO 里应该是 PNG');
      const { width = 0, height = 0 } = await sharp(png).metadata();
      const center = await pixel(png, width >> 1, height >> 1);
      assert.equal(center.color, ACC.toUpperCase(), `${center.width}×${center.height} 那张的圆点应该是 --acc`);
      assert.equal(center.alpha, 255);
      assert.equal((await pixel(png, 0, 0)).alpha, 0, `${center.width}×${center.height} 那张的四角应该透明`);
      sizes.push(`${center.width}x${center.height}`);
    }
    assert.deepEqual(sizes.sort(), ['16x16', '32x32']);
  });

  it('apple-touch-icon.png：180×180，中间是 --acc，底色是 --bg、不透明', async () => {
    const png = file('apple-touch-icon.png');
    const center = await pixel(png, 90, 90);
    assert.deepEqual([center.width, center.height], [180, 180]);
    assert.equal(center.color, ACC.toUpperCase(), '圆点应该是 --acc');
    const corner = await pixel(png, 0, 0);
    assert.equal(corner.color, BG.toUpperCase(), '底色应该是 --bg');
    assert.equal(corner.alpha, 255, 'iOS 不允许透明');
  });
});
