// @ts-check
/**
 * 读用户手写的文字文件：Markdown 正文 + 开头 --- 之间的头部字段。
 *
 *   ---
 *   标题: 金门大桥
 *   精选: 是
 *   ---
 *   这里是正文，可以写多段。
 *
 * 字段名用中文，也接受对应的英文名。值的写法尽量宽松（「是/否」、「f/2.8」、「1/250 秒」都认）。
 * 写错字段名或值看不懂时报错，并说明正确写法；不会悄悄忽略。
 */
import { parseDocument } from 'yaml';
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

/** @typedef {(value: unknown) => unknown} Normalizer 返回 undefined 表示「没写」；抛出 Error 表示写错了 */

/** @param {unknown} v */
const isBlank = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

/** @type {Normalizer} */
function text(v) {
  if (isBlank(v)) return undefined;
  if (typeof v === 'string' || typeof v === 'number') return String(v).trim();
  throw new Error('应该是一段文字');
}

/** @type {Normalizer} */
function number(v) {
  if (isBlank(v)) return undefined;
  const n = typeof v === 'number' ? v : Number(String(v).trim());
  if (!Number.isFinite(n)) throw new Error('应该是一个数字，例如 1、2、3');
  return n;
}

/** @type {Normalizer} */
function yesNo(v) {
  if (isBlank(v)) return undefined;
  if (typeof v === 'boolean') return v;
  const s = String(v).trim().toLowerCase();
  if (['是', '对', 'yes', 'y', 'true', '1'].includes(s)) return true;
  if (['否', '不', '不是', 'no', 'n', 'false', '0'].includes(s)) return false;
  throw new Error('写「是」或「否」');
}

/** 从「35mm」「f/2.8」「ISO 400」里取出数字。 @param {string} hint @returns {Normalizer} */
function measured(hint) {
  return (v) => {
    if (isBlank(v)) return undefined;
    if (typeof v === 'number' && v > 0) return v;
    const m = String(v).match(/(\d+(?:\.\d+)?)/);
    const n = m ? Number(m[1]) : NaN;
    if (!(n > 0)) throw new Error(`看不懂，写成 ${hint} 这样`);
    return n;
  };
}

/** @type {Normalizer} */
function shutter(v) {
  if (isBlank(v)) return undefined;
  if (typeof v === 'number' && v > 0) return formatShutter(v);
  const s = String(v).replace(/\s|秒|s$/gi, '');
  const frac = s.match(/^1\/(\d+(?:\.\d+)?)$/);
  if (frac && Number(frac[1]) > 0) return `1/${frac[1]}`;
  if (/^\d+(\.\d+)?$/.test(s) && Number(s) > 0) return s;
  throw new Error('写成 1/250 或 2（秒）这样');
}

/** @type {Normalizer} */
function integer(v) {
  const n = /** @type {number | undefined} */ (measured('400')(v));
  return n === undefined ? undefined : Math.round(n);
}

/** @type {Normalizer} */
function date(v) {
  if (isBlank(v)) return undefined;
  const m = String(v)
    .trim()
    .match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!m) throw new Error('写成 2025-10-12 或 2025-10-12 18:30 这样');
  const pad = (/** @type {string} */ s) => s.padStart(2, '0');
  const day = `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  return m[4] ? `${day}T${pad(m[4])}:${m[5]}:${m[6] ?? '00'}` : day;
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

/**
 * 手写时常见的两种写法也接受：全角冒号「标题：金门大桥」、冒号后不空格「标题:金门大桥」。
 * 只改每行第一个冒号，注释行不动。
 * @param {string} yaml
 */
function normalizeColons(yaml) {
  return yaml.replace(/^([ \t]*[^\s#:：][^:：\n]*?)[ \t]*[:：][ \t]*/gm, '$1: ');
}

/**
 * 解析一个文字文件。
 * @param {string} source 文件内容
 * @param {TextKind} kind
 * @returns {{ fields: Record<string, unknown>, body: string, errors: string[] }}
 */
export function parseTextFile(source, kind) {
  const textContent = source.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  /** @type {string[]} */
  const errors = [];
  /** @type {Record<string, unknown>} */
  const fields = {};

  // 头部字段在开头两条单独成行的 --- 之间
  const fm = textContent.match(/^---[ \t]*\n(?:([\s\S]*?)\n)?---[ \t]*(?:\n|$)/);
  const body = (fm ? textContent.slice(fm[0].length) : textContent).trim();
  if (!fm) return { fields, body, errors };

  const doc = parseDocument(normalizeColons(fm[1] ?? ''), { prettyErrors: true, uniqueKeys: true });
  if (doc.errors.length) {
    for (const e of doc.errors) errors.push(`头部字段格式有误（第 ${(e.linePos?.[0].line ?? 0) + 1} 行）：${e.message.split('\n')[0]}`);
    return { fields, body, errors };
  }
  const raw = doc.toJS();
  if (raw === null || raw === undefined) return { fields, body, errors };
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push('头部字段要写成「字段名: 值」，每行一个');
    return { fields, body, errors };
  }

  const allowed = FIELDS[kind];
  const internalNames = new Set(Object.values(allowed));
  for (const [key, value] of Object.entries(raw)) {
    const name = allowed[key] ?? (internalNames.has(key) ? key : undefined);
    if (!name) {
      errors.push(`不认识的字段「${key}」。可以写的字段：${Object.keys(allowed).join('、')}`);
      continue;
    }
    if (name in fields) {
      errors.push(`字段「${key}」写了两次`);
      continue;
    }
    try {
      const normalized = NORMALIZE[name](value);
      if (normalized !== undefined) fields[name] = normalized;
    } catch (error) {
      errors.push(`「${key}」${error instanceof Error ? error.message : error}`);
    }
  }
  return { fields, body, errors };
}
