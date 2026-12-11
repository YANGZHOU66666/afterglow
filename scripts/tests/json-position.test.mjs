// @ts-check
/** 带位置的 JSON 解析（ARCHITECTURE.md 4.4 第 1 关） */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseJson, JsonSyntaxError } from '../lib/config/json-position.js';

/** @param {number} seed */
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

/** 随机 JSON 值 @param {() => number} r @param {number} depth @returns {unknown} */
function randomValue(r, depth) {
  const k = Math.floor(r() * (depth > 3 ? 4 : 6));
  const str = () => ['', 'a', '外滩', 'x"y', 'line\nbreak', '\\', 'tab\t', '😀', '\u0001', '__proto__', 'é'][Math.floor(r() * 11)] + (r() < 0.3 ? String(Math.floor(r() * 9)) : '');
  if (k === 0) return str();
  if (k === 1) return [0, -1, 1.5, 1e21, -0.25, 123456789, 3e-7][Math.floor(r() * 7)];
  if (k === 2) return [true, false, null][Math.floor(r() * 3)];
  if (k === 3) return r() < 0.5 ? str() : Math.floor(r() * 100);
  if (k === 4) return Array.from({ length: Math.floor(r() * 4) }, () => randomValue(r, depth + 1));
  /** @type {Record<string, unknown>} */
  const o = {};
  for (let n = Math.floor(r() * 4); n > 0; n--) o[str() || 'k'] = randomValue(r, depth + 1);
  return o;
}

/** 失败时的位置和说明 @param {string} text */
function failure(text) {
  try {
    parseJson(text);
  } catch (e) {
    assert.ok(e instanceof JsonSyntaxError);
    return { line: e.line, column: e.column, reason: e.reason };
  }
  assert.fail(`应该报错：${JSON.stringify(text)}`);
}

describe('parseJson：和 JSON.parse 结果一样', () => {
  // 对照的是生成时的原值，不是 JSON.parse 的结果：Node 24.18 的 JSON.parse 解析多次以后，
  // 对象里有非英文的键时，会把键 "\u0001" 认成 "\\"（V8 的问题，单独运行 JSON.parse 就能重现）。
  /** 只留自己的字段，和 JSON 能表示的一样 @param {unknown} v @returns {unknown} */
  const plain = (v) =>
    Array.isArray(v) ? v.map(plain) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).map((k) => [k, plain(/** @type {any} */ (v)[k])])) : v;

  it('3000 份随机 JSON，各种缩进', () => {
    const r = rng(42);
    for (let n = 0; n < 3000; n++) {
      const v = randomValue(r, 0);
      const text = JSON.stringify(v, null, [undefined, 2, '\t', '    '][n % 4]);
      assert.deepEqual(parseJson(text).value, plain(v), text);
    }
  });

  it('单独运行时和 JSON.parse 一样', () => {
    const r = rng(7);
    for (let n = 0; n < 200; n++) {
      const text = JSON.stringify(randomValue(r, 0), null, 2);
      assert.deepEqual(parseJson(text).value, JSON.parse(text), text);
    }
  });

  it('记下每个值的位置：对象的成员记字段名，列表的项记值本身', () => {
    const text = '{\n  "a": 1,\n  "b": { "c": [10,\n    20] },\n  "d": "x"\n}';
    const p = parseJson(text);
    assert.deepEqual(p.positionOf([]), { line: 1, column: 1 });
    assert.deepEqual(p.positionOf(['a']), { line: 2, column: 3 });
    assert.deepEqual(p.positionOf(['b', 'c']), { line: 3, column: 10 });
    assert.deepEqual(p.positionOf(['b', 'c', 1]), { line: 4, column: 5 });
    assert.deepEqual(p.positionOf(['d']), { line: 5, column: 3 });
    assert.equal(p.positionOf(['nope']), undefined);
  });

  it('查出重复的键（JSON.parse 会悄悄只留后一个）', () => {
    const p = parseJson('{\n "photos": {\n  "a": {},\n  "b": {},\n  "a": { "x": 1 }\n }\n}');
    assert.deepEqual(p.duplicates, [{ path: ['photos', 'a'], first: { line: 3, column: 3 }, second: { line: 5, column: 3 } }]);
    assert.deepEqual(p.value, { photos: { a: { x: 1 }, b: {} } });
  });

  it('键叫 __proto__ 时照常是一个字段', () => {
    const v = /** @type {any} */ (parseJson('{"__proto__": {"x": 1}}').value);
    assert.deepEqual(Object.keys(v), ['__proto__']);
    assert.equal(Object.getPrototypeOf(v), Object.prototype);
  });
});

describe('parseJson：每种语法错误', () => {
  /** @type {[string, string, number, number, RegExp][]} 名称、文件内容、行、列、说明 */
  const cases = [
    ['漏逗号', '{\n  "a": 1\n  "b": 2\n}', 2, 9, /上一项后面少了逗号 ,（或者少了右括号 }）/],
    ['列表里漏逗号', '["a"\n "b"]', 1, 5, /少了逗号 ,（或者少了右括号 ]）/],
    ['对象最后多了逗号', '{\n  "a": 1,\n}', 2, 9, /最后一项后面多了一个逗号，删掉它/],
    ['列表最后多了逗号', '[1, 2, ]', 1, 6, /最后一项后面多了一个逗号/],
    ['中文引号', '{\n  "a": “x”\n}', 2, 8, /中文标点「“」，要换成英文的「"」/],
    ['中文逗号', '{"a": 1，"b": 2}', 1, 8, /中文标点「，」，要换成英文的「,」/],
    ['中文冒号', '{"a"：1}', 1, 5, /中文标点「：」，要换成英文的「:」/],
    ['行注释', '{\n  // 说明\n  "a": 1\n}', 2, 3, /不能写注释/],
    ['块注释', '{"a": 1 /* x */}', 1, 9, /不能写注释/],
    ['单引号', "{'a': 1}", 1, 2, /不能用单引号/],
    ['字段名没加引号', '{\n  version: 1\n}', 2, 3, /字段名要用英文双引号 " 包起来，比如 "version"/],
    ['文字没加引号', '{"a": hello}', 1, 7, /文字要用英文双引号 " 包起来，比如 "hello"/],
    ['文字没结束', '{"a": "abc\n}', 1, 11, /少了右边的英文双引号/],
    ['文件没写完', '{\n  "a": [1, 2\n', 3, 1, /文件在这里就结束了，前面可能少了 } 或 ]/],
    ['空文件', '', 1, 1, /文件是空的/],
    ['只有空白', '  \n ', 2, 2, /文件是空的/],
    ['文件中间的 BOM', '{\n  "a":\ufeff 1\n}', 2, 7, /看不见的字符（BOM），删掉它/],
    ['不换行空格', '{"a":\u00a01}', 1, 6, /看不见的字符（不换行空格）/],
    ['多出了东西', '{"a": 1}}', 1, 9, /后面又多出了东西/],
    ['数字以 0 开头', '{"a": 007}', 1, 7, /数字写错了/],
    ['反斜杠', '{"a": "C:\\photos"}', 1, 10, /反斜杠/],
  ];
  for (const [name, text, line, column, reason] of cases) {
    it(name, () => {
      const f = failure(text);
      assert.deepEqual([f.line, f.column], [line, column], f.reason);
      assert.match(f.reason, reason);
    });
  }

  it('报错信息带位置', () => {
    try {
      parseJson('[1,]');
      assert.fail();
    } catch (e) {
      assert.equal(/** @type {Error} */ (e).message, '第 1 行第 3 列：最后一项后面多了一个逗号，删掉它');
    }
  });
});

describe('parseJson：文件开头的 BOM', () => {
  it('跳过，不算错', () => {
    assert.deepEqual(parseJson('\ufeff{"a": 1}').value, { a: 1 });
  });

  it('有 BOM 和没 BOM 报的行列号一样（第 1 行和后面的行）', () => {
    for (const text of ['{"a": 1,}', '{"a" 1}', '{\n  "a": “x”\n}', '{\n "a": 1\n "b": 2}']) {
      assert.deepEqual(failure(`\ufeff${text}`), failure(text), text);
    }
    assert.deepEqual(parseJson('\ufeff{\n "a": 1}').positionOf(['a']), { line: 2, column: 2 });
    assert.deepEqual(parseJson('\ufeff{"a": 1}').positionOf(['a']), { line: 1, column: 2 });
  });
});
