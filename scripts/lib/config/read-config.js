// @ts-check
/**
 * 读配置（ARCHITECTURE.md 4.4、4.5）：文件 → 带位置的 JSON → 按 schema 校验、补默认值。
 * 版本号不是 1 就报错，不做升级，不改写用户的文件。
 * 不处理照片、不查引用（那是 planCatalog 的事）。
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseJson, JsonSyntaxError } from './json-position.js';
import { ConfigSchema, CONFIG_VERSION } from './config-schema.js';
import { explainIssue } from './explain.js';

/** @typedef {import('../problems.js').Problem} Problem */
/** @typedef {import('../problems.js').SourcePosition} SourcePosition */
/** @typedef {import('./config-schema.js').AfterglowConfig} AfterglowConfig */
/**
 * @typedef {object} LoadedConfig
 * @property {AfterglowConfig} config 补上默认值之后的配置
 * @property {unknown} raw 文件里原样写的（缺英文清单要看用户实际写了什么）
 * @property {(path: (string | number)[]) => SourcePosition | undefined} positionOf 按 JSON 路径找回行号（报错用）
 */
/** @typedef {{ value: LoadedConfig, problems: Problem[] } | { value?: undefined, problems: Problem[] }} ConfigResult */

/** 配置文件的名字 */
export const CONFIG_FILENAME = 'afterglow.json';

/**
 * 检查一段配置文字。readConfig 读文件后调用它；测试直接用它。
 * @param {string} text 文件内容
 * @param {string} file 给用户看的文件路径
 * @returns {ConfigResult}
 */
export function parseConfig(text, file) {
  /** @type {ReturnType<typeof parseJson>} */
  let parsed;
  try {
    parsed = parseJson(text);
  } catch (error) {
    if (!(error instanceof JsonSyntaxError)) throw error;
    return { problems: [{ level: 'error', code: 'config.syntax', message: error.reason, where: { file, line: error.line, column: error.column } }] };
  }

  /** 按路径找位置；这个路径上没有值（缺了的字段）就往上找 */
  const positionOf = (/** @type {(string | number)[]} */ p) => {
    for (let n = p.length; n >= 0; n--) {
      const pos = parsed.positionOf(p.slice(0, n));
      if (pos) return { file, line: pos.line };
    }
    return undefined;
  };

  /** @type {Problem[]} */
  const problems = parsed.duplicates.map((d) => ({
    level: /** @type {const} */ ('error'),
    code: 'config.duplicate-key',
    message: `「${d.path.at(-1)}」写了两次（第 ${d.first.line} 行也有），只能留一份`,
    where: { file, line: d.second.line },
  }));

  const value = /** @type {any} */ (parsed.value);
  if (value && typeof value === 'object' && !Array.isArray(value) && 'version' in value && value.version !== CONFIG_VERSION) {
    // 格式版本不对：别的问题多半是版本不同引起的，只报这一条
    problems.push({ level: 'error', code: 'config.version', message: `「version」（格式版本）现在只能写 ${CONFIG_VERSION}`, where: positionOf(['version']) });
    return { problems };
  }

  const result = ConfigSchema.safeParse(parsed.value);
  if (!result.success) {
    for (const issue of result.error.issues) {
      const e = explainIssue(issue, ConfigSchema, parsed.value);
      problems.push({ level: 'error', code: `config.${issue.code}`, message: e.message, where: positionOf(e.path) });
    }
  }
  if (!result.success || problems.length) return { problems };
  return { value: { config: result.data, raw: parsed.value, positionOf }, problems };
}

/**
 * 读配置文件。
 * @param {string} file 配置文件的路径
 * @param {{ displayName?: string }} [options] 报错时显示的文件名，默认是文件名本身
 * @returns {Promise<ConfigResult>}
 */
export async function readConfig(file, { displayName = path.basename(file) } = {}) {
  /** @type {string} */
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    const code = /** @type {NodeJS.ErrnoException} */ (error).code;
    const message =
      code === 'ENOENT'
        ? `找不到配置文件 ${file}。第一次用的话，把网站仓库里的 schema/afterglow.example.json 复制成 ${CONFIG_FILENAME}，放在照片文件夹里再改`
        : `读不了配置文件 ${file}（${code ?? String(error)}）`;
    return { problems: [{ level: 'error', code: 'config.unreadable', message }] };
  }
  return parseConfig(text, displayName);
}

/**
 * 找配置文件：--config > 环境变量 AFTERGLOW_CONFIG > 原图目录里的 afterglow.json
 * （原图目录：--originals > 环境变量 AFTERGLOW_ORIGINALS > 从仓库往上逐级找名叫 originals 的文件夹）。
 * @param {{ root: string, config?: string, originals?: string, env?: NodeJS.ProcessEnv }} options
 * @returns {{ file: string } | { error: string }}
 */
export function findConfigFile({ root, config, originals, env = process.env }) {
  const explicit = config ?? env.AFTERGLOW_CONFIG;
  if (explicit) return { file: path.resolve(explicit) };
  const dir = originals ?? env.AFTERGLOW_ORIGINALS;
  if (dir) return { file: path.resolve(dir, CONFIG_FILENAME) };
  for (let d = path.resolve(root); ; d = path.dirname(d)) {
    const candidate = path.join(d, 'originals', CONFIG_FILENAME);
    if (existsSync(candidate)) return { file: candidate };
    if (path.dirname(d) === d) break;
  }
  return { error: `找不到配置文件 originals/${CONFIG_FILENAME}。用 --config <文件> 或环境变量 AFTERGLOW_CONFIG 指定` };
}

/** 正式的代码仓库叫这个名字（INTEGRATION.md）：只有代码在这里时，才给出「应该写」的路径 */
const REPO_DIR_NAME = 'photos';

/**
 * 「$schema」指向的说明文件找不找得到（4.4 最后一行）。不写这一行不算问题。
 * 找不到时提醒；代码在正式的 photos/ 仓库里时，再说该怎么写。
 * 在临时的工作目录（例如 work/m1）里运行时不给改法：照着改了，合并回 photos/ 以后反而会错。
 * @param {string} configFile 配置文件的路径
 * @param {LoadedConfig} loaded
 * @param {string} schemaFile 仓库里的 schema/afterglow.schema.json
 * @returns {Problem[]}
 */
export function checkSchemaPointer(configFile, loaded, schemaFile) {
  const pointer = loaded.config.$schema;
  if (pointer === undefined || /^https?:\/\//.test(pointer)) return [];
  if (existsSync(path.resolve(path.dirname(configFile), pointer))) return [];
  const message = `「$schema」写的 ${pointer} 找不到，编辑器里不会有提示`;
  const inRepo = path.basename(path.dirname(path.dirname(schemaFile))) === REPO_DIR_NAME;
  let should = path.relative(path.dirname(configFile), schemaFile).split(path.sep).join('/');
  if (!should.startsWith('.')) should = `./${should}`;
  return [{
    level: 'warning',
    code: 'config.schema-pointer',
    message: inRepo ? `${message}。照现在的文件夹，应该写 "${should}"` : message,
    where: loaded.positionOf(['$schema']),
  }];
}
