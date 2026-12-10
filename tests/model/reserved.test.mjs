// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RESERVED_SERIES_IDS } from '../../src/model/reserved.js';

describe('RESERVED_SERIES_IDS', () => {
  it('网址段、静态文件夹、语言代码都在里面；404 不在', () => {
    for (const name of ['p', 'page', 'all', 'series', 'about', '_astro', 'fonts', 'zh', 'en']) assert.ok(RESERVED_SERIES_IDS.includes(name), name);
    assert.ok(!RESERVED_SERIES_IDS.includes('404'));
  });
});
