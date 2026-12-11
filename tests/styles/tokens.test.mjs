// @ts-check
/** theme-color 和 --bg 出自同一处（DESIGN 2.1）：构建时从 tokens.css 读 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { cssVar } from '../../src/styles/token-value.js';
import { ROWS_H, ROWS_MOBILE, gridSizes, mobileLines, mobileShares } from '../../src/model/image-presets.js';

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

  it('手机上的排法和 tokens.css 一样：留白 clamp(20px, 5vw, …)、间距 6px、基准行高 = 可用宽度 / 1.8', () => {
    const { px, vw, until } = ROWS_MOBILE.pad;
    assert.match(cssVar(TOKENS, '--pad'), new RegExp(`^clamp\\(${px}px, ${vw}vw, (\\d+)px\\)$`));
    assert.equal(until, (px * 100) / vw, '400px 以下留白是 20px，以上是 5vw');
    const phone = TOKENS.slice(TOKENS.indexOf('@media (max-width: 720px)'));
    assert.equal(cssVar(phone, '--rows-gap'), `${ROWS_MOBILE.gap}px`);
    assert.equal(cssVar(phone, '--rows-h'), `calc((100vw - 2 * var(--pad)) / ${ROWS_MOBILE.ratio})`);
  });

  it('gridSizes：手机上按占一行的比例，减去留白和这一行的间距；电脑上按宽高比估，不超过整屏宽', () => {
    assert.equal(gridSizes(1.5, { share: 1, count: 1 }), '(max-width: 400px) calc(100vw - 40px), (max-width: 720px) 90vw, min(100vw, 37.1vw, 624px)');
    assert.equal(gridSizes(0.67, { share: 0.5, count: 2 }), '(max-width: 400px) calc((100vw - 40px - 6px) * 0.5), (max-width: 720px) calc((90vw - 6px) * 0.5), min(100vw, 16.5vw, 279px)');
    assert.match(gridSizes(4, { share: 1, count: 1 }), /min\(100vw, 98\.8vw, 1664px\)$/);
  });

  it('mobileLines / mobileShares：手机上按顺序换行（M2 质检问题 1：单独一行的竖图要整行宽）', () => {
    const P = 0.6669;
    const L = 1.5;
    // 纽约 · 深秋：竖、横、竖、横、竖，每张都单独一行
    assert.deepEqual(mobileShares([P, L, P, L, P]), Array(5).fill({ share: 1, count: 1 }));
    // 两张竖图挨着：并排，各占一半；第三张竖图放不下，单独一行
    assert.deepEqual(mobileShares([P, P, P]).map((m) => m.count), [2, 2, 1]);
    assert.ok(Math.abs(mobileShares([P, P])[0].share - 0.5) < 1e-9);
    // 宽高比不同的两张：按宽高比分
    const [a, b] = mobileShares([0.8, 0.6]);
    assert.ok(Math.abs(a.share - 0.8 / 1.4) < 1e-9 && Math.abs(b.share - 0.6 / 1.4) < 1e-9);
    // 只差 6px 间距的组合：窄屏放不下、宽屏放得下，取占得多的（单独一行）
    const tight = [0.9, 0.87];
    assert.deepEqual(mobileLines(tight, 260), [[0], [1]]);
    assert.deepEqual(mobileLines(tight, 648), [[0, 1]]);
    assert.deepEqual(mobileShares(tight), [{ share: 1, count: 1 }, { share: 1, count: 1 }]);
  });
});

describe('目录小图的 sizes（质检 M1 问题 3）', () => {
  it('thumb.sizes 等于 tokens.css 的 --thumb-w（小图实际显示的宽度），不多下载一档', async () => {
    const { IMAGE_PRESETS } = await import('../../src/model/image-presets.js');
    assert.equal(IMAGE_PRESETS.thumb.sizes, cssVar(TOKENS, '--thumb-w'));
  });
});
