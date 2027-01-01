/* ============================================================
   CC 皮肤 · 会话行悬停归档（移植自 dsh skin/archive.js，交互与 API 完全一致）
   · 悬停会话行 → 右侧出现归档图标（原生的「更多」与时间位让给归档按钮，其它操作走原生右键菜单）
   · 点一下图标 → 变成陶红「确认」小药丸
   · 再点一下 → 真正归档（4 秒不点自动退回图标；点别处 / Esc 也会取消确认）
   · 「待确认」状态放在 DOM 外的 pending Map 里，抗 React 行重渲染

   ⚠️ 归档走应用官方会话桥 window.wb.conversations.archive(id)：
   同时写本地会话（sessions.status='archived'）和云端镜像。只写 localStorage
   的 genie-archived-session-ids 是老写法，手机端读云端永远删不掉。
   本地键只用于历史遗留迁移（与 dsh 共用同一迁移标记语义，成功后即从该键移除）。

   命名空间：仅 __wbcc* / wbcc-* / data-wbcc-*。
   仅在 <html data-wbcc> 存在时工作；切走 CC 或 destroy() 全部撤净。
   ============================================================ */
try { window.__wbccArchive?.destroy?.(); } catch (e) { console.warn('[wbcc] archive teardown failed', e); }

window.__wbccArchive = (() => {
  const KEY = 'genie-archived-session-ids';   // 老版本归档集合（只读/迁移后清除）
  const MIGRATED = 'wbcc.arcMigrated.v1';
  const ROW_SEL = '.conversation-item';
  const BTN_CLS = 'wbcc-arc';
  const CONFIRM_MS = 4000;
  const HIDE_MS = 8000;   // 归档后先自己藏住，等原生拉列表移除；到期自动解除，防取消归档后还被藏

  /* 原生「归档」菜单项同款 16×16 filled 图标 */
  const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><path transform="translate(1, 1.5)" d="M10.25 0C10.9467 0 11.2952 0 11.585 0.0576C12.775 0.2943 13.7057 1.225 13.9424 2.415C14 2.7048 14 3.0533 14 3.75C14 3.9823 13.9997 4.0987 13.9805 4.1953L13.9404 4.3398C13.8227 4.6658 13.5422 4.9114 13.1953 4.9805L13.0234 4.998L12.75 5L2.2002 5L2.2002 7C2.2002 8.4479 2.2023 9.4135 2.2988 10.1318C2.3908 10.8155 2.5484 11.0932 2.7275 11.2725C2.9068 11.4516 3.1844 11.6083 3.8682 11.7002C4.5866 11.7968 5.5519 11.7998 7 11.7998C8.4481 11.7998 9.4134 11.7968 10.1318 11.7002C10.8156 11.6083 11.0932 11.4516 11.2725 11.2725C11.4516 11.0932 11.6092 10.8155 11.7012 10.1318C11.7977 9.4135 11.7998 8.4479 11.7998 7L11.7998 6.1992L13 6.1992L13 7L12.998 7.9961C12.986 10.1734 12.8898 11.3523 12.1211 12.1211C11.2424 12.9997 9.8283 13 7 13L6.0039 12.998C3.9817 12.9869 2.8209 12.9031 2.0498 12.2754L1.8789 12.1211C1.1102 11.3523 1.014 10.1734 1.002 7.9961L1 7L1 4.9971C0.9179 4.9949 0.8582 4.9911 0.8047 4.9805C0.4578 4.9114 0.1773 4.6658 0.0596 4.3398L0.0195 4.1953C0.0003 4.0987 0 3.9823 0 3.75C0 3.2271 0.0001 2.9004 0.0244 2.6475L0.0576 2.415C0.2795 1.2995 1.1109 0.4121 2.1943 0.1104L2.415 0.0576C2.5599 0.0288 2.7194 0.014 2.9297 0.0068L3.75 0L10.25 0ZM9 7.5996L5 7.5996L5 6.4004L9 6.4004L9 7.5996ZM3.75 1.2002C2.9955 1.2002 2.7931 1.2056 2.6484 1.2344C1.9347 1.3765 1.3765 1.9347 1.2344 2.6484C1.2056 2.7931 1.2002 2.9955 1.2002 3.75C1.2002 3.7677 1.2002 3.7842 1.2002 3.7998L12.7998 3.7998C12.7998 3.7842 12.7998 3.7677 12.7998 3.75C12.7998 2.9955 12.7944 2.7931 12.7656 2.6484C12.6235 1.9347 12.0653 1.3765 11.3516 1.2344C11.2069 1.2056 11.0045 1.2002 10.25 1.2002L3.75 1.2002Z"/></svg>`;

  const pending = new Map();   // conversationId → 确认态到期时间戳
  const hiding = new Map();    // conversationId → 归档补帧隐藏到期时间戳
  const stats = { rows: 0, buttons: 0, archived: 0, lastArchive: null, lastError: null, migrated: 0 };
  let destroyed = false;

  const readSet = () => {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? new Set(JSON.parse(raw)) : new Set();
    } catch {
      return new Set();
    }
  };
  const writeSet = (set) => {
    try { localStorage.setItem(KEY, JSON.stringify([...set])); return true; } catch { return false; }
  };
  const dropLegacy = (id) => {
    const set = readSet();
    if (set.delete(id)) writeSet(set);
  };

  const sdk = () => (window.wb && window.wb.conversations) || null;

  const archiveNative = async (id) => {
    const api = sdk();
    if (!api || typeof api.archive !== 'function') return { ok: false, reason: 'no-sdk' };
    try {
      await api.archive(id);
      return { ok: true };
    } catch (e) {
      return { ok: false, reason: String((e && e.message) || e) };
    }
  };

  const toast = (text) => {
    document.getElementById('wbcc-archive-toast')?.remove();
    const el = document.createElement('div');
    el.id = 'wbcc-archive-toast';
    el.setAttribute('role', 'status');
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  };

  const toIcon = (btn) => {
    btn.classList.remove('wbcc-arc--confirm');
    btn.removeAttribute('data-state');
    btn.innerHTML = ICON;
    btn.title = '归档（再点一次确认）';
    btn.setAttribute('aria-label', '归档');
  };

  const toConfirm = (btn) => {
    btn.classList.add('wbcc-arc--confirm');
    btn.textContent = '确认';
    btn.title = '确认归档';
    btn.setAttribute('aria-label', '确认归档');
  };

  const findBtn = (id) =>
    document.querySelector(`.conversation-item[data-conversation-id="${id}"] .${BTN_CLS}`);

  const archiveRow = async (row) => {
    const id = row.getAttribute('data-conversation-id');
    if (!id) return;
    pending.delete(id);

    const btn = row.querySelector('.' + BTN_CLS);
    if (btn) toIcon(btn);

    hiding.set(id, Date.now() + HIDE_MS);
    row.setAttribute('data-wbcc-archived', '1');
    stats.lastArchive = id;

    const res = await archiveNative(id);
    if (res.ok) {
      dropLegacy(id);
      stats.lastError = null;
      stats.archived++;
      return;
    }
    if (res.reason === 'no-sdk') {
      const set = readSet();
      set.add(id);
      writeSet(set);
      stats.archived = set.size;
      return;
    }
    hiding.delete(id);
    row.removeAttribute('data-wbcc-archived');
    stats.lastError = res.reason;
    toast('归档失败：' + res.reason.slice(0, 60));
    console.warn('[wbcc] archive failed', id, res.reason);
  };

  /* 一次性迁移：把历史「只写 localStorage」的假归档补成真归档（跳过当前打开会话） */
  const migrateLegacy = async () => {
    if (!sdk() || destroyed) return;
    if (localStorage.getItem(MIGRATED)) return;
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const ids = [...readSet()].filter((id) => uuid.test(id));
    const active = (window.wb.conversations.currentId || '').trim();
    let done = 0, failed = 0;
    for (const id of ids) {
      if (id === active) { dropLegacy(id); continue; }
      hiding.set(id, Date.now() + HIDE_MS);
      const r = await archiveNative(id);
      if (r.ok) { dropLegacy(id); done++; }
      else { hiding.delete(id); failed++; }
    }
    localStorage.setItem(MIGRATED, JSON.stringify({ done, failed, at: Date.now() }));
    stats.migrated = done;
  };

  const onBtnClick = (e, row, btn) => {
    // 阻止冒泡到会话卡片（否则会顺带切换会话）
    e.preventDefault();
    e.stopPropagation();

    const id = row.getAttribute('data-conversation-id') || '';
    const until = pending.get(id);
    if (until && until > Date.now()) {
      archiveRow(row);
      return;
    }
    pending.set(id, Date.now() + CONFIRM_MS);
    toConfirm(btn);
    setTimeout(() => {
      const t = pending.get(id);
      if (t && t <= Date.now()) {
        pending.delete(id);
        const cur = findBtn(id);
        if (cur) toIcon(cur);
      }
    }, CONFIRM_MS + 30);
  };

  const attach = (row) => {
    const id = row.getAttribute('data-conversation-id') || '';
    let btn = row.querySelector(':scope > .' + BTN_CLS);
    if (btn && !btn.__wbccOwned) {
      btn.remove();
      btn = null;
    }
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = BTN_CLS;
      toIcon(btn);
      btn.addEventListener('click', (e) => onBtnClick(e, row, btn));
      ['pointerdown', 'mousedown', 'pointerup', 'mouseup'].forEach((t) =>
        btn.addEventListener(t, (e) => e.stopPropagation())
      );
      btn.__wbccOwned = true;
      row.appendChild(btn);
    }
    const until = pending.get(id);
    if (until && until > Date.now()) {
      if (!btn.classList.contains('wbcc-arc--confirm')) toConfirm(btn);
    } else if (btn.classList.contains('wbcc-arc--confirm')) {
      toIcon(btn);
    }
  };

  /* 分组下会话全部被归档后，把空分组外壳一并收起（原生只藏行、留组头） */
  const syncEmptySpaces = () => {
    const groups = document.querySelector('.conversation-section.conversation-section-groups') || document.querySelector('.conversation-section-groups');
    if (!groups) return;
    const secs = [...groups.querySelectorAll('.collapsible-section')];
    if (!secs.length) return;
    let hidden = 0;
    for (const sec of secs) {
      const items = [...sec.querySelectorAll('.conversation-item')];
      const shown = items.filter((el) => !el.hasAttribute('data-wbcc-archived'));
      const empty = items.length > 0 && shown.length === 0;
      if (empty) { sec.setAttribute('data-wbcc-empty', '1'); hidden++; }
      else sec.removeAttribute('data-wbcc-empty');
    }
    const label = groups.querySelector(':scope > .conversation-section-label .conversation-section-label-text')
      || groups.querySelector('.conversation-section-label-text');
    if (label) {
      const tn = [...label.childNodes].find((n) => n.nodeType === 3 && /\d/.test(n.textContent));
      if (tn) {
        const want = tn.textContent.replace(/\(\d+\)/, '(' + (secs.length - hidden) + ')');
        if (tn.nodeValue !== want) tn.nodeValue = want;
      }
    }
  };

  let running = false;
  const pass = () => {
    if (running || destroyed) return stats;
    running = true;
    try {
      const on = document.documentElement.hasAttribute('data-wbcc');
      const rows = [...document.querySelectorAll(ROW_SEL)];
      stats.rows = rows.length;

      if (!on) {
        document.getElementById('wbcc-archive-toast')?.remove();
        document.querySelectorAll('.' + BTN_CLS).forEach((b) => b.remove());
        rows.forEach((r) => r.removeAttribute('data-wbcc-archived'));
        document.querySelectorAll('[data-wbcc-empty]').forEach((el) => el.removeAttribute('data-wbcc-empty'));
        pending.clear();
        stats.buttons = 0;
        return stats;
      }

      const legacy = readSet();
      const now = Date.now();
      for (const row of rows) {
        const id = row.getAttribute('data-conversation-id');
        const hold = id ? hiding.get(id) : 0;
        if (id && hold && hold <= now) hiding.delete(id);
        const isArchived = !!id && (legacy.has(id) || (hold && hold > now));
        if (isArchived) row.setAttribute('data-wbcc-archived', '1');
        else row.removeAttribute('data-wbcc-archived');
        attach(row);
      }
      stats.buttons = document.querySelectorAll('.' + BTN_CLS).length;
      syncEmptySpaces();
      return stats;
    } finally {
      running = false;
    }
  };

  const cancelAll = () => {
    if (!pending.size) return;
    const ids = [...pending.keys()];
    pending.clear();
    for (const id of ids) {
      const btn = findBtn(id);
      if (btn) toIcon(btn);
    }
  };
  const onDocClick = (e) => {
    if (!e.target || !e.target.closest || !e.target.closest('.' + BTN_CLS)) cancelAll();
  };
  const onDocKey = (e) => {
    if (e.key === 'Escape') cancelAll();
  };
  document.addEventListener('click', onDocClick, true);
  document.addEventListener('keydown', onDocKey);
  /* 不监听 scroll：消息区自动滚动会误把刚点出的确认态取消（dsh 实测坑） */

  let queued = false;
  const inSidebarScope = (n) => {
    const el = n && n.nodeType === 1 ? n : (n && n.parentElement);
    return !!(el && el.closest && el.closest('.conversation-list, .layout-window-frame__nav'));
  };
  const runPass = () => { queued = false; if (!destroyed) pass(); };
  const obs = new MutationObserver((records) => {
    if (queued || destroyed) return;
    /* 只响应侧栏节点变动；输入框打字产生的 DOM 变动与侧栏无关，直接忽略（IME 打字丝滑关键） */
    if (records && records.length && !records.some((r) => inSidebarScope(r.target) || Array.from(r.addedNodes || []).some(inSidebarScope))) return;
    if (window.__wbccImeSmooth?.defer(runPass)) return;
    queued = true;
    requestAnimationFrame(runPass);
  });
  obs.observe(document.body, { childList: true, subtree: true });

  let rootObs = null;
  try {
    rootObs = new MutationObserver(() => pass());
    rootObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-wbcc'] });
  } catch (e) { /* ignore */ }

  pass();
  migrateLegacy();

  const destroy = () => {
    destroyed = true;
    try { obs.disconnect(); } catch (e) {}
    try { rootObs?.disconnect(); } catch (e) {}
    document.removeEventListener('click', onDocClick, true);
    document.removeEventListener('keydown', onDocKey);
    document.getElementById('wbcc-archive-toast')?.remove();
    document.querySelectorAll('.' + BTN_CLS).forEach((b) => b.remove());
    document.querySelectorAll(ROW_SEL).forEach((r) => r.removeAttribute('data-wbcc-archived'));
    document.querySelectorAll('[data-wbcc-empty]').forEach((el) => el.removeAttribute('data-wbcc-empty'));
    pending.clear();
    hiding.clear();
  };

  return {
    pass,
    cancelAll,
    destroy,
    stats: () => ({ ...stats, pending: [...pending.keys()] }),
  };
})();
