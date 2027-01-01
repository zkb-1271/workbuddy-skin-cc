/**
 * WorkBuddy · CC 皮肤 · 正文宽度可拖拽（沿用 dsh resize.js 经验，wbcc 命名空间）
 *
 * 原生 `.cr-message-list__content` 是 React 写死的内联 max-width，只能 CSS 变量 + !important 接管。
 * 手柄放在正文右边缘，拖 dx → 宽度 +2dx；双击复位 800px；宽度存 localStorage['wbcc.content.width']。
 * 只约束 max-width，不按可用宽度 clamp 后存盘（右侧面板打开时可用宽度减半会污染存档）。
 */
try { window.__wbccResize?.destroy?.(); } catch (e) { console.warn('[wbcc] teardown failed', e); }

window.__wbccResize = (() => {
  const KEY = 'wbcc.content.width';
  const HANDLE_ID = 'wbcc-resize-handle';
  const DEFAULT = 800;
  const MIN = 520;
  const MAX = 1400;

  const root = document.documentElement;

  /* 单实例护栏：重注入时旧实例的 rAF 循环立刻失效（dsh 曾因叠加循环掉到 2fps） */
  window.__wbccResizeGen = (window.__wbccResizeGen || 0) + 1;
  const GEN = window.__wbccResizeGen;
  const alive = () => window.__wbccResizeGen === GEN;

  const readWidth = () => {
    const v = parseInt(localStorage.getItem(KEY) || '', 10);
    return Number.isFinite(v) ? v : DEFAULT;
  };

  const apply = (w, persist = true) => {
    const clamped = Math.min(MAX, Math.max(MIN, Math.round(w)));
    root.style.setProperty('--wbcc-content-w', clamped + 'px');
    if (persist) { try { localStorage.setItem(KEY, String(clamped)); } catch (e) {} }
    const h = document.getElementById(HANDLE_ID);
    if (h) h.dataset.width = String(clamped);
    return clamped;
  };

  let handleEl = null;
  const ensureHandle = () => {
    if (handleEl && handleEl.isConnected) return handleEl;
    const h = document.createElement('div');
    h.id = HANDLE_ID;
    h.innerHTML = '<span class="wbcc-grip"></span>';
    document.body.appendChild(h);

    let dragging = false;
    let startX = 0;
    let startW = 0;

    h.addEventListener('pointerdown', (e) => {
      dragging = true;
      startX = e.clientX;
      startW = readWidth();
      try { h.setPointerCapture(e.pointerId); } catch (err) {}
      document.body.classList.add('wbcc-resizing');
      e.preventDefault();
    });

    h.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      apply(startW + (e.clientX - startX) * 2);
    });

    const end = (e) => {
      if (!dragging) return;
      dragging = false;
      document.body.classList.remove('wbcc-resizing');
      try { h.releasePointerCapture(e.pointerId); } catch (err) {}
    };
    h.addEventListener('pointerup', end);
    h.addEventListener('pointercancel', end);

    h.addEventListener('dblclick', () => apply(DEFAULT));
    handleEl = h;
    return h;
  };

  let lastKey = '';
  let rafId = 0;
  const schedule = () => {
    if (rafId || !alive()) return;
    rafId = requestAnimationFrame(() => { rafId = 0; follow(); });
  };

  const panelOpen = () => {
    for (const sel of ['.detail-panel', '.detail-panel-container', '.artifacts-workbench-panel', '.browser-workbench']) {
      const el = document.querySelector(sel);
      if (el && el.getBoundingClientRect().width > 0) return true;
    }
    const sash = document.querySelector('.layout-resize-handle--left');
    return !!sash && sash.getBoundingClientRect().width > 0;
  };

  const follow = () => {
    if (!alive()) return;
    const h = ensureHandle();
    const content = document.querySelector('.cr-message-list__content');

    /* 切原生 / 没在会话页时收起：否则会在页面上留一条看不见的竖条挡点击 */
    const on = root.hasAttribute('data-wbcc') && !!content;
    if (!on || panelOpen()) {
      if (h.style.display !== 'none') h.style.display = 'none';
      schedule();
      return;
    }
    const r = content.getBoundingClientRect();
    const key = `${Math.round(r.right)}-${Math.round(r.top)}-${Math.round(r.height)}`;
    if (r.width > 0 && key !== lastKey) {
      lastKey = key;
      h.style.display = '';
      h.style.left = Math.round(r.right) - 4 + 'px';
      h.style.top = Math.round(r.top) + 'px';
      h.style.height = Math.round(r.height) + 'px';
    }
    schedule();
  };

  const initial = apply(readWidth(), false);
  schedule();
  /* 窗口在后台时 rAF 会被暂停，定时器兜底保持手柄位置正确 */
  const timer = setInterval(() => {
    if (alive() && document.visibilityState !== 'visible') follow();
  }, 800);

  return {
    width: initial,
    set: (w) => apply(w, true),
    reset: () => apply(DEFAULT, true),
    destroy() {
      window.__wbccResizeGen += 1;
      cancelAnimationFrame(rafId);
      rafId = 0;
      clearInterval(timer);
      document.body.classList.remove('wbcc-resizing');
      document.getElementById(HANDLE_ID)?.remove();
      handleEl = null;
      root.style.removeProperty('--wbcc-content-w');
    },
  };
})();
