// @ts-check
/**
 * 跨页过渡的开关（DESIGN 3.16，ARCHITECTURE.md 6.5）。只写在这里：
 * CarryRuntime.astro 把它内联进每页 <head>，放在任何外部样式之前；verify-dist 核对每页都有、位置对，构建出来的样式文件里没有第二份。
 * 不能写进 global.css：新页面认这个开关时，外部样式可能还没到，浏览器就放弃过渡
 *（质检 M1 问题 1：「ViewTransition opt-in disabled」；慢网、不用缓存时每次都这样）。
 */
export const VIEW_TRANSITION_OPT_IN = '@view-transition{navigation:auto}';
