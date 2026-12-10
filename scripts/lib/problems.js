// @ts-check
/**
 * 问题报告的格式（ARCHITECTURE.md 2.3）：每一步都返回问题列表，不直接打印、不直接退出。
 * 这里只管怎么写给用户看：中文、文件、第几行第几列；先列要改的，再列提醒。
 */

/**
 * @typedef {object} SourcePosition
 * @property {string} file 给用户看的文件路径，例如 "originals/afterglow.json"
 * @property {number} line 从 1 开始数，和编辑器一致
 * @property {number} [column]
 */

/**
 * @typedef {object} Problem
 * @property {'error' | 'warning'} level error：这次不发布；warning：照常发布，但要告诉用户
 * @property {string} message 一句话说清哪里不对、怎么改
 * @property {SourcePosition} [where]
 * @property {string} code 稳定的代号，测试和去重用，例如 "config.syntax"
 */

/** @param {SourcePosition | undefined} where */
export function formatWhere(where) {
  if (!where) return '';
  return `${where.file} 第 ${where.line} 行${where.column ? `第 ${where.column} 列` : ''}：`;
}

/** 一个问题写成一行 @param {Problem} p */
export function formatProblem(p) {
  return `${formatWhere(p.where)}${p.message}`;
}

/** 按文件、行、列排好 @param {Problem[]} problems */
export function sortProblems(problems) {
  return problems
    .map((p, n) => ({ p, n }))
    .sort((a, b) => {
      const x = a.p.where, y = b.p.where;
      if (!x || !y) return (x ? 0 : 1) - (y ? 0 : 1) || a.n - b.n;
      return x.file.localeCompare(y.file) || x.line - y.line || (x.column ?? 0) - (y.column ?? 0) || a.n - b.n;
    })
    .map(({ p }) => p);
}

/**
 * 按级别分组，写成给用户看的几行。
 * @param {Problem[]} problems
 * @param {{ maxWarnings?: number, moreHint?: string }} [options] 提醒太多时只列前几条，最后一行说怎么看全部
 * @returns {string[]}
 */
export function formatProblems(problems, { maxWarnings = Infinity, moreHint = '' } = {}) {
  const errors = sortProblems(problems.filter((p) => p.level === 'error'));
  const warnings = sortProblems(problems.filter((p) => p.level === 'warning'));
  /** @type {string[]} */
  const lines = [];
  if (errors.length) {
    lines.push(`✗ 有 ${errors.length} 处要改，改好之前网站保持原样：`);
    for (const p of errors) lines.push(`  ✗ ${formatProblem(p)}`);
  }
  if (warnings.length) {
    if (lines.length) lines.push('');
    lines.push(`! 提醒 ${warnings.length} 处（不影响发布）：`);
    for (const p of warnings.slice(0, maxWarnings)) lines.push(`  ! ${formatProblem(p)}`);
    if (warnings.length > maxWarnings) lines.push(`  ……还有 ${warnings.length - maxWarnings} 处${moreHint ? `（${moreHint}）` : ''}`);
  }
  return lines;
}

/** 有没有要改的 @param {Problem[]} problems */
export const hasErrors = (problems) => problems.some((p) => p.level === 'error');
