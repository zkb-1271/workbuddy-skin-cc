/**
 * WorkBuddy · CC 皮肤 · 侧栏积分条（总积分 / 今日消耗）
 *
 * 数据链路：页面内直接调 window.wb.http.post（应用主进程鉴权桥，token 自动续期）。
 *   - 总积分：/billing/meter/get-user-resource-summary → data.TotalCredits
 *   - 今日：  /billing/meter/get-user-request-usage（按天分页累加 credit）
 * 渲染：绝对值定位在侧栏底部用户行上方；点「总积分 / 今日」静默刷新，失败保留旧值、不弹提示。
 * 与 dsh 互斥：只在 <html data-wbcc> 存在时显示；切到 dsh / 原生时自动隐藏。
 * 幂等：重复注入先 destroy（数据缓存不丢）。
 * 命名空间：wbcc-* / __wbcc* / window.__wbccCredits。
 */
try { window.__wbccCredits?.destroy?.(); } catch (e) { console.warn('[wbcc] teardown failed', e); }

window.__wbccCredits = (() => {
  const WIDGET_ID = 'wbcc-credits';
  const CACHE_KEY = 'wbcc.credits.cache';

  const fmt = (v) => {
    if (v === null || v === undefined || isNaN(v)) return '—';
    return String(Math.round(v * 10) / 10);
  };

  let inFlight = false;
  let lastAttempt = 0;

  const refreshNow = async () => {
    if (inFlight) return;
    if (!window.wb || !window.wb.http || !window.wb.http.post) return;
    inFlight = true;
    lastAttempt = Date.now();
    try {
      const post = (u, b) => window.wb.http.post(u, b);
      const d = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const day = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
      const s = await post('/billing/meter/get-user-resource-summary', {});
      const data = (s && s.data) || {};
      const total = data.TotalCredits === undefined || data.TotalCredits === null
        ? null : parseFloat(data.TotalCredits);

      let today = null;
      let rowsOut = [];
      try {
        const pageSize = 500;
        let page = 1, sum = 0, totalRows = 0;
        for (let guard = 0; guard < 5; guard++) {
          const r = await post('/billing/meter/get-user-request-usage',
            { startTime: day + ' 00:00:00', endTime: day + ' 23:59:59', pageNum: page, pageSize });
          const rows = (r.data && r.data.data) || [];
          totalRows = (r.data && r.data.total) || 0;
          for (const row of rows) {
            if (String(row.requestTime || '').startsWith(day)) {
              const cr = parseFloat(row.credit || 0);
              sum += cr;
              if (rowsOut.length < 40) {
                rowsOut.push({ t: row.requestTime || '', cr: Math.round(cr * 100) / 100, m: row.model || '', c: row.client || '' });
              }
            }
          }
          if (rows.length === 0 || page * pageSize >= totalRows) break;
          page++;
        }
        today = Math.round(sum * 100) / 100;
      } catch (e) { today = null; }

      if (total !== null || today !== null) {
        const payload = { total, today, rows: rowsOut, ts: Date.now() };
        window.__wbccCreditsData = payload;
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(payload)); } catch (e) {}
      }
    } catch (e) {
      /* 静默失败：保持原数字不变，不弹任何提示 */
    } finally {
      inFlight = false;
      render();
    }
  };

  const ensureWidget = () => {
    let w = document.getElementById(WIDGET_ID);
    if (w && w.isConnected) return w;
    /* 挂在 .conversation-list 的 flex 流里（footer 位置，插在 footer 前）：
       content 是 flex:1 + 内部滚动，积分条作为普通 flex 子项占真实布局位置，不覆盖列表。 */
    const footer = document.querySelector('.conversation-sidebar .conversation-list-footer');
    const host = (footer && footer.parentElement) || document.querySelector('.conversation-list');
    if (!host) return null;
    w = document.createElement('div');
    w.id = WIDGET_ID;
    w.innerHTML =
      '<button class="wbcc-c-set" type="button" aria-label="打开 CC 设置">设置</button>' +
      '<button class="wbcc-c-group" type="button"><span class="wbcc-c-label">总积分</span>' +
      '<span class="wbcc-c-num" data-c="total">—</span></button>' +
      '<span class="wbcc-c-sep" aria-hidden="true"></span>' +
      '<button class="wbcc-c-group" type="button"><span class="wbcc-c-label">今日</span>' +
      '<span class="wbcc-c-num" data-c="today">—</span></button>';
    w.querySelectorAll('.wbcc-c-group').forEach((g) => {
      g.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        refreshNow();
      });
    });
    /* 「设置」入口 → 自建设置页（替代 dsh 的积分条头像入口） */
    w.querySelector('.wbcc-c-set')?.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      window.__wbccSettings?.open?.();
    });
    if (footer && footer.parentElement === host) host.insertBefore(w, footer);
    else host.appendChild(w);
    return w;
  };

  const render = () => {
    const w = ensureWidget();
    if (!w) return;
    /* 切到 dsh / 原生（data-wbcc 摘掉）时必须主动藏：否则裸文字会露在侧栏底部 */
    const skinOn = document.documentElement.hasAttribute('data-wbcc');
    const visible = skinOn && localStorage.getItem('wbcc.credits.visible') !== '0';
    const nextDisplay = visible ? '' : 'none';
    if (w.style.display !== nextDisplay) w.style.display = nextDisplay;
    if (!skinOn) return;

    let d = window.__wbccCreditsData;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch { d = null; } }
    if (!d) {
      try { d = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch { d = null; }
    }
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch { d = null; } }
    if (!d || d.err) return;
    const t = w.querySelector('[data-c="total"]');
    const dayEl = w.querySelector('[data-c="today"]');
    const total = fmt(d.total);
    const today = d.today === null || d.today === undefined ? '—' : fmt(d.today);
    if (t && t.textContent !== total) t.textContent = total;
    if (dayEl && dayEl.textContent !== today) dayEl.textContent = today;
  };

  /* 自动刷新（2027-01-02 用户：「这个积分进度不会左下角自动更新」）：
     - 页面可见时每 30s 静默刷新一次（总积分 + 今日）；
     - 窗口重新聚焦 / 切回本页时，若距上次请求超过 15s 立刻补一次；
     - 1.5s 的 tick 顺带看最后一条「已消耗」字样是否变化（一轮回复刚结束），
       变了 2.5s 后刷一次、8s 后再补一次，防服务端聚合延迟；首次只记基线不触发。 */
  const AUTO_MS = 30000;
  const autoRefresh = (minGap = 6000) => {
    if (inFlight) return;
    if (!document.documentElement.hasAttribute('data-wbcc')) return;
    if (localStorage.getItem('wbcc.credits.visible') === '0') return;
    if (document.visibilityState !== 'visible') return;
    if (Date.now() - lastAttempt < minGap) return;
    refreshNow();
  };
  let usageSig = '';
  let usageTimer = 0;
  let usageFollow = 0;
  const scheduleUsageRefresh = () => {
    clearTimeout(usageTimer);
    clearTimeout(usageFollow);
    usageTimer = setTimeout(() => {
      autoRefresh(0);
      usageFollow = setTimeout(() => autoRefresh(0), 8000);
    }, 2500);
  };
  const currentUsageSig = () => {
    const els = document.querySelectorAll('.cb-credit-usage-text');
    return els.length ? (els[els.length - 1].textContent || '') : '';
  };
  const tick = () => {
    render();
    if (!document.documentElement.hasAttribute('data-wbcc')) return;
    const sig = currentUsageSig();
    if (sig !== usageSig) {
      const baseline = !usageSig;
      usageSig = sig;
      if (!baseline && sig) scheduleUsageRefresh();
    }
  };

  const timer = setInterval(tick, 1500);
  const autoTimer = setInterval(() => autoRefresh(AUTO_MS - 4000), AUTO_MS);
  const onVisible = () => { if (document.visibilityState === 'visible') autoRefresh(15000); };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('focus', onVisible);
  tick();

  /* React 重渲染可能把节点挤掉：监听侧栏子节点变化，掉了立刻补回 */
  let mo = null;
  try {
    const root = document.querySelector('.conversation-sidebar');
    if (root) {
      mo = new MutationObserver(() => { if (!document.getElementById(WIDGET_ID)?.isConnected) render(); });
      mo.observe(root, { childList: true, subtree: true });
    }
  } catch (e) {}

  /* 冷启动：有缓存先显示缓存；缓存超过 5 分钟或没有缓存时静默拉一次 */
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch (e) { cached = null; }
  if (!cached || !cached.ts || Date.now() - cached.ts > 5 * 60 * 1000) {
    setTimeout(() => { if (document.documentElement.hasAttribute('data-wbcc')) refreshNow(); }, 800);
  }

  return {
    refresh: refreshNow,
    render,
    destroy() {
      clearInterval(timer);
      clearInterval(autoTimer);
      clearTimeout(usageTimer);
      clearTimeout(usageFollow);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      mo?.disconnect();
      document.getElementById(WIDGET_ID)?.remove();
    },
  };
})();
