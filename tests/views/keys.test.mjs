// @ts-check
/**
 * data-key（ARCHITECTURE.md 6.5）：固定的块名只能是 BLOCK_NAMES 里的。组件不能引用视图，所以固定块名由组件直接写，
 * 这里扫一遍组件、模板、布局，核对写法。
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { BLOCK_NAMES, keyOf } from '../../src/views/keys.js';

const DIRS = ['src/components', 'src/templates', 'src/layouts'];
const files = DIRS.flatMap((d) => readdirSync(d).filter((f) => f.endsWith('.astro')).map((f) => path.join(d, f)));

describe('data-key', () => {
  it('组件里直接写的 data-key="…" 都是 BLOCK_NAMES 里的块名', () => {
    const bad = [];
    let seen = 0;
    for (const f of files) {
      for (const m of readFileSync(f, 'utf8').matchAll(/\sdata-key="([^"]*)"/g)) {
        seen += 1;
        if (!(/** @type {readonly string[]} */ (BLOCK_NAMES)).includes(m[1])) bad.push(`${f}：${m[1]}`);
      }
    }
    assert.deepEqual(bad, []);
    assert.ok(seen >= 5, '至少页头、说明、页脚、返回、全部系列都写了');
  });

  it('keyOf 的写法', () => {
    assert.equal(keyOf.photo('01-a'), 'p:01-a');
    assert.equal(keyOf.series('bay'), 's:bay');
    assert.equal(keyOf.year(2025), 'y:2025');
    assert.equal(keyOf.year(undefined), 'y:unknown');
    assert.equal(keyOf.block('about', 3), 'about:3');
    assert.equal(keyOf.block('head'), 'head');
  });
});
