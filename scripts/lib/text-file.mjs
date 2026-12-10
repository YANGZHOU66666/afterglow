// @ts-check
/**
 * 读用户手写的文字文件：开头两行 --- 之间是头部字段，下面是 Markdown 正文。
 *
 *   ---
 *   标题: 金门大桥
 *   精选: 是
 *   ---
 *   这里是正文，可以写多段。
 *
 * 头部的规则（逐行读，不用 YAML，免得冒号、#、* 这些符号出意外）：
 * - 每行一个「字段名: 值」。冒号用中文「：」也行，冒号后面空不空格都行，行首多了空格或 Tab 也没关系。
 * - 只在第一个冒号处分开，后面的内容原样当文字（「标题: 黄昏: 金门大桥」的标题就是「黄昏: 金门大桥」）。
 * - 整段值被一对引号包住时（"…"、'…'、“…”、‘…’），去掉这对引号；其他引号原样保留。
 * - 以 # 开头的整行是注释；值中间的 # 原样保留。
 * - 文件开头的空行不算数。
 * 正文里的 <!-- … --> 是写给自己看的注释，不会发布。
 *
 * 写错了一律报错（带行号，和编辑器里看到的一致），不会悄悄忽略、也不会把写坏的头部当正文发布。
 */
import { formatShutter } from './exif.mjs';

/** @typedef {'site' | 'series' | 'photo'} TextKind */

/**
 * 各类文字文件可以写的字段：中文名 → 内部名。内部名本身也可以直接用。
 * @type {Record<TextKind, Record<string, string>>}
 */
export const FIELDS = {
  site: { 标题: 'title' },
  series: { 标题: 'title', 排序: 'order', 封面: 'cover' },
  photo: {
    标题: 'title',
    精选: 'featured',
    排序: 'order',
    替代文字: 'alt',
    相机: 'camera',
    镜头: 'lens',
    焦距: 'focalLength',
    光圈: 'aperture',
    快门: 'shutter',
    感光度: 'iso',
    ISO: 'iso',
    拍摄日期: 'takenAt',
    拍摄时间: 'takenAt',
  },
};

/** 所有文件里出现过的字段名（中文名和内部名），用来认出「忘了写 ---」的头部。 */
const ANY_FIELD_NAME = new Set(Object.values(FIELDS).flatMap((f) => [...Object.keys(f), ...Object.values(f)]));

/** @typedef {(value: string) => unknown} Normalizer 值已经去掉首尾空白，非空；抛出 Error 表示写错了 */

/** 全角数字、全角符号转成半角，方便认数字。 @param {string} v */
const half = (v) => v.normalize('NFKC').trim();

/** @type {Normalizer} */
const text = (v) => v;

/** @type {Normalizer} */
function number(v) {
  const s = half(v);
  const n = /^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(s) ? Number(s) : NaN;
  if (!Number.isFinite(n)) throw new Error('应该是一个数字，例如 1、2、3');
  return n;
}

/** @type {Normalizer} */
function yesNo(v) {
  const s = half(v).toLowerCase();
  if (['是', '对', 'yes', 'y', 'true', '1'].includes(s)) return true;
  if (['否', '不', '不是', 'no', 'n', 'false', '0'].includes(s)) return false;
  throw new Error('写「是」或「否」');
}

/** 从「35mm」「f/2.8」「ISO 400」里取出数字。 @param {string} hint @returns {Normalizer} */
function measured(hint) {
  return (v) => {
    const m = half(v).match(/(\d+(?:\.\d+)?)/);
    const n = m ? Number(m[1]) : NaN;
    if (!(n > 0)) throw new Error(`看不懂，写成 ${hint} 这样`);
    return n;
  };
}

/** @type {Normalizer} */
function shutter(v) {
  const s = half(v).replace(/\s|秒|s$/gi, '');
  const frac = s.match(/^1\/(\d+(?:\.\d+)?)$/);
  if (frac && Number(frac[1]) > 0) return `1/${frac[1]}`;
  if (/^\d+(\.\d+)?$/.test(s) && Number(s) > 0) return Number(s) < 1 ? formatShutter(Number(s)) : s;
  throw new Error('写成 1/250 或 2（秒）这样');
}

/** @type {Normalizer} */
function integer(v) {
  return Math.round(/** @type {number} */ (measured('400')(v)));
}

/** @type {Normalizer} */
function date(v) {
  const m = half(v).match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!m) throw new Error('写成 2025-10-12 或 2025-10-12 18:30 这样');
  // 日期、时间要真实存在
  const [year, month, day] = [m[1], m[2], m[3]].map(Number);
  if (month < 1 || month > 12) throw new Error(`没有 ${month} 月`);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day < 1 || day > daysInMonth) throw new Error(`${year} 年 ${month} 月没有 ${day} 日（这个月只有 ${daysInMonth} 天）`);
  if (m[4] !== undefined) {
    if (Number(m[4]) > 23) throw new Error(`没有 ${Number(m[4])} 点（小时写 0–23）`);
    if (Number(m[5]) > 59) throw new Error(`分钟写错了（分钟写 00–59）`);
    if (m[6] !== undefined && Number(m[6]) > 59) throw new Error(`秒写错了（秒写 00–59）`);
  }
  const pad = (/** @type {string} */ s) => s.padStart(2, '0');
  const ymd = `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  return m[4] ? `${ymd}T${pad(m[4])}:${m[5]}:${m[6] ?? '00'}` : ymd;
}

/** @type {Record<string, Normalizer>} */
const NORMALIZE = {
  title: text,
  alt: text,
  cover: text,
  camera: text,
  lens: text,
  order: number,
  featured: yesNo,
  focalLength: measured('35mm'),
  aperture: measured('f/2.8'),
  shutter,
  iso: integer,
  takenAt: date,
};

/**
 * Markdown 正文 → 一段纯文本摘要（第一段，最多约 120 字）。
 * @param {string} body
 */
export function summarize(body) {
  const plain = body
    .replace(/<!--[\s\S]*?-->/g, '')
    .split(/\n\s*\n/)
    .map((para) =>
      para
        .replace(/^#{1,6}\s+.*$/gm, '') // 标题行不算摘要
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/<[^>]+>/g, '')
        .replace(/^\s*(?:>|[-*+]|\d+\.)\s+/gm, '')
        .replace(/[*_`~]+/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .find(Boolean);
  if (!plain) return '';
  return plain.length > 120 ? `${plain.slice(0, 118)}…` : plain;
}

/** 头部的分隔线：单独一行的 ---（三个或更多英文减号，前后可以有空格）。 @param {string} line */
const isFence = (line) => /^-{3,}$/.test(line.trim());

/** 「———」「－－－」「- - -」之类，看起来像分隔线但不是。 @param {string} line */
const looksLikeFence = (line) => !isFence(line) && /^[-‐‑‒–—―－ー─━﹣]{2,}$/.test(line.trim().replace(/\s+/g, ''));

/** 第一个冒号（英文或中文）的位置。 @param {string} line */
function colonAt(line) {
  const m = line.match(/[:：]/);
  return m?.index ?? -1;
}

/** 整段值被同一对引号包住时去掉这对引号。 @param {string} v */
function unquote(v) {
  for (const [open, close] of [['"', '"'], ["'", "'"], ['“', '”'], ['‘', '’']]) {
    if (v.length >= 2 && v.startsWith(open) && v.endsWith(close)) {
      const inner = v.slice(1, -1);
      if (!inner.includes(open) && !inner.includes(close)) return inner.trim();
    }
  }
  return v;
}

/** 这一行像不像「字段名: 值」（字段名是认识的）。 @param {string} line */
function looksLikeField(line) {
  const at = colonAt(line);
  return at > 0 && ANY_FIELD_NAME.has(line.slice(0, at).trim().normalize('NFKC'));
}

/** 太长的行在提示里截短。 @param {string} line */
const quoteLine = (line) => {
  const t = line.trim();
  return t.length > 30 ? `${t.slice(0, 28)}…` : t;
};

/**
 * 去掉正文里的 <!-- … --> 注释。没有结尾的 <!-- 报错（不然后面的内容在网页上会整段消失）。
 * @param {string[]} lines 整个文件的行
 * @param {number} from 正文从第几行开始（0 起）
 * @param {string[]} errors
 */
function bodyFrom(lines, from, errors) {
  const raw = lines.slice(from).join('\n');
  const body = raw.replace(/<!--[\s\S]*?-->/g, '');
  const open = body.indexOf('<!--');
  if (open >= 0) {
    // 在原文里找这个没有结尾的 <!-- 在第几行
    const stripped = raw.replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ' '));
    const line = from + stripped.slice(0, stripped.indexOf('<!--')).split('\n').length;
    errors.push(`第 ${line} 行：<!-- 没有对应的 -->。注释要用 <!-- 开头、--> 结尾，中间的内容不会发布`);
    return '';
  }
  return body.trim();
}

/**
 * 解析一个文字文件。报错一律以「第 N 行：」开头（N 和编辑器里的行号一致），由调用方在前面加上文件名。
 * 有错误时 fields 和 body 不可信，调用方不应写入任何东西。
 * @param {string} source 文件内容
 * @param {TextKind} kind
 * @returns {{ fields: Record<string, unknown>, body: string, errors: string[] }}
 */
export function parseTextFile(source, kind) {
  const lines = source.replace(/^﻿/, '').split(/\r\n|\r|\n/);
  /** @type {string[]} */
  const errors = [];
  /** @type {Record<string, unknown>} */
  const fields = {};

  if (source.includes('�')) {
    errors.push('第 1 行：文件里有乱码，可能不是 UTF-8 编码。请用文本编辑器把它另存为「UTF-8」编码');
    return { fields, body: '', errors };
  }

  // 开头的空行不算数
  let first = 0;
  while (first < lines.length && lines[first].trim() === '') first++;
  if (first === lines.length) return { fields, body: '', errors };

  // 没有头部：整个文件都是正文。但如果第一行明显是头部字段（忘了写 ---），报错，不能当正文发布。
  if (!isFence(lines[first])) {
    const next = lines.slice(first + 1).find((l) => l.trim() !== '') ?? '';
    if (looksLikeFence(lines[first]) && looksLikeField(next)) {
      errors.push(
        `第 ${first + 1} 行：头部的分隔线要单独一行写三个英文减号 ---，中间不要有空格，现在写的是「${lines[first].trim()}」`,
      );
      return { fields, body: '', errors };
    }
    if (looksLikeField(lines[first])) {
      errors.push(
        `第 ${first + 1} 行：「${quoteLine(lines[first])}」看起来是头部字段，但上面少了一行 ---。` +
          '头部字段要写在两行 --- 之间，下面才是正文（如果这一行本来就是说明文字，在它上面加两行 --- 就行）',
      );
      return { fields, body: '', errors };
    }
    return { fields, body: bodyFrom(lines, first, errors), errors };
  }

  // 找结尾的 ---
  let close = first + 1;
  while (close < lines.length && !isFence(lines[close])) close++;
  if (close === lines.length) {
    const lookalike = lines.findIndex((l, i) => i > first && looksLikeFence(l));
    if (lookalike >= 0) {
      errors.push(
        `第 ${lookalike + 1} 行：头部结尾的分隔线要单独一行写三个英文减号 ---，中间不要有空格，现在写的是「${lines[lookalike].trim()}」`,
      );
    } else {
      // 猜一下头部在哪里结束：第一个空行，或第一行不是字段的地方
      let end = first + 1;
      while (end < lines.length && lines[end].trim() !== '' && (colonAt(lines[end]) > 0 || lines[end].trim().startsWith('#'))) end++;
      const where = end < lines.length ? `，比如在第 ${end + 1} 行上面加一行 ---` : '';
      errors.push(`第 ${first + 1} 行：头部开头有 ---，但下面少了结尾的 ---。头部字段写完以后要单独一行再写 ---，下面才是正文${where}`);
    }
    return { fields, body: '', errors };
  }

  const allowed = FIELDS[kind];
  const internalNames = new Set(Object.values(allowed));
  /** @type {Map<string, { line: number, key: string }>} */
  const seen = new Map();

  for (let i = first + 1; i < close; i++) {
    const n = i + 1;
    const line = lines[i].trim();
    if (line === '' || line.startsWith('#')) continue;

    const at = colonAt(line);
    if (at < 0) {
      errors.push(
        `第 ${n} 行：「${quoteLine(line)}」不是「字段名: 值」的写法。` +
          '头部（两行 --- 之间）每行写一个字段；如果这是说明文字，请把它挪到第二行 --- 的下面',
      );
      continue;
    }
    const key = line.slice(0, at).trim().normalize('NFKC');
    const value = unquote(line.slice(at + 1).trim());
    if (key === '') {
      errors.push(`第 ${n} 行：冒号前面少了字段名，要写成「字段名: 值」`);
      continue;
    }

    const name = allowed[key] ?? (internalNames.has(key) ? key : undefined);
    if (!name) {
      errors.push(`第 ${n} 行：不认识的字段「${key}」。这里可以写的字段：${Object.keys(allowed).join('、')}`);
      continue;
    }
    const earlier = seen.get(name);
    if (earlier) {
      errors.push(
        earlier.key === key
          ? `第 ${n} 行：「${key}」在第 ${earlier.line} 行已经写过了，只能写一次`
          : `第 ${n} 行：「${key}」和第 ${earlier.line} 行的「${earlier.key}」是同一个字段，只能写一次`,
      );
      continue;
    }
    seen.set(name, { line: n, key });

    if (value === '') continue; // 留空 = 没写
    try {
      fields[name] = NORMALIZE[name](value);
    } catch (error) {
      errors.push(`第 ${n} 行：「${key}」${error instanceof Error ? error.message : error}，现在写的是「${value}」`);
    }
  }

  const body = bodyFrom(lines, close + 1, errors);
  return { fields, body, errors };
}
