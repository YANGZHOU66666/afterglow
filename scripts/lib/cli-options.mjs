// @ts-check
/**
 * 读 npm run sync / release 的参数。
 *
 * 参数要写在 -- 后面：npm run release -- --no-push。
 * 少写了中间的 --（npm run release --no-push），npm 会把参数当成它自己的设置吞掉，
 * 只留下环境变量 npm_config_xxx（实测 npm 11）：
 *
 *   --no-push / --push=false   → npm_config_push=""
 *   --allow-delete             → npm_config_allow_delete="true"
 *   --force                    → npm_config_force="true"
 *   --no-build                 → npm_config_build=""
 *   --originals <目录>          → npm_config_originals="true"，目录变成普通参数
 *   --originals=<目录>          → npm_config_originals="<目录>"
 *
 * 这里把它们找回来，照用户的意思办，并提醒下次加上 --。
 * 只用 Node 自带的模块，依赖没装好时也能运行。
 */
import { parseArgs } from 'node:util';

/** @typedef {{ type: 'boolean' | 'string', short?: string }} Option */

/** npm 吞掉参数后留下的环境变量名。 @param {string} name 参数名，例如 no-push */
const npmKey = (name) => `npm_config_${name.replace(/^no-/, '').replace(/-/g, '_')}`;

/**
 * @param {string} command 'sync' 或 'release'，用在提示里
 * @param {Record<string, Option>} options
 * @param {{ argv?: string[], env?: NodeJS.ProcessEnv }} [io]
 * @returns {{ values: Record<string, string | boolean | undefined>, notes: string[], error?: string }}
 */
export function readOptions(command, options, { argv = process.argv.slice(2), env = process.env } = {}) {
  const usage = `可以用的参数：${Object.keys(options).map((n) => `--${n}`).join('、')}。写法：npm run ${command} -- --参数（中间要有 --）`;
  /** @type {ReturnType<typeof parseArgs>} */
  let parsed;
  try {
    parsed = parseArgs({ args: argv, options, allowPositionals: true, strict: true });
  } catch (error) {
    const raw = error instanceof Error ? error.message : String(error);
    const flag = raw.match(/'(-[^' ]+)/)?.[1];
    if (/Unknown option/i.test(raw) && flag) return { values: {}, notes: [], error: `不认识的参数「${flag}」。${usage}` };
    if (/argument missing/i.test(raw) && flag) return { values: {}, notes: [], error: `参数「${flag}」后面要写一个值，例如 --originals ~/Pictures/originals` };
    return { values: {}, notes: [], error: `参数写得不对。${usage}` };
  }

  /** @type {Record<string, string | boolean | undefined>} */
  const values = /** @type {Record<string, string | boolean | undefined>} */ ({ ...parsed.values }); // 没有 multiple 参数，不会是数组
  const positionals = [...parsed.positionals];
  /** @type {string[]} */
  const recovered = [];

  for (const [name, option] of Object.entries(options)) {
    if (values[name] !== undefined && values[name] !== false) continue;
    const raw = env[npmKey(name)];
    if (raw === undefined) continue;
    if (option.type === 'boolean') {
      // --no-push：npm 记成 push=""（关掉）；--force：记成 force="true"
      const on = name.startsWith('no-') ? raw === '' || raw === 'false' : raw === 'true';
      if (on) {
        values[name] = true;
        recovered.push(`--${name}`);
      }
    } else if (raw === 'true') {
      // --originals <目录>：目录被当成了普通参数
      const value = positionals.shift();
      if (value === undefined) return { values: {}, notes: [], error: `参数「--${name}」后面要写一个值。写法：npm run ${command} -- --${name} <值>` };
      values[name] = value;
      recovered.push(`--${name} ${value}`);
    } else if (raw !== '') {
      values[name] = raw;
      recovered.push(`--${name}=${raw}`);
    }
  }

  if (positionals.length) {
    return { values: {}, notes: [], error: `多了参数「${positionals.join(' ')}」。${usage}` };
  }
  const notes = recovered.length
    ? [
        `提示：npm 把「${recovered.join(' ')}」当成了它自己的设置。` +
          `这次已经照你的意思处理；下次请写成 npm run ${command} -- ${recovered.join(' ')}（中间要有 --）`,
      ]
    : [];
  return { values, notes };
}

/**
 * 给命令行里的一个值加上引号（需要时）。路径里有空格、中文、引号、!、$ 都能原样复制运行。
 *
 * 用单引号：单引号里的 !、$、反引号都不会被展开。双引号不行，交互式终端（zsh、bash）
 * 会把双引号里的 ! 当成「历史命令」展开，报 event not found。
 * 值里本身的单引号写成 '\''（先结束单引号，再写一个转义的 '，再重新开始单引号）。
 * @param {string} value
 */
export function shellQuote(value) {
  return /^[\w@%+=:,./-]+$/.test(value) ? value : `'${value.replace(/'/g, "'\\''")}'`;
}

/**
 * 把参数拼回一条可以直接复制运行的命令（参数写在 -- 后面），--allow-delete 放在最后。
 * 删除保险的提示用它：用户照着运行，除了放行删除，别的都和这次一样（例如 --no-push 不会丢）。
 * @param {string} command 'sync' 或 'release'
 * @param {Record<string, string | boolean | undefined>} values
 * @param {Record<string, Option>} options
 */
export function formatCommand(command, values, options) {
  /** @type {string[]} */
  const parts = [];
  for (const [name, option] of Object.entries(options)) {
    if (name === 'help' || name === 'allow-delete') continue;
    const value = values[name];
    if (option.type === 'boolean' && value === true) parts.push(`--${name}`);
    if (option.type === 'string' && typeof value === 'string') parts.push(`--${name}`, shellQuote(value));
  }
  if (values['allow-delete'] === true) parts.push('--allow-delete');
  return parts.length ? `npm run ${command} -- ${parts.join(' ')}` : `npm run ${command}`;
}

/** sync、release、config:check 的参数被 npm 吞掉后可能留下的环境变量。 */
const SWALLOWED = ['push', 'allow_delete', 'force', 'build', 'originals', 'config', 'help'].map((k) => `npm_config_${k}`);

/**
 * 去掉 npm 吞参数留下的环境变量，再交给子进程（release 调用的 sync、sync 调用的 npx astro build）。
 * 免得子进程再认一遍（例如 release 不支持 --no-build，不能让 sync 偷偷跳过构建检查），
 * 也免得 npx 把 npm_config_force 当成自己的设置。
 * @param {NodeJS.ProcessEnv} [env]
 */
export function envWithoutSwallowedFlags(env = process.env) {
  const copy = { ...env };
  for (const key of SWALLOWED) delete copy[key];
  return copy;
}
