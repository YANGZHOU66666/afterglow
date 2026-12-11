// @ts-check
/**
 * 同步的端到端测试（ARCHITECTURE.md 12「同步」）：npm test
 *
 * 在临时目录里搭一个假的 originals/（照片 + afterglow.json）和假的仓库，模拟用户新增、换图、改名、删除、写错，
 * 检查 catalog.json 和母版图是否一一对应、出错时仓库一点不动、第二次同步不重新处理。不碰真实的 originals/ 和仓库。
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { CATALOG_FILE, MASTER_DIR, parseCatalog } from '../../src/model/catalog-schema.js';
import { findMetadata } from '../lib/photos/pipeline.js';
import { syncSite } from '../lib/sync.js';
import { config, jpeg, put, writeConfig } from './helpers.mjs';

const SETTINGS = { maxEdge: 400, jpegQuality: 80, placeholderWidth: 16 };

describe('npm run sync（照片 + afterglow.json）', () => {
  /** @type {string} */ let tmp;
  /** @type {string} */ let root;
  /** @type {string} */ let originals;

  /** @param {string} rel @param {string | Buffer} data */
  const add = (rel, data) => put(path.join(originals, rel), data);
  /** @param {string} rel */
  const del = (rel) => rm(path.join(originals, rel), { recursive: true, force: true });
  /** @param {Partial<Parameters<typeof syncSite>[0]>} [extra] */
  const sync = (extra = {}) =>
    syncSite({ root, originalsDir: originals, configFile: path.join(originals, 'afterglow.json'), settings: SETTINGS, heicConverter: null, ...extra });
  const errors = (/** @type {Awaited<ReturnType<typeof sync>>} */ r) => r.problems.filter((p) => p.level === 'error').map((p) => p.message);
  const catalogText = () => readFile(path.join(root, CATALOG_FILE), 'utf8');
  const catalog = async () => parseCatalog(JSON.parse(await catalogText()));
  const masters = async () => (await readdir(path.join(root, MASTER_DIR))).sort();
  /** 当前仓库的样子：catalog.json + 母版图列表 */
  const snapshot = async () => ({ catalog: await catalogText(), masters: await masters() });

  before(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'afterglow-sync-'));
    root = path.join(tmp, 'repo');
    originals = path.join(tmp, 'originals');
    await mkdir(root, { recursive: true });
    await add('湾区/2-pink.jpg', await jpeg('#e07050', { gps: true }));
    await add('湾区/10-blue.jpg', await jpeg('#4060a0'));
    await add('2025/纽约/深一层/01-street.jpg', await jpeg('#806040'));
    await add('湾区/.DS_Store', 'junk');
    await add('_模板/示例.jpg', await jpeg('#000000'));
    await writeConfig(originals, config({ bay: ['2-pink', '10-blue'], ny: ['01-street'] }, { home: { featured: ['10-blue'] } }));
  });
  after(async () => {
    await rm(tmp, { recursive: true, force: true });
  });

  it('第一次同步：发布数据和母版图一一对应，母版图平放、名字带指纹', async () => {
    const r = await sync();
    assert.deepEqual(errors(r), []);
    assert.deepEqual(r.changes.added.sort(), ['01-street', '10-blue', '2-pink']);
    assert.equal(r.changes.written, true);
    const c = await catalog();
    assert.deepEqual(c.series.map((s) => [s.id, s.photos]), [['bay', ['2-pink', '10-blue']], ['ny', ['01-street']]]);
    const files = c.photos.map((p) => p.file).sort();
    assert.deepEqual(await masters(), files);
    for (const f of files) assert.match(f, /^[a-z0-9-]+\.[0-9a-f]{8}\.jpg$/);
    assert.ok(!existsSync(path.join(root, '.cache', 'stage')), '暂存区用完删掉');
  });

  it('隐私：拍摄参数只留白名单，GPS 和序列号不进数据；母版图没有任何元数据', async () => {
    const pink = (await catalog()).photos.find((p) => p.id === '2-pink');
    assert.deepEqual(pink?.exif, { camera: 'FUJIFILM X-T5', aperture: 2.8, shutter: '1/125', iso: 200 });
    assert.ok(!/gps|latitude|longitude|serial|SN-0001|37\.8|122\.4/i.test(await catalogText()));
    for (const f of await masters()) assert.deepEqual(await findMetadata(await readFile(path.join(root, MASTER_DIR, f))), [], f);
  });

  it('什么都没改：一张都不重新处理，文件都不动', async () => {
    const before = await snapshot();
    const mtimes = await Promise.all(before.masters.map(async (f) => (await stat(path.join(root, MASTER_DIR, f))).mtimeMs));
    const r = await sync();
    assert.equal(r.changes.unchanged, 3);
    assert.deepEqual([r.changes.added, r.changes.updated, r.changes.removed], [[], [], []]);
    assert.equal(r.changes.written, false);
    assert.equal(r.changes.textChanged, false);
    assert.deepEqual(await snapshot(), before);
    assert.deepEqual(await Promise.all(before.masters.map(async (f) => (await stat(path.join(root, MASTER_DIR, f))).mtimeMs)), mtimes);
  });

  it('新增照片、写文字：只处理新的那张；标题、精选、封面生效', async () => {
    await add('湾区/05-gold.jpg', await jpeg('#d0a030'));
    await writeConfig(
      originals,
      config(
        { bay: ['2-pink', '05-gold', '10-blue'], ny: ['01-street'] },
        { home: { featured: ['05-gold', '10-blue'] }, photos: { '05-gold': { title: { zh: '金色时刻', en: 'Golden hour' } } } },
      ),
    );
    const r = await sync();
    assert.deepEqual(errors(r), []);
    assert.deepEqual(r.changes.added, ['05-gold']);
    assert.equal(r.changes.unchanged, 3);
    assert.equal(r.changes.textChanged, false, '新照片自己的文字、它在列表里的位置算在「新增」里');
    const c = await catalog();
    assert.deepEqual(c.photos.find((p) => p.id === '05-gold')?.title, { zh: '金色时刻', en: 'Golden hour' });
    assert.deepEqual(c.home.featured, ['05-gold', '10-blue']);
  });

  it('只改文字和顺序：算文字改动，一张都不重新处理', async () => {
    await writeConfig(
      originals,
      config(
        { bay: ['05-gold', '2-pink', '10-blue'], ny: ['01-street'] },
        { home: { featured: ['05-gold', '10-blue'] }, photos: { '05-gold': { title: { zh: '金色时刻（改）', en: 'Golden hour' } } } },
      ),
    );
    const r = await sync();
    assert.equal(r.changes.textChanged, true);
    assert.equal(r.changes.unchanged, 4);
    assert.deepEqual((await catalog()).series[0].photos, ['05-gold', '2-pink', '10-blue']);
  });

  it('换图（同名、内容变了）：重新处理，换一个指纹，旧母版图删掉', async () => {
    const old = (await catalog()).photos.find((p) => p.id === '01-street')?.file;
    await add('2025/纽约/深一层/01-street.jpg', await jpeg('#203040'));
    const r = await sync();
    assert.deepEqual(r.changes.updated, ['01-street']);
    assert.equal(r.changes.textChanged, false, '换了图不算文字改动');
    const now = (await catalog()).photos.find((p) => p.id === '01-street')?.file;
    assert.notEqual(now, old);
    assert.ok(!(await masters()).includes(/** @type {string} */ (old)));
  });

  it('照片挪到别的文件夹：不算改动（文件夹没有含义）', async () => {
    await rm(path.join(originals, '2025'), { recursive: true });
    await add('纽约/01-street.jpg', await jpeg('#203040'));
    const r = await sync();
    assert.deepEqual([r.changes.added, r.changes.updated, r.changes.removed], [[], [], []]);
  });

  it('改名：配置还写着旧名字时报错，提示改成新名字；一个文件都不动', async () => {
    const before = await snapshot();
    await del('湾区/10-blue.jpg');
    await add('湾区/10-blue-sky.jpg', await jpeg('#4060a0'));
    const r = await sync();
    assert.match(errors(r).join('\n'), /照片「10-blue」不见了，但多了一张内容完全一样的「10-blue-sky\.jpg」，像是改了名。请把配置里的「10-blue」改成「10-blue-sky」/);
    assert.deepEqual(await snapshot(), before);
    await del('湾区/10-blue-sky.jpg');
    await add('湾区/10-blue.jpg', await jpeg('#4060a0'));
  });

  it('配置写错（字段、引用）：报错带行号，一个文件都不动', async () => {
    const before = await snapshot();
    await writeConfig(originals, { ...config({ bay: ['2-pink', 'nope'] }), 精选: [] });
    const r = await sync();
    assert.ok(errors(r).length >= 1);
    assert.ok(r.problems.every((p) => p.level !== 'error' || p.where?.line), '每个错误都有行号');
    assert.deepEqual(await snapshot(), before);
  });

  it('坏掉的图片：报错，这次什么都不发布（其他照片下次一起发）', async () => {
    const before = await snapshot();
    await add('湾区/3-broken.jpg', 'not really a jpeg');
    await add('湾区/4-ok.jpg', await jpeg('#00aa00'));
    await writeConfig(originals, config({ bay: ['2-pink', '3-broken', '4-ok', '05-gold', '10-blue'], ny: ['01-street'] }, { home: { featured: ['05-gold'] } }));
    const r = await sync();
    assert.equal(errors(r).length, 1);
    assert.match(errors(r)[0], /^湾区\/3-broken\.jpg：/);
    assert.deepEqual(await snapshot(), before);
    await del('湾区/3-broken.jpg');
  });

  it('问题 19：.jfif、.jpe 当成 JPEG 正常处理', async () => {
    await add('纽约/03-download.jfif', await jpeg('#704030', { gps: true }));
    await add('纽约/04-old.JPE', await jpeg('#304070'));
    await writeConfig(originals, config({ bay: ['2-pink', '4-ok', '05-gold', '10-blue'], ny: ['01-street', '03-download', '04-old'] }, { home: { featured: ['05-gold'] } }));
    const r = await sync();
    assert.deepEqual(errors(r), []);
    assert.deepEqual(r.changes.added.sort(), ['03-download', '04-old', '4-ok']);
    assert.ok((await masters()).some((f) => f.startsWith('03-download.')));
    assert.ok(!/SN-0001|37\.8|122\.4/.test(await catalogText()));
  });

  it('问题 14：只删了照片，不报「文字有改动」', async () => {
    await writeConfig(originals, config({ bay: ['2-pink', '4-ok', '05-gold', '10-blue'], ny: ['01-street'] }, { home: { featured: ['05-gold'] } }));
    const r = await sync();
    assert.deepEqual(r.changes.removed.sort(), ['03-download', '04-old']);
    assert.equal(r.changes.textChanged, false);
    assert.ok(!(await masters()).some((f) => f.startsWith('03-download.') || f.startsWith('04-old.')));
  });

  it('一次删掉大半照片：要求确认（防止选错了配置、原图目录没挂上时清空网站）', async () => {
    for (const n of [11, 12, 13]) await add(`big/${n}.jpg`, await jpeg('#123456'));
    await writeConfig(originals, config({ bay: ['2-pink', '4-ok', '05-gold', '10-blue'], ny: ['01-street'], big: ['11', '12', '13'] }));
    assert.deepEqual(errors(await sync()), []);
    const before = await snapshot();
    await writeConfig(originals, config({ bay: ['2-pink'] }));
    const blocked = await sync();
    assert.match(errors(blocked)[0], /^这次会从网站上删掉 7 张照片（原来共 8 张）：.*这样再运行一次：npm run sync -- --allow-delete$/);
    assert.deepEqual(await snapshot(), before, '被拦下时什么都没删');
    const allowed = await sync({ allowMassDelete: true });
    assert.deepEqual(errors(allowed), []);
    assert.equal((await catalog()).photos.length, 1);
    assert.equal((await masters()).length, 1);
  });

  it('上次的 catalog.json 读不出来（冲突标记、只写了一半、格式版本不对）：整次停下，一张都不删；确认后才删，报告列出删了哪些', async () => {
    await writeConfig(originals, config({ bay: ['2-pink', '4-ok', '05-gold', '10-blue'], ny: ['01-street'], big: ['11', '12', '13'] }));
    assert.deepEqual(errors(await sync()), []);
    const good = await catalogText();
    await writeConfig(originals, config({ bay: ['2-pink'] }));
    const file = path.join(root, CATALOG_FILE);
    const broken = [
      ['<<<<<<< HEAD\n' + good, /里面有 git 合并留下的冲突标记/],
      [good.slice(0, 200), /不是完整的 JSON/],
      [good.replace('"format": 1', '"format": 2'), /格式版本是 2，这个程序只认 1/],
      [good.replace(/"photos": \[/, '"photos": 7, "x": ['), /内容和发布数据的格式对不上/],
    ];
    for (const [text, why] of broken) {
      await writeFile(file, /** @type {string} */ (text));
      const before = await snapshot();
      const r = await sync();
      assert.equal(errors(r).length, 1);
      assert.match(errors(r)[0], /** @type {RegExp} */ (why));
      assert.match(errors(r)[0], /为了不误删，这次什么都没改。.*git checkout -- src\/content\/catalog\.json.*这样再运行一次：npm run sync -- --allow-delete（配置里没有的旧母版图会被删掉）$/);
      assert.deepEqual(await snapshot(), before, '一张母版图都没删，catalog.json 也没动');
    }
    const allowed = await sync({ allowMassDelete: true });
    assert.deepEqual(errors(allowed), []);
    assert.match(allowed.previousUnreadable ?? '', /内容和发布数据的格式对不上/, '报告说上次的读不出来（结尾不报「新增多少张」，M1 质检问题 7）');
    assert.deepEqual(allowed.changes.removed.sort(), ['01-street', '05-gold', '10-blue', '11', '12', '13', '4-ok'], '报告列出实际删掉的照片');
    assert.equal((await masters()).length, 1);
    assert.deepEqual((await catalog()).photos.map((p) => p.id), ['2-pink']);
  });

  it('问题 9：指向一个空文件夹（外接硬盘没插好）：找不到配置，什么都不动', async () => {
    const before = await snapshot();
    const empty = path.join(tmp, 'empty-originals');
    await mkdir(empty, { recursive: true });
    const r = await syncSite({ root, originalsDir: empty, configFile: path.join(empty, 'afterglow.json'), settings: SETTINGS, heicConverter: null });
    assert.match(errors(r)[0], /找不到配置文件/);
    assert.deepEqual(await snapshot(), before);
  });

  it('处理参数变了：全部重新生成', async () => {
    const r = await sync({ settings: { ...SETTINGS, jpegQuality: 70 } });
    assert.deepEqual(r.changes.updated, ['2-pink']);
    assert.equal((await catalog()).photos[0].pipeline, 'v1;edge=400;q=70;ph=16');
  });

  it('发布中途失败：仓库还是上一个完整的版本；再同步一次就好', async () => {
    await add('湾区/06-new.jpg', await jpeg('#aa3366'));
    await writeConfig(originals, config({ bay: ['2-pink', '06-new'] }));
    const before = await snapshot();
    await assert.rejects(
      sync({
        onPublishStep: (step) => {
          if (step === 'masters') throw new Error('模拟断电');
        },
      }),
    );
    assert.equal(await catalogText(), before.catalog);
    for (const f of before.masters) assert.ok((await masters()).includes(f));
    const r = await sync();
    assert.deepEqual(errors(r), []);
    assert.deepEqual((await masters()).length, 2);
    assert.deepEqual((await catalog()).photos.map((p) => p.file).sort(), await masters());
  });
});
