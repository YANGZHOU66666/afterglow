// @ts-check
/**
 * sync 做完以后的那一句「✓ 同步完成……」（npm run sync、npm run release、双击「更新网站」都会看到）。
 */

/**
 * @param {Pick<import('./sync.js').SyncReport, 'changes' | 'totals' | 'previousUnreadable'>} report
 * @returns {string}
 */
export function syncSummary(report) {
  const c = report.changes;
  const head = `✓ 同步完成：${report.totals.series} 个系列，${report.totals.photos} 张照片。`;
  // 上次的发布数据读不出来：没法和上次比（每张都会算成「新增」），只说按配置重新写了一份。
  // 后面 release 说「和上次发布时一样」也就对得上了（M1 质检问题 7）
  if (report.previousUnreadable) {
    return `${head}上次的发布记录读不出来，没法和上次比，这次按配置重新写了一份（共 ${report.totals.photos} 张）${c.removed.length ? `，配置里没有的 ${c.removed.length} 张旧照片删掉了` : ''}。`;
  }
  const parts = [
    c.added.length && `新增 ${c.added.length} 张`,
    c.updated.length && `更新 ${c.updated.length} 张`,
    c.removed.length && `删除 ${c.removed.length} 张`,
    c.textChanged && '文字或排序有改动',
  ].filter(Boolean);
  return `${head}${parts.length ? `这次${parts.join('，')}。` : '和上次相比没有变化。'}`;
}
