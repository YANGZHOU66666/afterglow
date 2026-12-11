// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { photoIdFromFilename, SLUG_RE } from '../../src/core/ids.js';

describe('photoIdFromFilename', () => {
  it('去扩展名、转小写、别的字符换成连字符（沿用 M0）', () => {
    assert.equal(photoIdFromFilename('01-sf-golden-gate-pink-dusk.jpg'), '01-sf-golden-gate-pink-dusk');
    assert.equal(photoIdFromFilename('DSC_1234.JPG'), 'dsc-1234');
    assert.equal(photoIdFromFilename('My Photo (2).heic'), 'my-photo-2');
    assert.equal(photoIdFromFilename('Café.jpg'), 'cafe');
  });

  it('配置里的引用：带不带扩展名、带文件夹都能对上', () => {
    const id = '01-sf-golden-gate-pink-dusk';
    assert.equal(photoIdFromFilename(id), id);
    assert.equal(photoIdFromFilename(`${id}.jpg`), id);
    assert.equal(photoIdFromFilename(`bay-area-dusk/${id}.jpg`), id);
  });

  it('文件名里有点的', () => {
    assert.equal(photoIdFromFilename('2025.08.12-sunset.jpg'), '2025-08-12-sunset');
    assert.equal(photoIdFromFilename('2025.08.12-sunset'), '2025-08-12-sunset');
  });

  it('没有英文和数字的文件名：固定的短码', () => {
    const a = photoIdFromFilename('金门大桥.jpg');
    assert.match(a, /^p-[0-9a-f]{8}$/);
    assert.equal(photoIdFromFilename('金门大桥.png'), a, '扩展名不同，短码一样（会报重名）');
    assert.equal(photoIdFromFilename('金门大桥'), a);
    assert.notEqual(photoIdFromFilename('外滩.jpg'), a);
  });
});

describe('SLUG_RE', () => {
  it('只认英文小写、数字、连字符', () => {
    for (const ok of ['bay-area-dusk', 'a', '2025', 'nyc-2']) assert.ok(SLUG_RE.test(ok), ok);
    for (const bad of ['Blue Hour', 'bay_area', '-a', 'a-', 'a--b', '湾区', '']) assert.ok(!SLUG_RE.test(bad), bad);
  });
});
