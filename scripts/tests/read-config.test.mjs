// @ts-check
/** 读配置、找配置文件、「$schema」找不找得到、问题的格式 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readConfig, parseConfig, findConfigFile, checkSchemaPointer } from '../lib/config/read-config.js';
import { formatProblems } from '../lib/problems.js';
import { config, jpeg, put, writeConfig } from './helpers.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const EXAMPLE = readFileSync(path.join(ROOT, 'schema', 'afterglow.example.json'), 'utf8');
const TMP = mkdtempSync(path.join(tmpdir(), 'afterglow-config-'));
after(() => rmSync(TMP, { recursive: true, force: true }));

describe('readConfig', () => {
  it('找不到文件：说清楚怎么开始', async () => {
    const r = await readConfig(path.join(TMP, 'nope.json'));
    assert.equal(r.value, undefined);
    assert.equal(r.problems[0].code, 'config.unreadable');
    assert.match(r.problems[0].message, /找不到配置文件 .*nope\.json。第一次用的话，把网站仓库里的 schema\/afterglow\.example\.json 复制成 afterglow\.json/);
  });

  it('开头有 BOM 的文件照常读', async () => {
    const file = path.join(TMP, 'bom.json');
    writeFileSync(file, `﻿${EXAMPLE}`);
    const r = await readConfig(file);
    assert.deepEqual(r.problems, []);
    assert.equal(r.value?.positionOf(['settings', 'featuredPerPage'])?.line, 20);
  });

  it('报错用的文件名', async () => {
    const file = path.join(TMP, 'bad.json');
    writeFileSync(file, '{"version": 1,}');
    const r = await readConfig(file, { displayName: 'originals/afterglow.json' });
    assert.deepEqual(r.problems[0].where, { file: 'originals/afterglow.json', line: 1, column: 14 });
    assert.equal((await readConfig(file)).problems[0].where?.file, 'bad.json');
  });

  it('不是对象', () => {
    assert.deepEqual(parseConfig('[1]', 'a.json').problems.map((p) => p.message), ['配置文件应该是{ … }，现在写的是 [1]']);
  });

  it('独立审查发现的三处提示：「photos」写成 []、1e999、"6"', () => {
    const S = '"series": [{ "id": "s", "title": "t", "photos": ["a"] }]';
    const messages = (/** @type {string} */ text) => parseConfig(`{ "version": 1, ${S}, ${text} }`, 'a.json').problems.map((p) => p.message);
    assert.deepEqual(messages('"photos": []'), ['「photos」（照片的文字）应该是{ … }，现在写的是 []'], '不是「应该是record」');
    assert.deepEqual(messages('"settings": { "heroCount": 1e999 }'), ['「heroCount」（首图轮播张数）写的数太大了，超出了能表示的范围。请写一个普通的数字'], '不是「现在写的是 null」');
    assert.deepEqual(messages('"settings": { "heroCount": -1e999 }'), ['「heroCount」（首图轮播张数）写的数太小了，超出了能表示的范围。请写一个普通的数字']);
    assert.deepEqual(messages('"settings": { "heroCount": "6" }'), ['「heroCount」（首图轮播张数）应该是数字，现在写的是 "6"（数字不用加引号）'], '引号不能丢');
    assert.deepEqual(messages('"settings": { "heroCount": "六" }'), ['「heroCount」（首图轮播张数）应该是数字，现在写的是 "六"']);
    assert.deepEqual(messages('"home": "x"'), ['「home」（首页）应该是{ … }，现在写的是 "x"']);
  });

  it('positionOf：缺了的字段指向它所在的对象', () => {
    const r = parseConfig(EXAMPLE, 'a.json');
    assert.equal(r.value?.positionOf(['series', 1, 'nothing'])?.line, 68);
  });
});

describe('findConfigFile', () => {
  it('--config > AFTERGLOW_CONFIG > 原图目录 > 往上找 originals/', () => {
    const env = { AFTERGLOW_CONFIG: '/x/env.json', AFTERGLOW_ORIGINALS: '/y' };
    assert.deepEqual(findConfigFile({ root: TMP, config: '/a/b.json', env }), { file: '/a/b.json' });
    assert.deepEqual(findConfigFile({ root: TMP, env }), { file: '/x/env.json' });
    assert.deepEqual(findConfigFile({ root: TMP, env: { AFTERGLOW_ORIGINALS: '/y' } }), { file: '/y/afterglow.json' });
    assert.deepEqual(findConfigFile({ root: TMP, originals: '/z', env: {} }), { file: '/z/afterglow.json' });

    const ws = path.join(TMP, 'workspace');
    mkdirSync(path.join(ws, 'originals'), { recursive: true });
    mkdirSync(path.join(ws, 'photos'), { recursive: true });
    writeFileSync(path.join(ws, 'originals', 'afterglow.json'), '{}');
    assert.deepEqual(findConfigFile({ root: path.join(ws, 'photos'), env: {} }), { file: path.join(ws, 'originals', 'afterglow.json') });
  });

  it('哪里都找不到', () => {
    const r = findConfigFile({ root: '/', env: {} });
    assert.ok('error' in r && /用 --config <文件> 或环境变量 AFTERGLOW_CONFIG 指定/.test(r.error));
  });
});

describe('checkSchemaPointer', () => {
  const ws = path.join(TMP, 'ptr');
  const schemaFile = path.join(ws, 'photos', 'schema', 'afterglow.schema.json');
  mkdirSync(path.dirname(schemaFile), { recursive: true });
  mkdirSync(path.join(ws, 'originals'), { recursive: true });
  writeFileSync(schemaFile, '{}');
  const configFile = path.join(ws, 'originals', 'afterglow.json');
  const load = (/** @type {string} */ pointer) => {
    const r = parseConfig(EXAMPLE.replace('"./afterglow.schema.json"', pointer), 'afterglow.json');
    return /** @type {NonNullable<typeof r.value>} */ (r.value);
  };

  it('找得到、没写、写的网址：不提醒', () => {
    assert.deepEqual(checkSchemaPointer(configFile, load('"../photos/schema/afterglow.schema.json"'), schemaFile), []);
    assert.deepEqual(checkSchemaPointer(configFile, load('"https://example.com/s.json"'), schemaFile), []);
  });

  it('找不到：提醒照现在的文件夹该怎么写', () => {
    const p = checkSchemaPointer(configFile, load('"./afterglow.schema.json"'), schemaFile);
    assert.deepEqual(p, [{
      level: 'warning',
      code: 'config.schema-pointer',
      message: '「$schema」写的 ./afterglow.schema.json 找不到，编辑器里不会有提示。照现在的文件夹，应该写 "../photos/schema/afterglow.schema.json"',
      where: { file: 'afterglow.json', line: 2 },
    }]);
  });

  it('代码不在 photos/ 里（临时的工作目录）：只说找不到，不给改法', () => {
    const tmpSchema = path.join(ws, 'work', 'm1', 'schema', 'afterglow.schema.json');
    mkdirSync(path.dirname(tmpSchema), { recursive: true });
    writeFileSync(tmpSchema, '{}');
    const p = checkSchemaPointer(configFile, load('"../nope/afterglow.schema.json"'), tmpSchema);
    assert.deepEqual(p.map((x) => x.message), ['「$schema」写的 ../nope/afterglow.schema.json 找不到，编辑器里不会有提示']);
  });
});

describe('formatProblems', () => {
  it('先列要改的，再列提醒；按行排好；提醒太多只列前几条', () => {
    const lines = formatProblems(
      [
        { level: 'warning', code: 'w', message: '提醒甲', where: { file: 'a.json', line: 9 } },
        { level: 'error', code: 'e', message: '错误乙', where: { file: 'a.json', line: 30 } },
        { level: 'error', code: 'e', message: '错误甲', where: { file: 'a.json', line: 3, column: 5 } },
        { level: 'warning', code: 'w', message: '提醒乙' },
        { level: 'warning', code: 'w', message: '提醒丙', where: { file: 'a.json', line: 1 } },
      ],
      { maxWarnings: 2, moreHint: '运行 npm run config:check 看全部' },
    );
    assert.deepEqual(lines, [
      '✗ 有 2 处要改，改好之前网站保持原样：',
      '  ✗ a.json 第 3 行第 5 列：错误甲',
      '  ✗ a.json 第 30 行：错误乙',
      '',
      '! 提醒 3 处（不影响发布）：',
      '  ! a.json 第 1 行：提醒丙',
      '  ! a.json 第 9 行：提醒甲',
      '  ……还有 1 处（运行 npm run config:check 看全部）',
    ]);
    assert.deepEqual(formatProblems([]), []);
  });
});

describe('npm run config:check（端到端）', () => {
  const run = (/** @type {string[]} */ args) =>
    spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'config-check.mjs'), ...args], { encoding: 'utf8', env: { ...process.env, AFTERGLOW_CONFIG: '', AFTERGLOW_ORIGINALS: '' } });

  it('示例配置能通过（原来检查 _模板 的测试换成这个，10.3 节）；找不到原图目录时只查前两关', () => {
    const r = run(['--config', path.join(ROOT, 'schema', 'afterglow.example.json'), '--originals', path.join(TMP, '没有这个目录')]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /配置文件：schema\/afterglow\.example\.json/);
    assert.match(r.stdout, /找不到原图目录.*这次只检查了写法和字段，没有和照片文件对照/);
    assert.match(r.stdout, /✓ 写法和字段都没有问题：4 个系列/);
  });

  it('第 3 关：和照片文件对照，引用写错报在那一行；--missing-en 列出全部缺英文', async () => {
    const originals = path.join(TMP, 'originals');
    await put(path.join(originals, 's', '01-a.jpg'), await jpeg('#a05030'));
    await put(path.join(originals, 's', '02-b.jpg'), await jpeg('#3050a0'));
    const cfg = { ...config({ s: ['01-a', '02-c'] }), site: { title: '测试', languages: ['zh', 'en'] } };
    await writeConfig(originals, cfg);
    const bad = run(['--originals', originals]);
    assert.equal(bad.status, 1, bad.stdout);
    assert.match(bad.stdout, /afterglow\.json 第 \d+ 行：系列「s」里的「02-c」找不到这张照片。是不是想写「02-b」？/);

    await writeConfig(originals, { ...cfg, series: [{ id: 's', title: '系列', photos: ['01-a', '02-b'] }] });
    const ok = run(['--originals', originals, '--missing-en']);
    assert.equal(ok.status, 0, ok.stdout);
    assert.match(ok.stdout, /✓ 没有要改的：1 个系列，要发布 2 张照片（原图共 2 张），精选 0 张/);
    assert.match(ok.stdout, /还没写英文的 2 处（英文页上会先显示中文）：\n {2}第 \d+ 行 {2}s 的名称\n {2}第 \d+ 行 {2}站名/);
  });

  it('意外的错误（例如括号套了几万层）：先用中文说，再附技术信息，不直接打出英文堆栈；退出码 1', () => {
    const file = path.join(TMP, 'deep.json');
    writeFileSync(file, `{ "version": 1, "x": ${'['.repeat(50000)}${']'.repeat(50000)} }`);
    const r = run(['--config', file]);
    assert.equal(r.status, 1);
    const at = r.stderr.indexOf('✗ 出了意外的错误，这次没有做完。');
    assert.ok(at >= 0, r.stderr.slice(0, 300));
    assert.ok(r.stderr.indexOf('── 技术信息 ──') > at, '技术信息在中文说明后面');
    assert.match(r.stderr, /请把下面「技术信息」这一段整个复制下来，发给帮你维护网站的人（比如贴给 Claude）。/);
  });

  it('有错时退出码 1，列出每一处', () => {
    const file = path.join(TMP, 'e2e.json');
    writeFileSync(file, EXAMPLE.replace('"heroCount": 6', '"heroCount": 0').replace('"en": "Lavender City"', '"eng": "Lavender City"'));
    const r = run(['--config', file]);
    assert.equal(r.status, 1);
    assert.match(r.stdout, /✗ 有 2 处要改/);
    assert.match(r.stdout, /e2e\.json 第 19 行：「heroCount」（首图轮播张数）要在 1 到 12 之间，现在写的是 0/);
    assert.match(r.stdout, /e2e\.json 第 128 行：不认识「eng」，是不是想写「en」？/);
  });

  it('参数写错', () => {
    const r = run(['--nope']);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /不认识的参数「--nope」/);
  });
});
