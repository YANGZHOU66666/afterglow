// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ConfigText, ConfigLine, toLocalized, toLocalizedLine, isMissingEnglish, hasHan } from '../../src/model/localized.js';
import { DisplaySettingsSchema } from '../../src/model/settings.js';
import { PHOTO_TEXT_FIELDS, PhotoTextFields, PhotoTextCatalogFields } from '../../src/model/photo-text.js';
import { LOCALE_CODES } from '../../src/i18n/locales.js';

describe('文字的三种写法（4.2 节）', () => {
  it('配置里都能读', () => {
    for (const v of ['外滩', ['第一段', '第二段'], { zh: '外滩' }, { zh: '外滩', en: 'The Bund' }, { zh: ['甲', '乙'], en: ['A', 'B'] }]) assert.ok(ConfigText.safeParse(v).success, JSON.stringify(v));
    for (const v of ['外滩', { zh: '外滩', en: 'The Bund' }]) assert.ok(ConfigLine.safeParse(v).success);
    for (const v of [['外滩'], { en: 'x' }, { zh: '外滩', eng: 'x' }, 3]) assert.ok(!ConfigLine.safeParse(v).success, JSON.stringify(v));
  });

  it('中英对象的键就是网站的语言', () => {
    const def = /** @type {any} */ (ConfigLine)._zod.def.options[1]._zod.def.shape;
    assert.deepEqual(Object.keys(def), LOCALE_CODES);
  });

  it('只写一个字符串一定是中文', () => {
    assert.deepEqual(toLocalized('外滩'), { zh: ['外滩'] });
    assert.deepEqual(toLocalized(['第一段', '第二段']), { zh: ['第一段', '第二段'] });
    assert.deepEqual(toLocalizedLine('外滩'), { zh: '外滩' });
  });

  it('写全两种', () => {
    assert.deepEqual(toLocalized({ zh: '外滩', en: 'The Bund' }), { zh: ['外滩'], en: ['The Bund'] });
    assert.deepEqual(toLocalizedLine({ zh: '外滩', en: 'The Bund' }), { zh: '外滩', en: 'The Bund' });
  });

  it('不含汉字的两种语言通用：不算缺英文', () => {
    assert.deepEqual(toLocalizedLine('Instagram'), { zh: 'Instagram', en: 'Instagram' });
    assert.deepEqual(toLocalized('Afterglow'), { zh: ['Afterglow'], en: ['Afterglow'] });
    assert.equal(isMissingEnglish('Instagram'), false);
    assert.equal(isMissingEnglish('Zhou Yang'), false);
    assert.equal(isMissingEnglish('外滩'), true);
    assert.equal(isMissingEnglish({ zh: '外滩', en: '' }), true, '英文写了空字符串当作没写');
    assert.equal(isMissingEnglish({ zh: '外滩', en: 'The Bund' }), false);
    assert.equal(isMissingEnglish(['A', '第二段']), true);
  });

  it('去掉空段、首尾空白', () => {
    assert.deepEqual(toLocalized({ zh: [' 甲 ', '', '乙'], en: ['  '] }), { zh: ['甲', '乙'] });
    assert.deepEqual(toLocalizedLine({ zh: ' 外滩 ', en: ' ' }), { zh: '外滩' });
  });

  it('hasHan', () => {
    assert.ok(hasHan('外滩 The Bund'));
    assert.ok(!hasHan('Café · 2025'));
    assert.ok(!hasHan('「」，。'), '中文标点不算汉字');
  });
});

describe('显示设置（4.2 节）', () => {
  it('默认值和范围', () => {
    assert.deepEqual(DisplaySettingsSchema.parse({}), { heroCount: 6, featuredPerPage: 24, allPhotosPerPage: 24, drawerSeries: 8 });
    for (const bad of [{ heroCount: 0 }, { heroCount: 13 }, { featuredPerPage: 5 }, { allPhotosPerPage: 201 }, { drawerSeries: 51 }, { heroCount: 1.5 }, { extra: 1 }]) {
      assert.ok(!DisplaySettingsSchema.safeParse(bad).success, JSON.stringify(bad));
    }
  });
});

describe('照片的文字字段（4.3 节例 2）', () => {
  it('配置和发布数据用同一张字段表', () => {
    assert.deepEqual(Object.keys(PhotoTextFields), Object.keys(PHOTO_TEXT_FIELDS));
    assert.deepEqual(Object.keys(PhotoTextCatalogFields), Object.keys(PHOTO_TEXT_FIELDS));
  });
});
