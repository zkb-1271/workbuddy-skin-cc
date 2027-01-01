/**
 * WorkBuddy · CC 皮肤 —— 原生设置「外观 → 全部主题」里的 CC 主题卡
 *
 * 这是「切回原生后还能一键切回 CC」的兜底入口（原生设置窗口不注入 main.css，
 * 所以本卡样式必须完全自带，绝不能挂 :root[data-wbcc] 前缀）。
 *
 * 跨窗口同步：设置窗口与主窗口同源（file:// 同一 index.html），共享 localStorage。
 * 点 CC 卡 → 写 wbcc.skin.mode='cc' + wbds.skin.mode='native' + 广播 wbcc.mode.ping。
 * 点其它卡（原生卡或 dsh 卡）→ 写 wbcc.skin.mode='native'，CC 在主窗口让位。
 */
try { window.__wbccSwitch?.destroy?.(); } catch (e) { console.warn('[wbcc] teardown failed', e); }

window.__wbccSwitch = (() => {
  const KEY_CC = 'wbcc.skin.mode';
  const KEY_DSH = 'wbds.skin.mode';
  const PING = 'wbcc.mode.ping';
  const CELL_ID = 'wbcc-theme-cell';
  const STYLE_ID = 'wbcc-theme-style';
  const GRID_SEL = '.appearance-card-grid';

  const COVER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200" viewBox="0 0 320 200">
<rect width="320" height="200" fill="#f7f5f0"/>
<rect x="0" y="0" width="86" height="200" fill="#f0ede6"/>
<rect x="12" y="18" width="52" height="7" rx="3.5" fill="#d9d4c8"/>
<rect x="12" y="34" width="62" height="7" rx="3.5" fill="#e1ddd3"/>
<rect x="12" y="50" width="46" height="7" rx="3.5" fill="#e1ddd3"/>
<circle cx="22" cy="176" r="7" fill="#d97757"/>
<rect x="36" y="172" width="34" height="6" rx="3" fill="#d9d4c8"/>
<rect x="104" y="28" width="120" height="10" rx="5" fill="#2b2925"/>
<rect x="104" y="48" width="168" height="7" rx="3.5" fill="#dedad0"/>
<rect x="104" y="63" width="150" height="7" rx="3.5" fill="#e6e2d9"/>
<rect x="104" y="120" width="196" height="46" rx="12" fill="#faf9f6" stroke="#e2ded5"/>
<rect x="118" y="139" width="90" height="7" rx="3.5" fill="#d9d4c8"/>
<circle cx="280" cy="143" r="7" fill="#d97757"/>
</svg>`;

  const CONTROL_CSS = `
  #${CELL_ID} { display: flex; flex-direction: column; align-items: center; gap: 8px; }
  #${CELL_ID} button.wbcc-theme-card {
    background-color: #f7f5f0;
    background-size: cover;
    background-position: center;
    border: 1px solid rgba(31, 30, 27, 0.10);
  }
  #${CELL_ID} button.wbcc-theme-card[aria-pressed="true"] {
    box-shadow: 0 0 0 2px #1f1e1b;
    border-color: transparent;
  }
  #${CELL_ID} .appearance-card__name { font-weight: 500; }
  `;

  const readCcMode = () => { try { return localStorage.getItem(KEY_CC) || 'cc'; } catch { return 'cc'; } };

  const paint = () => {
    const active = readCcMode() === 'cc';
    const card = document.querySelector(`#${CELL_ID} button.wbcc-theme-card`);
    if (card) card.setAttribute('aria-pressed', String(active));
  };

  const setMode = (mode) => {
    try {
      localStorage.setItem(KEY_CC, mode);
      if (mode === 'cc') localStorage.setItem(KEY_DSH, 'native');
      localStorage.setItem(PING, JSON.stringify({ mode, ts: Date.now() }));
    } catch { /* ignore */ }
    paint();
  };

  const onGridClick = (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    const card = t.closest('button.appearance-card');
    if (!card || card.classList.contains('wbcc-theme-card')) return;
    // 原生卡或 dsh 的 #wbds-theme-cell 卡片都视为「离开 CC」
    setMode('native');
  };

  const build = () => {
    const cell = document.createElement('div');
    cell.className = 'appearance-card-cell';
    cell.id = CELL_ID;
    cell.innerHTML = `
      <button type="button" class="appearance-card wbcc-theme-card" aria-pressed="false"
              style="background-image:url('data:image/svg+xml;charset=utf-8,${encodeURIComponent(COVER_SVG)}')"></button>
      <span class="appearance-card__name">CC</span>
    `;
    cell.querySelector('button').addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      setMode('cc');
    });
    return cell;
  };

  const ensure = () => {
    let st = document.getElementById(STYLE_ID);
    if (!st) { st = document.createElement('style'); st.id = STYLE_ID; document.head.appendChild(st); }
    if (st.textContent !== CONTROL_CSS) st.textContent = CONTROL_CSS;

    const grid = document.querySelector(GRID_SEL);
    if (!grid) return false;
    grid.removeEventListener('click', onGridClick);
    grid.addEventListener('click', onGridClick);

    const existing = document.getElementById(CELL_ID);
    if (existing && existing.parentElement === grid) { paint(); return true; }
    if (existing) existing.remove();

    const cell = build();
    // 优先放在 dsh 主题卡之后；没有则放在「敬请期待」占位卡之前或末尾
    const dshCell = document.getElementById('wbds-theme-cell');
    const placeholder = [...grid.querySelectorAll('.appearance-card-cell')].find(c => /敬请期待/.test(c.textContent || ''));
    if (dshCell && dshCell.parentElement === grid) dshCell.after(cell);
    else if (placeholder) grid.insertBefore(cell, placeholder);
    else grid.appendChild(cell);
    paint();
    return true;
  };

  ensure();
  const observer = new MutationObserver(() => ensure());
  observer.observe(document.body, { childList: true, subtree: true });
  const timer = setInterval(() => { if (!document.getElementById(CELL_ID)) ensure(); }, 1200);

  return {
    setMode,
    destroy() {
      observer.disconnect();
      clearInterval(timer);
      document.querySelectorAll(GRID_SEL).forEach(g => g.removeEventListener('click', onGridClick));
      document.getElementById(CELL_ID)?.remove();
      document.getElementById(STYLE_ID)?.remove();
    },
  };
})();
