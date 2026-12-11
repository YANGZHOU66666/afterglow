// @ts-check
/**
 * 带位置的 JSON 解析（ARCHITECTURE.md 4.4 第 1 关）。
 * 和 JSON.parse 结果一样，另外：
 * - 记下每个值在文件里的行、列（对象的成员记字段名的位置），报错时用；
 * - 语法错误给中文提示和行列号：漏逗号、多逗号、中文标点、注释、单引号、没闭合、空文件、看不见的字符；
 * - 查出重复的键（JSON.parse 会悄悄只留后一个）；
 * - 文件开头的 BOM（Windows 记事本等会加）跳过，不算错，行列号和编辑器一致。
 * 只认标准 JSON，不放宽语法：写错的地方都要报出来。
 */

/** 中文标点 → 应该写的英文标点 */
const FULLWIDTH = /** @type {Record<string, string>} */ ({
  '“': '"', '”': '"', '‘': "'", '’': "'", '，': ',', '：': ':', '｛': '{', '｝': '}', '［': '[', '］': ']', '　': ' ', '、': ',',
});
/** 看不见的字符 → 名字 */
const INVISIBLE = /** @type {Record<string, string>} */ ({
  '﻿': 'BOM', '​': '零宽空格', '‌': '零宽字符', '‍': '零宽字符', '⁠': '零宽字符', ' ': '不换行空格',
});
const ESCAPES = /** @type {Record<string, string>} */ ({ '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' });
const isSpace = (/** @type {string | undefined} */ c) => c === ' ' || c === '\t' || c === '\n' || c === '\r';

export class JsonSyntaxError extends Error {
  /**
   * @param {string} reason 不带位置的中文说明
   * @param {number} line
   * @param {number} column
   */
  constructor(reason, line, column) {
    super(`第 ${line} 行第 ${column} 列：${reason}`);
    this.name = 'JsonSyntaxError';
    this.reason = reason;
    this.line = line;
    this.column = column;
  }
}

/** @typedef {{ line: number, column: number }} Position */
/** @typedef {(string | number)[]} JsonPath */
/** @typedef {{ path: JsonPath, first: Position, second: Position }} DuplicateKey */

/**
 * @param {string} input 文件内容
 * @returns {{ value: unknown, positionOf: (path: JsonPath) => Position | undefined, duplicates: DuplicateKey[] }}
 * @throws {JsonSyntaxError}
 */
export function parseJson(input) {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  /** 每行开头的位置，二分查找行号：长文件也快 */
  const lineStarts = [0];
  for (let k = 0; k < text.length; k++) if (text.charCodeAt(k) === 10) lineStarts.push(k + 1);
  /** @returns {Position} */
  const lc = (/** @type {number} */ at) => {
    let lo = 0, hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= at) lo = mid; else hi = mid - 1;
    }
    return { line: lo + 1, column: at - lineStarts[lo] + 1 };
  };

  let i = 0;
  /** @type {Map<string, Position>} */
  const positions = new Map();
  /** @type {DuplicateKey[]} */
  const duplicates = [];
  const keyOf = (/** @type {JsonPath} */ path) => path.join('\u0000');

  /** @returns {never} */
  const fail = (/** @type {string} */ reason, at = i) => {
    const p = lc(Math.min(at, text.length));
    throw new JsonSyntaxError(reason, p.line, p.column);
  };
  const ws = () => { while (i < text.length && isSpace(text[i])) i++; };
  /** 上一项结束的地方（漏逗号时报在这里，而不是下一行的开头） */
  const lastEnd = () => { let k = i - 1; while (k > 0 && isSpace(text[k])) k--; return k + 1; };
  /** 这里出现了不该出现的字符：说清楚是什么、怎么改 */
  const unexpected = (/** @type {string | undefined} */ c) => {
    if (c === undefined) return '文件在这里就结束了，前面可能少了 } 或 ]';
    if (INVISIBLE[c]) return `这里有一个看不见的字符（${INVISIBLE[c]}），删掉它`;
    if (FULLWIDTH[c]) return `这里用了中文标点「${c}」，要换成英文的「${FULLWIDTH[c]}」`;
    if (c === '/') return 'JSON 里不能写注释（// 或 /* */），删掉它就行';
    if (c === "'") return '要用英文双引号 " 包起来，不能用单引号';
    return `这里不应该出现「${c}」`;
  };

  /** @param {JsonPath} path */
  const value = (path, record = true) => {
    ws();
    const start = i;
    const c = text[i];
    /** @type {unknown} */
    let v;
    if (c === '{') v = object(path);
    else if (c === '[') v = array(path);
    else if (c === '"') v = string();
    else if (c === '-' || (c >= '0' && c <= '9')) v = number();
    else if (text.startsWith('true', i)) { i += 4; v = true; }
    else if (text.startsWith('false', i)) { i += 5; v = false; }
    else if (text.startsWith('null', i)) { i += 4; v = null; }
    else if (c !== undefined && /[A-Za-z_]/.test(c)) fail(`这里应该是一个值。文字要用英文双引号 " 包起来，比如 "${text.slice(i, i + 12).match(/^[^\s,}\]]+/)?.[0] ?? c}"`);
    else fail(unexpected(c));
    if (record) positions.set(keyOf(path), lc(start));
    return v;
  };

  const string = () => {
    i++;
    let out = '';
    for (;;) {
      const c = text[i];
      if (c === undefined || c === '\n' || c === '\r') fail('这段文字没有结束：少了右边的英文双引号 "', i);
      if (c === '"') { i++; return out; }
      if (c === '\\') {
        const e = text[i + 1];
        if (ESCAPES[e] !== undefined) { out += ESCAPES[e]; i += 2; continue; }
        if (e === 'u' && /^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) { out += String.fromCharCode(parseInt(text.slice(i + 2, i + 6), 16)); i += 6; continue; }
        fail('反斜杠 \\ 后面写错了。要写反斜杠本身，请写两个 \\\\');
      }
      if (c < ' ') fail('文字里不能有制表符等控制字符');
      out += c;
      i++;
    }
  };

  const number = () => {
    const m = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(i, i + 400));
    if (!m) fail('数字写错了');
    const after = text[i + m[0].length];
    if (after !== undefined && /[0-9.eE]/.test(after)) fail('数字写错了（数字不能以 0 开头，小数点前后都要有数字）');
    i += m[0].length;
    return Number(m[0]);
  };

  /** @param {JsonPath} path */
  const array = (path) => {
    i++;
    /** @type {unknown[]} */
    const out = [];
    ws();
    if (text[i] === ']') { i++; return out; }
    for (;;) {
      out.push(value([...path, out.length]));
      ws();
      const c = text[i];
      if (c === ',') { i++; ws(); if (text[i] === ']') fail('最后一项后面多了一个逗号，删掉它', lastEnd() - 1); continue; }
      if (c === ']') { i++; return out; }
      if (c === undefined) fail(unexpected(c));
      if (FULLWIDTH[c] || INVISIBLE[c] || c === '/') fail(unexpected(c));
      fail('上一项后面少了逗号 ,（或者少了右括号 ]）', lastEnd());
    }
  };

  /** @param {JsonPath} path */
  const object = (path) => {
    i++;
    /** @type {Record<string, unknown>} */
    const out = {};
    /** @type {Map<string, Position>} */
    const seen = new Map();
    ws();
    if (text[i] === '}') { i++; return out; }
    for (;;) {
      ws();
      const keyAt = i;
      const c = text[i];
      if (c !== '"') {
        if (c !== undefined && /[A-Za-z_$]/.test(c)) fail(`字段名要用英文双引号 " 包起来，比如 "${text.slice(i).match(/^[\w$]+/)?.[0]}"`);
        if (c === '}') fail('最后一项后面多了一个逗号，删掉它', lastEnd() - 1);
        fail(unexpected(c));
      }
      const key = string();
      const at = lc(keyAt);
      const prev = seen.get(key);
      if (prev) duplicates.push({ path: [...path, key], first: prev, second: at });
      seen.set(key, at);
      ws();
      if (text[i] !== ':') fail(FULLWIDTH[text[i]] ? unexpected(text[i]) : `「${key}」后面要有英文冒号 :`);
      i++;
      const v = value([...path, key], false);
      positions.set(keyOf([...path, key]), at);
      if (key === '__proto__') Object.defineProperty(out, key, { value: v, enumerable: true, writable: true, configurable: true });
      else out[key] = v;
      ws();
      const d = text[i];
      if (d === ',') { i++; ws(); if (text[i] === '}') fail('最后一项后面多了一个逗号，删掉它', lastEnd() - 1); continue; }
      if (d === '}') { i++; return out; }
      if (d === undefined) fail(unexpected(d));
      if (FULLWIDTH[d] || INVISIBLE[d] || d === '/') fail(unexpected(d));
      fail('上一项后面少了逗号 ,（或者少了右括号 }）', lastEnd());
    }
  };

  ws();
  if (i >= text.length) fail('文件是空的');
  const result = value([]);
  ws();
  if (i < text.length) fail(text[i] === '/' || INVISIBLE[text[i]] ? unexpected(text[i]) : '前面的内容已经结束了，后面又多出了东西（是不是多了一个 } 或 ]？）');
  return { value: result, positionOf: (path) => positions.get(keyOf(path)), duplicates };
}
