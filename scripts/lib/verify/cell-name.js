// @ts-check
/**
 * 照片格子读屏念的名字应该是什么（DESIGN 3.4「无障碍：读屏怎么念照片格子」的例子表就是这样拼的）：
 * alt，再是说明里看得到的字（标题一行、第二行），最后是只给读屏的那一段。
 * 标题单独一行，浏览器在两行之间加一个空格；只给读屏的那段自己带逗号，紧跟在看得到的字后面；
 * 说明里一个看得到的字都没有时，它跟在 alt 后面，中间一个空格。
 * check:browser 拿它和 Chrome 自己算出来的名字逐格对照，视图测试拿它对 DESIGN 的表。
 */

/** @typedef {import('../../../src/views/cells.js').PhotoCellView} PhotoCellView */

/** @param {Pick<PhotoCellView, 'alt' | 'cap'>} cell @returns {string} */
export function cellName({ alt, cap }) {
  const seen = [cap.title?.text, cap.line.map((t) => t.text).join(' · ')].filter(Boolean).join(' ');
  const head = [alt.text, seen].filter(Boolean).join(' ');
  if (!cap.sr) return head;
  return seen ? head + cap.sr : [head, cap.sr].filter(Boolean).join(' ');
}
