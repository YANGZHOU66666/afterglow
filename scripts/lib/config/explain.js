// @ts-check
/**
 * zod 的问题 → 给用户看的中文（ARCHITECTURE.md 4.4 第 2 关）。
 * 字段的中文名取自 schema 里的 .meta({ title })，不另外维护一张表。
 * zod 自带的中文提示（zhCN）不够白话，这里按问题的种类自己写。
 */
import { z } from 'astro/zod';

/** @typedef {import('astro/zod').z.core.$ZodIssue} Issue */
/** @typedef {any} AnySchema zod 内部结构（_zod.def）没有公开的类型，这里按结构读 */

/** 去掉 optional、default、prefault 这类外壳 @param {AnySchema} s */
const unwrap = (s) => {
  let x = s;
  while (x?._zod?.def?.innerType) x = x._zod.def.innerType;
  return x;
};

/** 几种写法选一种时，取「对象」那一种（中英两份的写法） @param {AnySchema} s */
const objectOption = (s) => {
  const x = unwrap(s);
  if (x?._zod?.def?.type === 'union') return x._zod.def.options.map(unwrap).find((/** @type {AnySchema} */ o) => o._zod.def.type === 'object');
  return x?._zod?.def?.type === 'object' ? x : undefined;
};

/**
 * 按路径找到对应的 schema（找不到返回 undefined）
 * @param {AnySchema} schema
 * @param {(string | number | symbol)[]} path
 * @returns {AnySchema}
 */
export function schemaAt(schema, path) {
  let s = schema;
  for (const key of path) {
    const x = typeof key === 'string' ? objectOption(s) ?? unwrap(s) : unwrap(s);
    const d = x?._zod?.def;
    if (!d) return undefined;
    if (d.type === 'object') s = d.shape[/** @type {string} */ (key)];
    else if (d.type === 'array') s = d.element;
    else if (d.type === 'record') s = d.valueType;
    else return undefined;
  }
  return s;
}

/** 字段的中文名和说明（.meta 可能写在外壳上，也可能写在里面） @param {AnySchema} s @returns {{ title?: string, description?: string }} */
const metaOf = (s) => {
  for (let x = s; x; x = x._zod?.def?.innerType) {
    const m = z.globalRegistry.get(x);
    if (m?.title) return /** @type {{ title?: string, description?: string }} */ (m);
  }
  return {};
};

/** 编辑距离：猜「是不是想写 X」 @param {string} a @param {string} b */
export function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** 把用户写的值原样显示出来 @param {unknown} v */
const show = (v) => (typeof v === 'string' ? v : JSON.stringify(v)?.replace(/,(?=\S)/g, ', ') ?? String(v));

const TYPE_NAMES = /** @type {Record<string, string>} */ ({
  string: '文字（用英文双引号包起来）', number: '数字', int: '整数', array: '列表 [ … ]', object: '{ … }', record: '{ … }', boolean: 'true 或 false',
});

/** 类型不对时显示用户写的值：文字带上引号，看得出写的是 "6" 不是 6 @param {unknown} v */
const showTyped = (v) => (typeof v === 'string' ? JSON.stringify(v) : show(v));

/** 安全整数的边界不算「范围」（.int() 会自动加上） */
const realBound = (/** @type {unknown} */ n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < Number.MAX_SAFE_INTEGER;

/** 按路径取用户写的值 @param {unknown} value @param {(string | number | symbol)[]} path @returns {any} */
const valueAt = (value, path) => path.reduce((/** @type {any} */ v, k) => (v == null ? undefined : v[k]), value);

/**
 * 「几种写法选一种」的文字写成了 { … } 时，zod 只报笼统的「哪种都不符合」。
 * 这时按用户实际写的形状（中英两份那一种）找出真正的问题。
 * @param {Issue} issue
 * @param {unknown} value
 * @returns {Issue}
 */
function narrow(issue, value) {
  if (issue.code !== 'invalid_union' || !('errors' in issue)) return issue;
  const now = valueAt(value, issue.path);
  if (!now || typeof now !== 'object' || Array.isArray(now)) return issue;
  const branch = issue.errors.find((errs) => errs.length && errs.every((e) => !(e.code === 'invalid_type' && e.path.length === 0)));
  if (!branch) return issue;
  const first = branch.find((e) => e.code === 'invalid_type') ?? branch[0];
  return narrow(/** @type {Issue} */ ({ ...first, path: [...issue.path, ...first.path] }), value);
}

/**
 * 一个 zod 问题 → 一句中文，和它在文件里该指向的位置（不认识的字段指向那个字段本身，其他指向出问题的值）。
 * @param {Issue} raw
 * @param {AnySchema} schema 整个配置的 schema（用来取字段中文名、可以写的字段、数字范围）
 * @param {unknown} value 整个配置的值（用来显示用户写的是什么）
 * @returns {{ message: string, path: (string | number)[] }}
 */
export function explainIssue(raw, schema, value) {
  const issue = narrow(raw, value);
  const path = /** @type {(string | number)[]} */ (issue.path);
  const at = issue.code === 'unrecognized_keys' ? [...path, issue.keys[0]] : path;
  return { message: explainText(issue, schema, value), path: at };
}

/**
 * @param {Issue} issue
 * @param {AnySchema} schema
 * @param {unknown} value
 * @returns {string}
 */
function explainText(issue, schema, value) {
  const path = /** @type {(string | number)[]} */ (issue.path);
  const here = schemaAt(schema, path);
  // 列表里的一项没有自己的中文名时，用列表的
  const meta = metaOf(here).title || typeof path.at(-1) !== 'number' ? metaOf(here) : metaOf(schemaAt(schema, path.slice(0, -1)));
  const key = path.findLast((k) => typeof k === 'string');
  const name = key === undefined ? '配置文件' : meta.title ? `「${key}」（${meta.title}）` : `「${key}」`;
  const now = valueAt(value, path);

  // 1e999 这样的数 JSON 读出来是无穷大，原样显示会变成 null
  if (typeof now === 'number' && !Number.isFinite(now)) return `${name}写的数${now > 0 ? '太大' : '太小'}了，超出了能表示的范围。请写一个普通的数字`;

  switch (issue.code) {
    case 'invalid_type': {
      if (now === undefined) return `缺少${name}`;
      const quoted = typeof now === 'string' && (issue.expected === 'number' || issue.expected === 'int') && now.trim() !== '' && Number.isFinite(Number(now));
      // 只能写一份的文字（账号、id 这类）写成了中英两份
      const split = issue.expected === 'string' && now !== null && typeof now === 'object' && !Array.isArray(now) && ('zh' in now || 'en' in now);
      const tail = quoted ? '（数字不用加引号）' : split ? '。这一项不分中英文，只写一份' : '';
      if (issue.expected === 'int') return `${name}要写整数，现在写的是 ${showTyped(now)}${tail}`;
      return `${name}应该是${TYPE_NAMES[issue.expected] ?? issue.expected}，现在写的是 ${showTyped(now)}${tail}`;
    }

    case 'too_small':
    case 'too_big': {
      if (issue.origin === 'number') {
        const x = unwrap(here);
        const lo = x?.minValue, hi = x?.maxValue;
        if (realBound(lo) && realBound(hi)) return `${name}要在 ${lo} 到 ${hi} 之间，现在写的是 ${show(now)}`;
        return issue.code === 'too_small' ? `${name}至少要 ${issue.minimum}，现在写的是 ${show(now)}` : `${name}最多 ${issue.maximum}，现在写的是 ${show(now)}`;
      }
      if (issue.origin === 'array') return issue.code === 'too_small' ? `${name}至少要有 ${issue.minimum} 项` : `${name}最多只能有 ${issue.maximum} 项`;
      return issue.code === 'too_small' ? `${name}不能是空的` : `${name}太长了，最多 ${issue.maximum} 个字`;
    }

    case 'invalid_format': {
      const hint = /\p{Script=Han}/u.test(issue.message) ? issue.message : '格式不对';
      return `${name}${hint}，现在写的是「${show(now)}」`;
    }

    case 'invalid_value': {
      const values = issue.values.map((v) => (typeof v === 'string' ? `"${v}"` : String(v)));
      if (values.length === 1) return `${name}现在只能写 ${values[0]}`;
      return `${name}只能写 ${values.join(' 或 ')}，现在写的是 ${typeof now === 'string' ? `"${now}"` : show(now)}`;
    }

    case 'unrecognized_keys': {
      const target = objectOption(here);
      const known = Object.keys(target?._zod?.def?.shape ?? {}).filter((k) => k !== '$schema');
      return issue.keys
        .map((k) => {
          const near = known.filter((x) => editDistance(x.toLowerCase(), k.toLowerCase()) <= 2).sort((a, b) => editDistance(a, k) - editDistance(b, k));
          return near.length ? `不认识「${k}」，是不是想写「${near[0]}」？` : `不认识「${k}」。这里能写的有：${known.join('、')}`;
        })
        .join('；');
    }

    case 'invalid_union': {
      if (now === undefined) return `缺少${name}`;
      const options = unwrap(here)?._zod?.def?.options?.map(unwrap) ?? [];
      const canSplit = options.some((/** @type {AnySchema} */ o) => o._zod.def.type === 'union' || o._zod.def.type === 'array');
      if (Array.isArray(now)) {
        if (!canSplit) return `${name}只能写一行文字，不能分段`;
        return `${name}分段时，每一段都要是用英文双引号包起来的文字`;
      }
      return `${name}要写成文字，比如 "外滩"；有英文时写成 { "zh": "外滩", "en": "The Bund" }`;
    }

    case 'custom': {
      const params = /** @type {{ reserved?: boolean } | undefined} */ (issue.params);
      if (params?.reserved) return `${name}不能叫「${show(now)}」，这个网址已经给网站自己的页面用了`;
      return `${name}写的是 ${show(now)}，${issue.message}`;
    }

    default:
      return `${name}写得不对`;
  }
}
