// @ts-check
/**
 * 手机上的左右滑动（DESIGN 3.3 首屏轮播、3.11 单张大图，规则一样）：横向超过 SWIPE_MIN 像素，
 * 而且横向距离大于竖向的 SWIPE_RATIO 倍，才算切换。轮播、大图、单张大图页共用；后两个还用这里的「普通点击」和「刚滑过」。
 */

export const SWIPE_MIN = 40;
export const SWIPE_RATIO = 1.5;

/** 这一下滑动算不算切换：-1 往前、1 往后、0 不算 @param {number} dx @param {number} dy @returns {-1 | 0 | 1} */
export function swipeStep(dx, dy) {
  if (Math.abs(dx) <= SWIPE_MIN || Math.abs(dx) <= Math.abs(dy) * SWIPE_RATIO) return 0;
  return dx < 0 ? 1 : -1;
}

/** 刚滑动过这么久以内的点击不算（DESIGN 3.11：滑完手指抬起时浏览器还会补一个点击） */
export const SWIPE_CLICK_MS = 450;

/** 普通的左键点击：没按 Ctrl、Cmd、Shift、Alt（按着的是要在新标签页、新窗口打开，不拦截） @param {MouseEvent} e */
export const plainClick = (e) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
