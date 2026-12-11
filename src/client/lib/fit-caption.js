// @ts-check
/**
 * 单张大图的说明比预留的高度（--capH）高时，照片跟着缩小，说明不压到手机底部的提示（DESIGN 3.11）。
 * 大图（lightbox.js）和单张大图页（photo-page.js）共用。量一下说明的实际高度，超过就把 --capH 设成它，最多量几次。
 * 手机横屏时不量（样式里 --capFit: 0，见 lightbox.css）。
 * 量的是不缩放时的高度：大图刚打开时照片和说明还在从 .985 放大的动画里（lightbox.css 的 .lb-fig），
 * getBoundingClientRect() 量到的是缩小后的，要除掉这一层缩放（质检 M3 供参考 5）。
 */

/** 最多量几次（DESIGN 3.11） */
export const FIT_PASSES = 3;

/**
 * 这个元素和它外面各层纵向一共缩放了多少（动画进行到一半时是当时的值，和 getBoundingClientRect() 一致）
 * @param {Element} el
 */
function scaleY(el) {
  let s = 1;
  for (let e = /** @type {Element | null} */ (el); e; e = e.parentElement) {
    const t = getComputedStyle(e).transform;
    if (t && t !== 'none') s *= new DOMMatrixReadOnly(t).d;
  }
  return s;
}

/** @param {HTMLElement} box 带 --capH 的那一层 @param {HTMLElement} cap 说明 */
export function fitCaption(box, cap) {
  box.style.removeProperty('--capH');
  // 手机横屏时 --capH 固定（只留标题那一行，其余往上滑），不量（DESIGN 3.11「手机横屏」）。条件只写在样式里：那时 --capFit 是 0
  if (getComputedStyle(box).getPropertyValue('--capFit').trim() === '0') return;
  for (let n = 0; n < FIT_PASSES; n++) {
    // 除法会带一点误差（114.4 × .985 ÷ .985 = 114.40000001），先取到 0.01px 再往上取整
    const need = Math.ceil(Math.round((cap.getBoundingClientRect().height / scaleY(cap)) * 100) / 100);
    if (need <= parseFloat(getComputedStyle(box).getPropertyValue('--capH'))) break;
    box.style.setProperty('--capH', `${need}px`);
  }
}
