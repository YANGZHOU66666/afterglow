// @ts-check
/** 文字文件解析的测试：npm test */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseTextFile, summarize } from '../lib/text-file.mjs';
import { photoIdFromFilename, titleFromFolder } from '../lib/scan.mjs';

describe('parseTextFile', () => {
  it('没有头部字段时，整个文件都是正文', () => {
    const r = parseTextFile('只有一段说明。\n', 'photo');
    assert.deepEqual(r, { fields: {}, body: '只有一段说明。', errors: [] });
  });

  it('空文件、空头部都可以', () => {
    assert.deepEqual(parseTextFile('', 'photo'), { fields: {}, body: '', errors: [] });
    assert.deepEqual(parseTextFile('---\n---\n', 'series'), { fields: {}, body: '', errors: [] });
    assert.deepEqual(parseTextFile('---\n# 只有注释\n---\n正文', 'series'), { fields: {}, body: '正文', errors: [] });
  });

  it('中文字段名，宽松的写法', () => {
    const r = parseTextFile(
      [
        '﻿---',
        '标题: 金门大桥',
        '精选: 是',
        '排序: 2',
        '替代文字: 粉色天空下的金门大桥',
        '相机: FUJIFILM X-T5',
        '焦距: 23mm',
        '光圈: f/1.4',
        '快门: 1/250 秒',
        'ISO: 400',
        '拍摄日期: 2025/10/12 18:30',
        '---',
        '',
        '第一段。',
        '',
        '第二段。',
      ].join('\r\n'),
      'photo',
    );
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.fields, {
      title: '金门大桥',
      featured: true,
      order: 2,
      alt: '粉色天空下的金门大桥',
      camera: 'FUJIFILM X-T5',
      focalLength: 23,
      aperture: 1.4,
      shutter: '1/250',
      iso: 400,
      takenAt: '2025-10-12T18:30:00',
    });
    assert.equal(r.body, '第一段。\n\n第二段。');
  });

  it('全角冒号、冒号后不空格也认', () => {
    const r = parseTextFile('---\n标题：金门大桥\n精选:是\n拍摄日期： 2025-10-12 18:30\n---\n', 'photo');
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.fields, { title: '金门大桥', featured: true, takenAt: '2025-10-12T18:30:00' });
  });

  it('正文里的 --- 不会被当成头部的结尾', () => {
    const r = parseTextFile('---\n# 上下两条 --- 之间是头部\n标题: A\n---\n正文\n\n---\n\n分隔线后', 'photo');
    assert.deepEqual(r.fields, { title: 'A' });
    assert.equal(r.body, '正文\n\n---\n\n分隔线后');
  });

  it('英文字段名也认', () => {
    const r = parseTextFile('---\ntitle: Golden Gate\nfeatured: true\n---\n', 'photo');
    assert.deepEqual(r.fields, { title: 'Golden Gate', featured: true });
  });

  it('精选：否 / false / 留空', () => {
    assert.equal(parseTextFile('---\n精选: 否\n---', 'photo').fields.featured, false);
    assert.equal(parseTextFile('---\n精选: false\n---', 'photo').fields.featured, false);
    assert.equal(parseTextFile('---\n精选:\n---', 'photo').fields.featured, undefined);
  });

  it('写错字段名时报错，并列出能写的字段', () => {
    const r = parseTextFile('---\n标提: 错别字\n---\n', 'series');
    assert.equal(r.errors.length, 1);
    assert.match(r.errors[0], /不认识的字段「标提」.*标题、排序、封面/);
  });

  it('同类文件才有的字段：系列文件里不能写「精选」', () => {
    const r = parseTextFile('---\n精选: 是\n---\n', 'series');
    assert.match(r.errors[0], /不认识的字段「精选」/);
  });

  it('值看不懂时报错', () => {
    const r = parseTextFile('---\n精选: 也许\n排序: 第一\n快门: 很快\n拍摄日期: 去年秋天\n---\n', 'photo');
    assert.equal(r.errors.length, 4);
    assert.match(r.errors.join('\n'), /精选」写「是」或「否」/);
  });

  it('YAML 写坏了报错，带行号', () => {
    const r = parseTextFile('---\n标题: [没闭合\n---\n', 'photo');
    assert.equal(r.errors.length, 1);
    assert.match(r.errors[0], /头部字段格式有误/);
  });

  it('同一个字段写两次报错', () => {
    const r = parseTextFile('---\nISO: 100\n感光度: 200\n---\n', 'photo');
    assert.match(r.errors[0], /写了两次/);
  });
});

describe('summarize', () => {
  it('取第一段纯文本，去掉 Markdown 记号', () => {
    assert.equal(summarize('# 标题\n\n这是 **加粗** 和 [链接](https://example.com)。\n\n第二段'), '这是 加粗 和 链接。');
    assert.equal(summarize(''), '');
    assert.equal(summarize('<!-- 注释 -->'), '');
    assert.equal(summarize('字'.repeat(200)).length, 119);
  });
});

describe('名字', () => {
  it('照片文件名 → 网址名', () => {
    assert.equal(photoIdFromFilename('01-sf-golden-gate-pink-dusk.jpg'), '01-sf-golden-gate-pink-dusk');
    assert.equal(photoIdFromFilename('DSC_1234.JPG'), 'dsc-1234');
    assert.equal(photoIdFromFilename('Kyoto Temple (2).jpeg'), 'kyoto-temple-2');
    assert.match(photoIdFromFilename('金门大桥.jpg'), /^p-[0-9a-f]{8}$/);
    assert.equal(photoIdFromFilename('金门大桥.jpg'), photoIdFromFilename('金门大桥.png'), '同名不同格式会撞名');
  });

  it('文件夹名 → 默认标题', () => {
    assert.equal(titleFromFolder('bay-area-dusk'), 'Bay Area Dusk');
    assert.equal(titleFromFolder('kyoto-2025'), 'Kyoto 2025');
  });
});
