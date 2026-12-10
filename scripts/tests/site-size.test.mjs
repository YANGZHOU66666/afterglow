// @ts-check
/** 整站体积：700MB 提醒、950MB 报错，说明哪几档最占地方（scripts/lib/verify/site-size.js，独立审查第 7 条） */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SITE_LIMIT_BYTES, SITE_WARN_BYTES, checkSiteSize } from '../lib/verify/site-size.js';

const MB = 1024 * 1024;
const widths = new Map([[400, 20 * MB], [2400, 400 * MB], [1600, 200 * MB], [800, 60 * MB]]);

describe('checkSiteSize', () => {
  it('700MB 以内不说话', () => {
    assert.deepEqual(checkSiteSize(SITE_WARN_BYTES, widths), { level: 'ok' });
  });

  it('超过 700MB：提醒，列出最占地方的三档', () => {
    const r = checkSiteSize(SITE_WARN_BYTES + 1, widths);
    assert.equal(r.level, 'warning');
    if ('message' in r) {
      assert.match(r.message, /^整站 700\.00 MB，已经超过 700\.00 MB，离预算 950\.00 MB 不远了（GitHub Pages 上限 1GB）。/);
      assert.match(r.message, /最占地方的几档：2400 宽的共 400\.00 MB、1600 宽的共 200\.00 MB、800 宽的共 60\.00 MB。可以在 src\/model\/image-presets\.js 里/);
    }
  });

  it('超过 950MB：报错，同样说明怎么减', () => {
    const r = checkSiteSize(SITE_LIMIT_BYTES + MB, widths);
    assert.equal(r.level, 'error');
    if ('message' in r) assert.match(r.message, /^整站 951\.00 MB，超过预算 950\.00 MB（GitHub Pages 上限 1GB）。最占地方的几档：2400 宽/);
    const none = checkSiteSize(SITE_LIMIT_BYTES + MB, new Map());
    if ('message' in none) assert.match(none.message, /可以在 src\/model\/image-presets\.js 里减少图片的宽度档位$/);
  });
});
