/**
 * CC · 工作状态可见性（解决 2027-01-01 16:29 用户反馈「现在这个显示工作状态有点过分折叠了吧，我都无法知道他的工作状态」）
 *
 * 原生在回复处理中会把所有过程步骤折叠成一行摘要（「运行命令」「运行校验、查看文件：AGENTS.md」），
 * 折叠状态下只有 12px 一行字，用户看不到当前到底在执行什么命令/思考/输出。
 *
 * 做法：只在 .cr-agent--processing（正在处理）的回复里，自动展开**最新一条**过程步骤
 * （.cr-collapse--compact-process），展示其详情（深度思考 / bash 命令 / 输出，CSS 限高 220px 可滚）；
 * 有新步骤出现时自动把上一条收回去，始终只保留当前这一条可见。
 * 用户手动点过某行后，该行永不再被脚本改动（尊重手动折叠/展开）。处理结束（无 --processing）自动收起自己展开的那条。
 */
try { window.__wbccWorkStatus?.destroy?.(); } catch (e) { /* ignore */ }

window.__wbccWorkStatus = (() => {
  const ATTR = 'data-wbcc-ws';
  const USER_ATTR = 'data-wbcc-ws-user';
  let destroyed = false;
  let autoRow = null;
  let timer = 0;
  let autoClicking = false;
  const autoClick = (h) => {
    autoClicking = true;
    try { h.click(); } finally { autoClicking = false; }
  };

  const isVisible = (el) => el && el.isConnected && el.getClientRects().length > 0;

  const processingAgent = () => {
    const list = document.querySelectorAll('.cr-agent--processing');
    for (let i = list.length - 1; i >= 0; i--) {
      if (isVisible(list[i])) return list[i];
    }
    return null;
  };

  const headerOf = (row) => row.querySelector('.cr-collapse-header, .cr-collapse__header');

  const collapseAuto = () => {
    if (!autoRow) return;
    const row = autoRow;
    autoRow = null;
    if (row.isConnected && row.getAttribute(USER_ATTR) !== '1' && !row.classList.contains('cr-collapse--collapsed')) {
      const h = headerOf(row);
      if (h) autoClick(h);
    }
    row.removeAttribute(ATTR);
  };

  const collapseRow = (row) => {
    if (!row || !row.isConnected) return;
    row.removeAttribute(ATTR);
    if (row.getAttribute(USER_ATTR) !== '1' && !row.classList.contains('cr-collapse--collapsed')) {
      const h = headerOf(row);
      if (h) autoClick(h);
    }
  };

  function apply() {
    if (destroyed) return;
    if (!document.documentElement.hasAttribute('data-wbcc')) { collapseAuto(); return; }
    const agent = processingAgent();
    if (!agent) { collapseAuto(); return; }
    const rows = [...agent.querySelectorAll('.cr-collapse--compact-process')].filter(isVisible);
    const last = rows[rows.length - 1] || null;
    if (!last) { collapseAuto(); return; }
    if (autoRow && autoRow !== last) collapseRow(autoRow);
    if (last.getAttribute(USER_ATTR) === '1') { autoRow = null; return; }
    if (last.classList.contains('cr-collapse--collapsed')) {
      const h = headerOf(last);
      if (!h) return;
      autoRow = last;
      last.setAttribute(ATTR, '1');
      autoClick(h);
    } else if (last.getAttribute(ATTR) === '1') {
      autoRow = last;
    }
  }

  /* 用户手动点击任何折叠头：标记该行「用户接管」，脚本以后不再自动改它 */
  const onClick = (e) => {
    if (autoClicking) return;
    const t = e.target;
    if (!t || !t.closest) return;
    const h = t.closest('.cr-collapse-header, .cr-collapse__header');
    if (!h) return;
    const row = h.closest('.cr-collapse');
    if (!row) return;
    if (row.getAttribute(ATTR) === '1') {
      row.removeAttribute(ATTR);
      if (autoRow === row) autoRow = null;
    }
    row.setAttribute(USER_ATTR, '1');
  };

  const schedule = () => {
    if (destroyed || timer) return;
    timer = setTimeout(() => { timer = 0; apply(); }, 180);
  };

  document.addEventListener('click', onClick, true);
  let mo = null;
  const startObserve = () => {
    const list = document.querySelector('.cr-message-list') || document.body;
    if (!list) return;
    mo = new MutationObserver(schedule);
    mo.observe(list, { childList: true, subtree: true });
  };
  startObserve();
  const poll = setInterval(() => {
    if (document.querySelector('.cr-agent--processing')) schedule();
  }, 1500);
  schedule();

  return {
    apply,
    state: () => ({ autoRow: autoRow ? (autoRow.querySelector('.cr-collapse__title')?.textContent || '').slice(0, 40) : null }),
    destroy() {
      destroyed = true;
      clearTimeout(timer);
      clearInterval(poll);
      document.removeEventListener('click', onClick, true);
      try { mo && mo.disconnect(); } catch (e) {}
      const row = autoRow;
      autoRow = null;
      if (row) row.removeAttribute(ATTR);
      document.querySelectorAll('[' + ATTR + '], [' + USER_ATTR + ']').forEach(el => {
        el.removeAttribute(ATTR);
        el.removeAttribute(USER_ATTR);
      });
    },
  };
})();
