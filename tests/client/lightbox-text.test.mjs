// @ts-check
/** 大图的文字（client/lib/lightbox-text.js）和手势（client/lib/swipe.js）：纯函数，脚本里没有界面文字（ARCHITECTURE 8.2） */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { announce, readList } from '../../src/client/lib/lightbox-text.js';
import { SWIPE_MIN, plainClick, swipeStep } from '../../src/client/lib/swipe.js';
import { UI } from '../../src/i18n/ui.js';

describe('大图的文字', () => {
  it('格子上的 JSON 数组读回来和写进去的一样；坏的、不是字符串的项当没有', () => {
    const parts = ['50mm', 'f/5.6', '1/30 秒', 'ISO 640'];
    assert.deepEqual(readList(JSON.stringify(parts)), parts);
    assert.deepEqual(readList(JSON.stringify(['Sony α7 IV', 'FE "24-70mm" F2.8 <GM II>'])), ['Sony α7 IV', 'FE "24-70mm" F2.8 <GM II>']);
    for (const bad of [undefined, '', '{', '"x"', '{"a":1}', '[1, null, ""]']) assert.deepEqual(readList(bad), [], String(bad));
  });

  it('读屏播报：外壳上的模板填出来，和界面文字表直接算的一样；没有标题时不写冒号', () => {
    for (const l of /** @type {const} */ (['zh', 'en'])) {
      const ui = UI[l];
      const open = ui.photoOpened('{n}', '{m}', '{t}');
      const sw = ui.photoOf('{n}', '{m}', '{t}');
      assert.equal(announce(open, 3, 17, ui.titleSep, '标题'), ui.photoOpened(3, 17, ui.titleSep + '标题'), l);
      assert.equal(announce(sw, 3, 17, ui.titleSep, undefined), ui.photoOf(3, 17), l);
    }
    assert.equal(announce(UI.zh.photoOpened('{n}', '{m}', '{t}'), 1, 5, UI.zh.titleSep, '粉色黄昏'), '第 1 张，共 5 张：粉色黄昏。按左右方向键切换，按 Esc 关闭。');
    assert.equal(announce(UI.en.photoOf('{n}', '{m}', '{t}'), 2, 5, UI.en.titleSep, ''), 'Photo 2 of 5');
  });

  it('标题退回了中文（格子上有 data-title-lang，英文页上只有中文的标题）：播报不念标题（DESIGN 3.11、第 8 节第 7 条，M5 质检 F 轮）', () => {
    const en = UI.en;
    assert.equal(announce(en.photoOf('{n}', '{m}', '{t}'), 2, 5, en.titleSep, '外滩', 'zh-CN'), 'Photo 2 of 5');
    assert.equal(
      announce(en.photoOpened('{n}', '{m}', '{t}'), 2, 5, en.titleSep, '外滩', 'zh-CN'),
      'Photo 2 of 5. Use the left and right arrow keys to browse, and Escape to close.',
    );
    assert.equal(announce(en.photoOpenedTouch('{n}', '{m}', '{t}'), 2, 5, en.titleSep, '外滩', 'zh-CN'), 'Photo 2 of 5.');
    assert.equal(announce(en.photoOf('{n}', '{m}', '{t}'), 2, 5, en.titleSep, 'The Bund', undefined), 'Photo 2 of 5: The Bund', '有英文的照旧');
  });
});

describe('手势（轮播、大图、单张大图页共用）', () => {
  it('横向超过 40px、而且是竖向的 1.5 倍以上才算滑动；往左是下一张', () => {
    assert.equal(swipeStep(-120, 10), 1);
    assert.equal(swipeStep(120, 0), -1);
    assert.equal(swipeStep(-SWIPE_MIN, 0), 0, '正好 40 不算');
    assert.equal(swipeStep(-30, 0), 0);
    assert.equal(swipeStep(-60, 80), 0, '偏竖');
    assert.equal(swipeStep(-60, 40), 0, '不到 1.5 倍');
    assert.equal(swipeStep(-61, 40), 1);
  });

  it('普通点击：左键、没按 Ctrl、Cmd、Shift、Alt', () => {
    const click = (/** @type {Partial<MouseEvent>} */ e) => plainClick(/** @type {MouseEvent} */ ({ button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...e }));
    assert.equal(click({}), true);
    for (const k of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey']) assert.equal(click({ [k]: true }), false, k);
    assert.equal(click({ button: 1 }), false, '中键');
  });
});
