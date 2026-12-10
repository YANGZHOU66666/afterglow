// @ts-check
/**
 * 扫描原图目录时的提示：npm test
 * 网址重名（质检问题 6）、不支持的格式（问题 10）、文件夹名的建议（问题 14）。
 */
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, describe, it } from 'node:test';
import { scanOriginals } from '../lib/scan.mjs';

/** @type {string} */ let originals;
/** @param {string} rel @param {string} [data] */
const put = async (rel, data = 'x') => {
  await mkdir(path.dirname(path.join(originals, rel)), { recursive: true });
  await writeFile(path.join(originals, rel), data);
};

beforeEach(async () => {
  originals = await mkdtemp(path.join(os.tmpdir(), 'afterglow-scan-'));
});
after(async () => {
  if (originals) await rm(originals, { recursive: true, force: true });
});

describe('问题 6：网址重名的提示', () => {
  it('中文文件名：说明网址只保留英文和数字，给出改法', async () => {
    await put('s/金门-1.jpg');
    await put('s/海湾-1.jpg');
    const { errors } = await scanOriginals(originals);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /^s\/：「海湾-1\.jpg」和「金门-1\.jpg」在网址里都会变成「1」：网址只保留文件名里的英文字母和数字（不分大小写），中文和其他符号会被去掉。/);
    assert.match(errors[0], /比如在前面加上编号：「01-海湾-1\.jpg」「02-金门-1\.jpg」/);
  });

  it('同一张照片两种格式：直接说留一个', async () => {
    await put('s/01.heic');
    await put('s/01.jpg');
    const { errors } = await scanOriginals(originals);
    assert.deepEqual(errors, ['s/：「01.heic」和「01.jpg」是同一张照片的两种格式，留一个就好（另一个移出这个文件夹）']);
  });

  it('只差大小写或符号', async () => {
    await put('s/DSC_1.jpg');
    await put('s/dsc 1.png');
    const { errors } = await scanOriginals(originals);
    assert.match(errors[0], /在网址里都会变成「dsc-1」.*（不分大小写），其他符号都会变成连字符/);
  });
});

describe('问题 10：不支持的格式要提示，不能悄悄跳过', () => {
  it('GIF、BMP、PSD、RAW、视频：各一条提示；照片、文字、隐藏文件、其他文件不提示', async () => {
    await put('s/01.jpg');
    await put('s/02.gif');
    await put('s/03.BMP');
    await put('s/04.psd');
    await put('s/05.CR3');
    await put('s/06.mov');
    await put('s/01.md', '说明');
    await put('s/.DS_Store');
    await put('s/_草稿.gif');
    await put('s/notes.txt');
    const { warnings, series } = await scanOriginals(originals);
    assert.deepEqual(warnings, [
      's/02.gif：不支持 GIF 格式，已跳过。请先导出成 JPEG 再放进来',
      's/03.BMP：不支持 BMP 格式，已跳过。请先导出成 JPEG 再放进来',
      's/04.psd：不支持 PSD 格式，已跳过。请先导出成 JPEG 再放进来',
      's/05.CR3：RAW 格式不能直接处理，已跳过。请先导出成 JPEG 再放进来',
      's/06.mov：这是视频，网站只放照片，已跳过',
    ]);
    assert.deepEqual(series[0].photos.map((p) => p.filename), ['01.jpg']);
  });
});

describe('问题 14：文件夹名的建议不能和已有的重复', () => {
  it('「Tokyo!」建议的「tokyo」已经有了：改建议「tokyo-2」；两个文件夹的建议也不重复', async () => {
    await put('tokyo/01.jpg');
    await put('Tokyo!/01.jpg');
    await put('Kyoto 2025/01.jpg');
    await put('kyoto_2025/01.jpg');
    const { errors } = await scanOriginals(originals);
    const joined = errors.join('\n');
    assert.match(joined, /文件夹「Tokyo!」.*比如改成「tokyo-2」（「tokyo」已经有了）/);
    assert.match(joined, /文件夹「Kyoto 2025」.*比如改成「kyoto-2025」/);
    assert.match(joined, /文件夹「kyoto_2025」.*比如改成「kyoto-2025-2」（「kyoto-2025」已经有了）/);
  });
});

describe('问题 18：拍摄日期不存在时，报错带文件名和行号', () => {
  it('s/01.md 第 3 行：「拍摄日期」没有 13 月', async () => {
    await put('s/01.jpg');
    await put('s/01.md', '---\n标题: A\n拍摄日期: 2025-13-45\n---\n');
    const { errors } = await scanOriginals(originals);
    assert.deepEqual(errors, ['s/01.md 第 3 行：「拍摄日期」没有 13 月，现在写的是「2025-13-45」']);
  });
});
