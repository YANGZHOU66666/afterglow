// @ts-check
/**
 * 配置文件的字段和中文提示（ARCHITECTURE.md 4.4 第 2 关）。
 * 做法和架构实验一样：把示例配置改坏一处，看报在第几行、说的是什么。提示文字就是快照。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseConfig } from '../lib/config/read-config.js';
import { ConfigSchema } from '../lib/config/config-schema.js';
import { renderSchema, SCHEMA_FILE } from '../schema.mjs';

const EXAMPLE_FILE = fileURLToPath(new URL('../../schema/afterglow.example.json', import.meta.url));
const EXAMPLE = readFileSync(EXAMPLE_FILE, 'utf8');

/** 把示例配置里唯一的一处 from 换成 to，返回第一个问题 @param {string} from @param {string} to */
function breakExample(from, to) {
  assert.equal(EXAMPLE.split(from).length, 2, `示例里要改的地方不唯一：${from}`);
  const r = parseConfig(EXAMPLE.replace(from, to), 'afterglow.json');
  assert.ok(!r.value, '应该报错');
  return r.problems.map((p) => `第 ${p.where?.line} 行：${p.message}`);
}

describe('示例配置', () => {
  it('能通过，默认值补上了', () => {
    const r = parseConfig(EXAMPLE, 'afterglow.example.json');
    assert.deepEqual(r.problems, []);
    const c = /** @type {NonNullable<typeof r.value>} */ (r.value).config;
    assert.equal(c.version, 1);
    assert.deepEqual(c.site.languages, ['zh', 'en']);
    assert.equal(c.settings.featuredPerPage, 24);
    assert.equal(c.series.length, 4);
    assert.equal(Object.keys(c.photos).length, 17);
  });

  it('什么都不写的地方用默认值', () => {
    const r = parseConfig('{"version": 1, "series": [{"id": "a", "title": "甲", "photos": ["x"]}]}', 'a.json');
    const c = /** @type {NonNullable<typeof r.value>} */ (r.value).config;
    assert.deepEqual(c.settings, { heroCount: 6, featuredPerPage: 24, allPhotosPerPage: 24, drawerSeries: 8 });
    assert.deepEqual(c.site, { title: 'Afterglow', languages: ['zh', 'en'] });
    assert.deepEqual(c.home, { featured: [] });
    assert.deepEqual(c.photos, {});
    assert.deepEqual(c.links, []);
  });
});

describe('每种字段错误：报在哪一行、怎么说（4.4 节的表）', () => {
  /** @type {[string, string, string, string][]} 名称、原文、改成、提示 */
  const cases = [
    ['数字超出范围', '"featuredPerPage": 24', '"featuredPerPage": 0', '第 20 行：「featuredPerPage」（精选每页几张）要在 6 到 200 之间，现在写的是 0'],
    ['不是整数', '"heroCount": 6', '"heroCount": 2.5', '第 19 行：「heroCount」（首图轮播张数）要写整数，现在写的是 2.5'],
    ['数字写成了文字', '"drawerSeries": 8', '"drawerSeries": "8"', '第 22 行：「drawerSeries」（目录里列几个系列）应该是数字，现在写的是 "8"（数字不用加引号）'],
    ['数字大到超出范围', '"heroCount": 6', '"heroCount": 1e999', '第 19 行：「heroCount」（首图轮播张数）写的数太大了，超出了能表示的范围。请写一个普通的数字'],
    ['数字写成了中文', '"heroCount": 6', '"heroCount": "六"', '第 19 行：「heroCount」（首图轮播张数）应该是数字，现在写的是 "六"'],
    ['写错字段名', '"date": "2025-07",\n      "mainSeries"', '"dat": "2025-07",\n      "mainSeries"', '第 261 行：不认识「dat」，是不是想写「date」？'],
    ['不认识、也猜不出', '"heroCount": 6,', '"heroCount": 6,\n    "colour": 1,', '第 20 行：不认识「colour」。这里能写的有：heroCount、featuredPerPage、allPhotosPerPage、drawerSeries'],
    ['缺必填项', '"title": { "zh": "纽约 · 深秋", "en": "New York · Late Autumn" },\n', '', '第 68 行：缺少「title」（系列名称）'],
    ['系列 id 格式', '"id": "blue-hour"', '"id": "Blue Hour"', '第 99 行：「id」（系列 id）只能用英文小写字母、数字和连字符，比如 bay-area-dusk，现在写的是「Blue Hour」'],
    ['系列 id 被占用', '"id": "blue-hour"', '"id": "en"', '第 99 行：「id」（系列 id）不能叫「en」，这个网址已经给网站自己的页面用了'],
    ['日期不存在', '"date": "2023-12"\n    },\n    "05', '"date": "2023-02-30"\n    },\n    "05', '第 157 行：「date」（拍摄时间）写的是 2023-02-30，2023 年 2 月没有 30 日（这个月只有 28 天）'],
    ['英文的键写错', '"en": "Lavender City"', '"eng": "Lavender City"', '第 128 行：不认识「eng」，是不是想写「en」？'],
    ['中英两份但没写中文', '{ "zh": "外滩", "en": "The Bund" }', '{ "en": "The Bund" }', '第 265 行：缺少「zh」（中文）'],
    ['一行文字写成了分段', '{ "zh": "外滩", "en": "The Bund" }', '["外滩"]', '第 265 行：「title」（标题）只能写一行文字，不能分段'],
    ['文字写成了数字', '{ "zh": "外滩", "en": "The Bund" }', '16', '第 265 行：「title」（标题）要写成文字，比如 "外滩"；有英文时写成 { "zh": "外滩", "en": "The Bund" }'],
    ['语言顺序', '"languages": ["zh", "en"]', '"languages": ["en", "zh"]', '第 7 行：「languages」（网站语言）写的是 ["en", "zh"]，第一种要是 "zh"，每种只写一次'],
    ['不认识的语言', '"languages": ["zh", "en"]', '"languages": ["zh", "fr"]', '第 7 行：「languages」（网站语言）只能写 "zh" 或 "en"，现在写的是 "fr"'],
    ['系列里没有照片', '"photos": [\n        "02-sf-skyline-lavender-dusk",\n        "08-nyc-brooklyn-bridge-blue-hour",\n        "15-shanghai-nanjing-road-blue-hour"\n      ]', '"photos": []', '第 106 行：「photos」（照片）至少要有 1 项'],
    ['链接', '"url": "mailto:you@example.com"', '"url": "you@example.com"', '第 297 行：「url」（链接）要以 https://、mailto: 或 / 开头，中间不能有空格，现在写的是「you@example.com」'],
    ['联系方式的账号是空的', '"handle": "@your-name"', '"handle": "  "', '第 298 行：「handle」（账号）不能是空的'],
    ['联系方式的账号写成了中英两份', '"handle": "@your-name"', '"handle": { "zh": "@a", "en": "@b" }', '第 298 行：「handle」（账号）应该是文字（用英文双引号包起来），现在写的是 {"zh":"@a", "en":"@b"}。这一项不分中英文，只写一份'],
    ['联系方式的账号拼错了字段名', '"handle": "@your-name"', '"hande": "@your-name"', '第 298 行：不认识「hande」，是不是想写「handle」？'],
    ['拍摄参数', '"date": "2023-12"\n    },\n    "05', '"date": "2023-12",\n      "exif": { "shutter": "1:250" }\n    },\n    "05', '第 158 行：「shutter」（快门）写成 1/250 或 2 这样（秒），现在写的是「1:250」'],
    ['照片写了两次', '"09-nyc-seagull": {', '"08-nyc-brooklyn-bridge-blue-hour": {', '第 198 行：「08-nyc-brooklyn-bridge-blue-hour」写了两次（第 191 行也有），只能留一份'],
  ];
  for (const [name, from, to, expected] of cases) {
    it(name, () => assert.deepEqual(breakExample(from, to), [expected]));
  }

  it('版本号不是 1：只报这一条', () => {
    assert.deepEqual(breakExample('"version": 1', '"version": 2'), ['第 3 行：「version」（格式版本）现在只能写 1']);
  });

  it('几处错误一次全列出来', () => {
    const text = EXAMPLE.replace('"heroCount": 6', '"heroCount": 0').replace('"id": "blue-hour"', '"id": "Blue Hour"');
    const r = parseConfig(text, 'afterglow.json');
    assert.equal(r.problems.length, 2);
    assert.ok(r.problems.every((p) => p.level === 'error' && p.where?.file === 'afterglow.json'));
  });

  it('语法错误带列号', () => {
    const r = parseConfig(EXAMPLE.replace('"cover": "16-shanghai-bund-night-panorama",', '"cover": "16-shanghai-bund-night-panorama"'), 'afterglow.json');
    assert.deepEqual(r.problems, [{
      level: 'error', code: 'config.syntax', message: '上一项后面少了逗号 ,（或者少了右括号 }）', where: { file: 'afterglow.json', line: 87, column: 49 },
    }]);
  });
});

describe('JSON Schema（编辑器提示）', () => {
  it('仓库里的 schema/afterglow.schema.json 是最新的（不一致就运行 npm run schema）', () => {
    assert.equal(readFileSync(SCHEMA_FILE, 'utf8'), renderSchema());
  });

  it('带中文名、说明、默认值、范围', () => {
    const s = JSON.parse(renderSchema());
    const fp = s.properties.settings.properties.featuredPerPage;
    assert.equal(fp.title, '精选每页几张');
    assert.equal(fp.default, 24);
    assert.deepEqual([fp.minimum, fp.maximum], [6, 200]);
    assert.equal(s.properties.series.items.properties.id.pattern, '^[a-z0-9]+(?:-[a-z0-9]+)*$');
    assert.equal(s.properties.version.const, 1);
    assert.equal(s.additionalProperties, false);
  });

  it('schema 里只有配置文件的字段', () => {
    assert.deepEqual(Object.keys(ConfigSchema.shape), ['$schema', 'version', 'site', 'settings', 'home', 'series', 'photos', 'about', 'links']);
  });
});
