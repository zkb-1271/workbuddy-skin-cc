/* 让 dsh 在主窗口优雅让位（幂等）：停掉 dsh 模块循环、摘掉 dsh CSS 与 DOM 标记，
   并把 wbds.skin.mode 写成 'native'，使 dsh daemon 的健康检查不会把 dsh 抢回来。
   不删 dsh 的缓存数据，方便之后切回。 */
try {
  localStorage.setItem('wbds.skin.mode', 'native');
  localStorage.setItem('wbcc.skin.mode', 'cc');
} catch (e) {}

const dshMods = [
  '__wbdsResize', '__wbdsHide', '__wbdsArchive', '__wbdsStatus', '__wbdsCredits',
  '__wbdsModeSync', '__wbdsTasks', '__wbdsSettings2', '__wbdsSwitch', '__wbdsImeSmooth',
  '__wbdsSmoothCaret',
];
for (const k of dshMods) {
  try { window[k]?.destroy?.(); } catch (e) { /* ignore */ }
  try { window[k] = null; } catch (e) {}
}

const dshIds = [
  'wb-dsh-skin', 'wbds-hide-style', 'wbds-control-style', 'wbds-style-row',
  'wbds-settings2', 'wbds-credits-widget', 'wbds-resize-handle', 'wbds-toast',
  'wbds-settings2-style',
];
for (const id of dshIds) document.getElementById(id)?.remove();

for (const sel of ['.wbds-tasks-more', '.wbds-row-state', '.wbds-arc', '.wbds-mode-root', '#wbds-credits-frame']) {
  document.querySelectorAll(sel).forEach(el => el.remove());
}

const dshAttrs = [
  'data-wbds-archived', 'data-wbds-status', 'data-wbds-hide', 'data-wbds-over', 'data-wbds-empty',
];
for (const a of dshAttrs) {
  document.querySelectorAll('[' + a + ']').forEach(el => el.removeAttribute(a));
}

document.querySelectorAll('.conversation-tasks-independent-block').forEach(b => {
  b.style.height = ''; b.style.overflow = '';
  const nr = b.querySelector('.conversation-show-more-row');
  if (nr) nr.style.display = '';
});

const root = document.documentElement;
root.style.removeProperty('--wbds-content-w');
root.style.removeProperty('--wbds-sidebar-w');
document.body?.classList.remove('wbds-resizing');
root.removeAttribute('data-wbskin');

return { stoodDown: true, dshAttr: root.getAttribute('data-wbskin'), wbdsMode: localStorage.getItem('wbds.skin.mode') };
