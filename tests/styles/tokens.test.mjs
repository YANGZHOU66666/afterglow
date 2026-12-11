// @ts-check
/** theme-color 和 --bg 出自同一处（DESIGN 2.1）：构建时从 tokens.css 读 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { cssVar } from '../../src/styles/token-value.js';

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

describe('目录小图的 sizes（质检 M1 问题 3）', () => {
  it('thumb.sizes 等于 tokens.css 的 --thumb-w（小图实际显示的宽度），不多下载一档', async () => {
    const { IMAGE_PRESETS } = await import('../../src/model/image-presets.js');
    assert.equal(IMAGE_PRESETS.thumb.sizes, cssVar(TOKENS, '--thumb-w'));
  });
});
