// @ts-check
/**
 * 单张大图的说明比预留的高度（--capH）高时，照片跟着缩小，说明不压到手机底部的提示（DESIGN 3.11）。
 * 大图（lightbox.js）和单张大图页（photo-page.js）共用。量一下说明的实际高度，超过就把 --capH 设成它，最多量几次。
 */

/** 最多量几次（DESIGN 3.11） */
export const FIT_PASSES = 3;

/** @param {HTMLElement} box 带 --capH 的那一层 @param {HTMLElement} cap 说明 */
export function fitCaption(box, cap) {
  box.style.removeProperty('--capH');
  for (let n = 0; n < FIT_PASSES; n++) {
    const need = Math.ceil(cap.getBoundingClientRect().height);
    if (need <= parseFloat(getComputedStyle(box).getPropertyValue('--capH'))) break;
    box.style.setProperty('--capH', `${need}px`);
  }
}
