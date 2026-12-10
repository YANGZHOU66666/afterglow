// @ts-check
/**
 * 拍摄时间的校验、规范化、拆分（ARCHITECTURE.md 2.1）。显示成什么样由界面文字表 formatDate 决定。
 * L0 纯算法：不能有任何 import。
 */

/** @typedef {{ value: string, year: number, month?: number, day?: number }} PhotoDate */

const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');

/**
 * 校验并拆分拍摄时间。
 * 认这几种写法（全角数字、斜杠、点、「年月日」也认）：2025 / 2025-08 / 2025-08-12 / 2025-08-12 18:30（可以带秒，秒不保留）。
 * 规范化成 "2025"、"2025-08"、"2025-08-12"、"2025-08-12T18:30"。
 * 日期不存在时返回中文原因，例如「2023 年 2 月没有 30 日（这个月只有 28 天）」。
 * @param {string} text
 * @returns {PhotoDate | { error: string }}
 */
export function parsePhotoDate(text) {
  const s = String(text).normalize('NFKC').trim();
  const m = s.match(/^(\d{4})(?:年)?(?:[-/.](\d{1,2})|(\d{1,2})月)?(?:(?:[-/.](\d{1,2}))|(\d{1,2})日)?(?:日)?(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!m) return { error: '写成 2025、2025-08、2025-08-12 或 2025-08-12 18:30 这样' };
  const year = Number(m[1]);
  const monthText = m[2] ?? m[3];
  const dayText = m[4] ?? m[5];
  const hasTime = m[6] !== undefined;
  if (monthText === undefined) {
    if (dayText !== undefined || hasTime) return { error: '写成 2025、2025-08、2025-08-12 或 2025-08-12 18:30 这样' };
    return { value: String(year).padStart(4, '0'), year };
  }
  const month = Number(monthText);
  if (month < 1 || month > 12) return { error: `没有 ${month} 月` };
  if (dayText === undefined) {
    if (hasTime) return { error: '写了时间就要写到日，例如 2025-08-12 18:30' };
    return { value: `${m[1]}-${pad(month)}`, year, month };
  }
  const day = Number(dayText);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day < 1 || day > daysInMonth) return { error: `${year} 年 ${month} 月没有 ${day} 日（这个月只有 ${daysInMonth} 天）` };
  const ymd = `${m[1]}-${pad(month)}-${pad(day)}`;
  if (!hasTime) return { value: ymd, year, month, day };
  const hour = Number(m[6]);
  const minute = Number(m[7]);
  if (hour > 23) return { error: `没有 ${hour} 点（小时写 0–23）` };
  if (minute > 59) return { error: '分钟写错了（分钟写 00–59）' };
  if (m[8] !== undefined && Number(m[8]) > 59) return { error: '秒写错了（秒写 00–59）' };
  return { value: `${ymd}T${pad(hour)}:${pad(minute)}`, year, month, day };
}
