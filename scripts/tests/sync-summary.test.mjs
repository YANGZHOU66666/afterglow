// @ts-check
/** sync 结尾那一句「✓ 同步完成……」 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { syncSummary } from '../lib/sync-summary.js';

const changes = (/** @type {Partial<import('../lib/sync.js').SyncReport['changes']>} */ c = {}) => ({ added: [], updated: [], removed: [], unchanged: 0, textChanged: false, written: false, ...c });
const totals = { series: 4, photos: 18 };

describe('syncSummary', () => {
  it('和上次比：新增、更新、删除、文字；什么都没变时照实说', () => {
    assert.equal(syncSummary({ changes: changes({ added: ['a', 'b'], removed: ['c'], textChanged: true }), totals }), '✓ 同步完成：4 个系列，18 张照片。这次新增 2 张，删除 1 张，文字或排序有改动。');
    assert.equal(syncSummary({ changes: changes(), totals }), '✓ 同步完成：4 个系列，18 张照片。和上次相比没有变化。');
  });

  it('上次的发布记录读不出来（M1 质检问题 7）：不报「新增 18 张」，说按配置重新写了一份', () => {
    const s = syncSummary({ changes: changes({ added: Array.from({ length: 18 }, (_, i) => `p${i}`) }), totals, previousUnreadable: '不是完整的 JSON' });
    assert.equal(s, '✓ 同步完成：4 个系列，18 张照片。上次的发布记录读不出来，没法和上次比，这次按配置重新写了一份（共 18 张）。');
    assert.doesNotMatch(s, /新增/);
    assert.match(syncSummary({ changes: changes({ removed: ['x', 'y'] }), totals, previousUnreadable: '…' }), /，配置里没有的 2 张旧照片删掉了。$/);
  });
});
