// @ts-check
/**
 * 抽屉和大图共用（ARCHITECTURE.md 8.2）：外面的内容设成 inert、焦点只在里面循环、锁定滚动。
 * 滚动按计数锁定：两个同时打开也不冲突。
 */

let locks = 0;

export function lockScroll() {
  locks += 1;
  if (locks === 1) document.documentElement.classList.add('lock');
}

export function unlockScroll() {
  if (locks === 0) return;
  locks -= 1;
  if (locks === 0) document.documentElement.classList.remove('lock');
}

/**
 * 除了 keep 里的元素，页面上别的都设成 inert：从第一个元素往上到 body，每一层的兄弟都设。
 * 本来就 inert 的不动。返回一个函数，调用它就恢复。
 * @param {(Element | null)[]} keep 第一个是对话框本身，其余是要留着能点的（例如遮罩）
 * @returns {() => void}
 */
export function inertOutside(keep) {
  const kept = new Set(keep.filter(Boolean));
  /** @type {HTMLElement[]} */
  const changed = [];
  for (let el = keep[0]; el && el.parentElement && el !== document.body; el = el.parentElement) {
    for (const sib of el.parentElement.children) {
      if (sib === el || kept.has(sib) || !(sib instanceof HTMLElement) || sib.inert || sib.localName === 'script') continue;
      sib.inert = true;
      changed.push(sib);
    }
  }
  return () => {
    for (const el of changed) el.inert = false;
  };
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Tab 只在 box 里循环（在 keydown 里调用）。
 * @param {KeyboardEvent} e @param {Element} box
 */
export function trapTab(e, box) {
  const items = [...box.querySelectorAll(FOCUSABLE)].filter((el) => el instanceof HTMLElement && el.getClientRects().length > 0);
  if (items.length === 0) return;
  const first = /** @type {HTMLElement} */ (items[0]);
  const last = /** @type {HTMLElement} */ (items[items.length - 1]);
  const active = document.activeElement;
  const outside = !active || !box.contains(active);
  if (e.shiftKey && (active === first || outside)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (active === last || outside)) {
    e.preventDefault();
    first.focus();
  }
}
