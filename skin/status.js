/**
 * WorkBuddy · CC 皮肤 · 侧栏「正在工作」齿轮（移植自 dsh status.js 的思路，数据链路改为官方桥）
 *
 * 与 dsh 的差异（更干净、零后台依赖）：
 *   dsh 靠 daemon 读 sqlite（status='working'）再经 localStorage 回传，renderer 沙箱本身读不了 DB。
 *   CC 直接用 WorkBuddy 官方页面桥 window.wb.conversations.list() —— 返回项自带 state:'working'|'idle'，
 *   不用猜 React props、不会被 DOM 残留 trailingStatus 误导，也不需要任何 LaunchAgent / 守护进程。
 *
 * 表现：
 *   运行中的会话行右侧放一枚陶红细齿轮缓慢旋转（时间戳仍按用户要求保持隐藏，齿轮不放进 time-wrapper）。
 *   隐藏原生绿齿轮 trailingStatus；悬停行时齿轮淡出，让位给原生归档/更多按钮。
 * 互斥与清理：
 *   仅在 <html data-wbcc> 存在时显示；切走 CC 立即撤掉全部齿轮。
 *   destroy() 停轮询/退订事件/断开观察器并移除所有节点；幂等重注入先调旧实例 destroy。
 * 命名空间：__wbcc* / wbcc-*。
 */
try { window.__wbccStatus?.destroy?.(); } catch (e) { console.warn('[wbcc] status teardown failed', e); }

window.__wbccStatus = (() => {
  const root = document.documentElement;
  const GEAR_CLS = 'wbcc-row-gear';
  const GEAR_SVG = '<svg viewBox="0 0 16 16" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path transform="matrix(1 0 0 1 2.07097 1.5)" fill-rule="evenodd" d="M6.529 0L6.529 4L5.329 4L5.329 0L6.529 0ZM8.394 5.7697L11.8581 3.7697L11.258 2.7305L7.7939 4.7305L8.394 5.7697ZM3.4641 5.7698L0 3.7698L0.6 2.7305L4.0641 4.7305L3.4641 5.7698ZM7.7939 8.2697L11.258 10.2697L11.8581 9.2305L8.394 7.2305L7.7939 8.2697ZM4.0641 8.2697L0.6 10.2697L0 9.2305L3.4641 7.2305L4.0641 8.2697ZM6.529 9L6.529 13L5.329 13L5.329 9L6.529 9Z"></path></svg>';

  let runningIds = new Set();
  let lastPollOk = 0;
  let inFlight = false;
  let destroyed = false;

  const syncRows = () => {
    if (destroyed) return;
    const skinOn = root.hasAttribute('data-wbcc');
    for (const row of document.querySelectorAll('.conversation-item')) {
      const id = row.getAttribute('data-conversation-id') || '';
      const want = skinOn && !!id && runningIds.has(id);
      let gear = row.querySelector(':scope > .' + GEAR_CLS);
      if (want) {
        if (!gear) {
          gear = document.createElement('span');
          gear.className = GEAR_CLS;
          gear.setAttribute('aria-hidden', 'true');
          gear.innerHTML = GEAR_SVG;
          gear.style.display = 'inline-flex';
          row.appendChild(gear);
        } else if (gear.style.display !== 'inline-flex') {
          gear.style.display = 'inline-flex';
        }
      } else if (gear) {
        gear.remove();
      }
    }
  };

  const poll = async () => {
    if (inFlight || destroyed) return;
    if (!window.wb?.conversations?.list) return;
    inFlight = true;
    try {
      const res = await window.wb.conversations.list({ limit: 50 });
      const items = Array.isArray(res) ? res : (res?.items || []);
      runningIds = new Set(items.filter((x) => x && x.state === 'working').map((x) => x.id));
      lastPollOk = Date.now();
    } catch (e) {
      /* 桥偶发失败时保留上次结果（但超过 20s 没成功过就不继续转，避免陈旧齿轮常驻） */
      if (Date.now() - lastPollOk > 20000) runningIds = new Set();
    } finally {
      inFlight = false;
      syncRows();
    }
  };

  /* 事件订阅（状态一变马上刷新，不用干等轮询） */
  let unsub = null;
  let evTimer = null;
  try {
    if (typeof window.wb?.conversations?.onConversationChanged === 'function') {
      const r = window.wb.conversations.onConversationChanged(() => {
        if (evTimer || destroyed) return;
        evTimer = setTimeout(() => { evTimer = null; poll(); }, 300);
      });
      if (typeof r === 'function') unsub = r;
      else if (r && typeof r.dispose === 'function') unsub = () => r.dispose();
    }
  } catch (e) { /* 事件接口不可用时靠 3s 轮询兜底 */ }

  const timer = setInterval(() => { if (!window.__wbccImeSmooth?.isComposing()) poll(); }, 3000);
  /* 监听行增删（翻页/折叠分组/新建会话）与 data-wbcc 变化，补齿轮或撤齿轮 */
  let queued = false;
  const runSyncNow = () => { queued = false; if (!destroyed) syncRows(); };
  const inSidebarScope = (n) => {
    const el = n && n.nodeType === 1 ? n : (n && n.parentElement);
    return !!(el && el.closest && el.closest('.conversation-list, .layout-window-frame__nav'));
  };
  const obs = new MutationObserver((records) => {
    if (queued || destroyed) return;
    if (records && records.length && !records.some((r) => inSidebarScope(r.target) || Array.from(r.addedNodes || []).some(inSidebarScope))) return;
    if (window.__wbccImeSmooth?.defer(runSyncNow)) return;
    queued = true;
    requestAnimationFrame(runSyncNow);
  });
  obs.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-conversation-id'],
  });
  obs.observe(root, { attributes: true, attributeFilter: ['data-wbcc'] });

  poll();

  return {
    pass: () => { syncRows(); return runningIds.size; },
    poll,
    runningIds: () => [...runningIds],
    destroy() {
      destroyed = true;
      obs.disconnect();
      clearInterval(timer);
      clearTimeout(evTimer);
      if (unsub) { try { unsub(); } catch (e) {} }
      document.querySelectorAll('.' + GEAR_CLS).forEach((e) => e.remove());
    },
  };
})();
