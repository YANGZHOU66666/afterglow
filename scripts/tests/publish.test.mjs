// @ts-check
/**
 * 一次性发布（ARCHITECTURE.md 1.1）：新母版图 → catalog.json → 删旧母版图。中途失败时仓库仍是一个完整的版本。
 */
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { CATALOG_FILE, MASTER_DIR } from '../../src/model/catalog-schema.js';
import { publish, renderCatalog, writeAtomic } from '../lib/publish.js';

/** @type {string} */ let root;
/** @type {string} */ let stage;
const masters = async () => (existsSync(path.join(root, MASTER_DIR)) ? (await readdir(path.join(root, MASTER_DIR))).sort() : []);
const catalogText = () => readFile(path.join(root, CATALOG_FILE), 'utf8');
/** 母版图目录和 catalog.json 旁边留下的临时文件 */
const leftovers = async () =>
  [path.join(root, MASTER_DIR), path.dirname(path.join(root, CATALOG_FILE))].flatMap((dir) => (existsSync(dir) ? readdirSync(dir) : [])).filter((f) => f.includes('.tmp-'));
/** 只有 photos 的假 catalog（publish 只看 photos[].file） @param {string[]} files */
const catalog = (files) => /** @type {any} */ ({ format: 1, photos: files.map((file) => ({ file })) });

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'afterglow-publish-'));
  stage = path.join(root, '.cache', 'stage');
  await mkdir(stage, { recursive: true });
  // 上一个版本：两张母版图 + catalog.json
  await mkdir(path.join(root, MASTER_DIR), { recursive: true });
  for (const f of ['a.11111111.jpg', 'b.22222222.jpg']) await writeFile(path.join(root, MASTER_DIR, f), f);
  await mkdir(path.dirname(path.join(root, CATALOG_FILE)), { recursive: true });
  await writeFile(path.join(root, CATALOG_FILE), renderCatalog(catalog(['a.11111111.jpg', 'b.22222222.jpg'])));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('publish', () => {
  it('正常：新母版图搬进来，catalog.json 换掉，不再用的旧母版图删掉', async () => {
    await writeFile(path.join(stage, 'b.33333333.jpg'), 'new b');
    const r = await publish({ root, catalog: catalog(['a.11111111.jpg', 'b.33333333.jpg']), stageDir: stage, staged: ['b.33333333.jpg'] });
    assert.equal(r.written, true);
    assert.deepEqual(r.removed, ['b.22222222.jpg']);
    assert.deepEqual(await masters(), ['a.11111111.jpg', 'b.33333333.jpg']);
    assert.equal(await readFile(path.join(root, MASTER_DIR, 'b.33333333.jpg'), 'utf8'), 'new b');
    assert.match(await catalogText(), /b\.33333333\.jpg/);
    assert.deepEqual(await leftovers(), [], '没有留下临时文件');
  });

  it('搬完新母版图、写 catalog.json 之前中断：catalog.json 还是旧的，旧母版图都在（构建出来的还是上一个版本）', async () => {
    const before = await catalogText();
    await writeFile(path.join(stage, 'b.33333333.jpg'), 'new b');
    await assert.rejects(
      publish({
        root,
        catalog: catalog(['a.11111111.jpg', 'b.33333333.jpg']),
        stageDir: stage,
        staged: ['b.33333333.jpg'],
        onStep: (step) => {
          if (step === 'masters') throw new Error('模拟中断');
        },
      }),
      /模拟中断/,
    );
    assert.equal(await catalogText(), before);
    const files = await masters();
    for (const f of JSON.parse(before).photos.map((/** @type {any} */ p) => p.file)) assert.ok(files.includes(f), `${f} 还在`);

    // 再运行一次就完整了，多出来的那张也会被收拾掉
    await writeFile(path.join(stage, 'b.33333333.jpg'), 'new b');
    await publish({ root, catalog: catalog(['a.11111111.jpg']), stageDir: stage, staged: [] });
    assert.deepEqual(await masters(), ['a.11111111.jpg']);
  });

  it('写完 catalog.json、删旧母版图之前中断：新版本完整，旧母版图下次再删', async () => {
    await writeFile(path.join(stage, 'c.44444444.jpg'), 'c');
    await assert.rejects(
      publish({
        root,
        catalog: catalog(['a.11111111.jpg', 'c.44444444.jpg']),
        stageDir: stage,
        staged: ['c.44444444.jpg'],
        onStep: (step) => {
          if (step === 'catalog') throw new Error('模拟中断');
        },
      }),
    );
    const files = await masters();
    for (const f of JSON.parse(await catalogText()).photos.map((/** @type {any} */ p) => p.file)) assert.ok(files.includes(f), `${f} 在`);
    assert.deepEqual(await leftovers(), [], '没有留下临时文件');
  });

  it('写 catalog.json 失败（改名那一步出错）：报错，不留下写了一半的临时文件，旧的 catalog.json 不动', async () => {
    const before = await catalogText();
    // 目标是一个有内容的文件夹：临时文件写得进去，改名会失败
    const target = path.join(root, path.dirname(CATALOG_FILE), 'catalog-dir');
    await mkdir(path.join(target, 'x'), { recursive: true });
    await assert.rejects(writeAtomic(target, '{}'));
    assert.deepEqual(await leftovers(), [], '失败时临时文件也删掉了');
    assert.equal(await catalogText(), before);
  });

  it('内容没变：catalog.json 不重写；同一个指纹的母版图已经在了就不再搬', async () => {
    await writeFile(path.join(stage, 'a.11111111.jpg'), '暂存区里的同一张');
    const r = await publish({ root, catalog: catalog(['a.11111111.jpg', 'b.22222222.jpg']), stageDir: stage, staged: ['a.11111111.jpg'] });
    assert.equal(r.written, false);
    assert.deepEqual(r.removed, []);
    assert.equal(await readFile(path.join(root, MASTER_DIR, 'a.11111111.jpg'), 'utf8'), 'a.11111111.jpg');
  });

  it('母版图目录里的子文件夹（M0 的旧格式）一起清掉', async () => {
    await mkdir(path.join(root, MASTER_DIR, 'bay-area-dusk'));
    await writeFile(path.join(root, MASTER_DIR, 'bay-area-dusk', '01.jpg'), 'old');
    await publish({ root, catalog: catalog(['a.11111111.jpg', 'b.22222222.jpg']), stageDir: stage, staged: [] });
    assert.deepEqual(await masters(), ['a.11111111.jpg', 'b.22222222.jpg']);
  });
});
