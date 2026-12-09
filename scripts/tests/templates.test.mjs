// @ts-check
/**
 * originals/_模板/ 里的模板（质检问题 13）：npm test
 *
 * 原样复制到对应位置也不会把说明文字发布出去：正文里的说明都是 <!-- --> 注释。
 * 模板在仓库外面（originals/ 不进仓库），找不到时跳过。只读，不改模板。
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { parseTextFile } from '../lib/text-file.mjs';

/** 和 sync 一样，从仓库往上找 originals/_模板 */
function findTemplates() {
  for (let d = fileURLToPath(new URL('../..', import.meta.url)); ; d = path.dirname(d)) {
    const candidate = path.join(d, 'originals', '_模板');
    if (existsSync(candidate)) return candidate;
    if (path.dirname(d) === d) return undefined;
  }
}
const dir = findTemplates();
const skip = dir ? false : '找不到 originals/_模板';

describe('模板', { skip }, () => {
  for (const [file, kind] of /** @type {const} */ ([
    ['_site.md', 'site'],
    ['_series.md', 'series'],
    ['照片同名.md', 'photo'],
  ])) {
    it(`${file}：能解析，正文里的说明都是注释，原样复制也不会发布说明文字`, () => {
      const r = parseTextFile(readFileSync(path.join(/** @type {string} */ (dir), file), 'utf8'), kind);
      assert.deepEqual(r.errors, []);
      assert.equal(r.body, '');
      assert.ok(r.fields.title, '示例标题还在，方便照着改');
    });
  }
});
