// @ts-check
/** theme-color 和 --bg 出自同一处（DESIGN 2.1）：构建时从 tokens.css 读 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { cssVar } from '../../src/styles/token-value.js';
import { ROWS_H, gridSizes } from '../../src/model/image-presets.js';

const TOKENS = readFileSync(new URL('../../src/styles/tokens.css', import.meta.url), 'utf8');

describe('cssVar', () => {
  it('从 tokens.css 读出 --bg（theme-color 用它）', () => {
    assert.equal(cssVar(TOKENS, '--bg'), '#0B0B0C');
    assert.equal(cssVar(TOKENS, '--sub-on'), '#CDCED0');
  });

  it('不会把 --bar-glass 之类名字更长的变量、注释里的写法当成要找的', () => {
    const css = ':root {\n  /* --bg: #ffffff; */\n  --bg-soft: #111;\n  --bg: #222;\n}';
    assert.equal(cssVar(css, '--bg'), '#222');
  });

  it('没有这个变量：构建时报中文错', () => {
    assert.throws(() => cssVar(':root { --ink: #fff; }', '--bg'), /tokens\.css 里没有 --bg/);
  });
});

describe('等高行的基准行高只出自 tokens.css（DESIGN 4.1）', () => {
  it('image-presets 估 sizes 用的 H 和 --rows-h 一样', () => {
    assert.equal(cssVar(TOKENS, '--rows-h').replace(/\s+/g, ' '), `clamp(120px, ${ROWS_H.vw}vw, ${ROWS_H.max}px)`);
  });

  it('gridSizes：手机上横图整行、竖图半行；电脑上按宽高比估，不超过整屏宽', () => {
    assert.equal(gridSizes(1.5), '(max-width: 720px) 100vw, min(100vw, 37.1vw, 624px)');
    assert.equal(gridSizes(0.67), '(max-width: 720px) 50vw, min(100vw, 16.5vw, 279px)');
    assert.match(gridSizes(4), /min\(100vw, 98\.8vw, 1664px\)$/);
  });
});

describe('目录小图的 sizes（质检 M1 问题 3）', () => {
  it('thumb.sizes 等于 tokens.css 的 --thumb-w（小图实际显示的宽度），不多下载一档', async () => {
    const { IMAGE_PRESETS } = await import('../../src/model/image-presets.js');
    assert.equal(IMAGE_PRESETS.thumb.sizes, cssVar(TOKENS, '--thumb-w'));
  });
});
