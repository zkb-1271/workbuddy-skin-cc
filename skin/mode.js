/**
 * WorkBuddy · CC 皮肤模式管理（只在主窗口运行）
 *
 * 职责：维护 <html data-wbcc> 与跨窗口模式同步。
 * 与 dsh 的互斥不变量：
 *   - CC 激活：wbcc.skin.mode === 'cc' 且 wbds.skin.mode === 'native' → 挂 data-wbcc
 *   - dsh 激活：wbds.skin.mode === 'dsh' → CC 自动摘掉 data-wbcc，把界面让给 dsh
 *   - 原生：两者都是 'native' → 两边都不挂
 *
 * 为什么 CC 不用 data-wbskin="cc"：dsh 的 launch.js / mode-sync.js 在 native 模式下会
 * 直接 removeAttribute('data-wbskin')，dsh daemon 在窗口数变化时还会重跑 apply.sh，
 * 共用属性会被对方擦掉。独立属性 data-wbcc 互不影响。
 */
try { window.__wbccMode?.destroy?.(); } catch (e) { console.warn('[wbcc] teardown failed', e); }

window.__wbccMode = (() => {
  const KEY_CC = 'wbcc.skin.mode';
  const KEY_DSH = 'wbds.skin.mode';
  const PING = 'wbcc.mode.ping';
  const ATTR = 'data-wbcc';

  const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };
  const ping = (mode) => { try { localStorage.setItem(PING, JSON.stringify({ mode, ts: Date.now() })); } catch {} };

  const sync = () => {
    const ccMode = get(KEY_CC) || 'cc';
    const dshMode = get(KEY_DSH) || 'dsh';
    const on = ccMode === 'cc' && dshMode === 'native';
    if (on) document.documentElement.setAttribute(ATTR, '');
    else document.documentElement.removeAttribute(ATTR);
    return on;
  };

  const setMode = (mode) => {
    if (mode === 'cc') {
      set(KEY_CC, 'cc');
      set(KEY_DSH, 'native'); // 告知 dsh daemon「用户选了原生」，dsh 健康检查便不会抢回
      ping('cc');
    } else if (mode === 'dsh') {
      // CC 摘掉、wbds 置 dsh：dsh 的 LaunchAgent daemon（每几秒守护注入）会在数秒内把 dsh 皮肤注入回来
      set(KEY_CC, 'dsh');
      set(KEY_DSH, 'dsh');
      ping('dsh');
    } else {
      set(KEY_CC, 'native');
      set(KEY_DSH, 'native');
      ping('native');
    }
    return sync();
  };

  const onStorage = (e) => {
    if (e.key === KEY_CC || e.key === KEY_DSH) { sync(); return; }
    if (e.key === PING) {
      let m = null;
      try { m = JSON.parse(e.newValue || '{}').mode; } catch {}
      if (m === 'cc') setMode('cc');
      else if (m === 'dsh') setMode('dsh');
      else if (m === 'native') setMode('native');
    }
  };

  window.addEventListener('storage', onStorage);
  sync();

  return {
    get on() { return document.documentElement.hasAttribute(ATTR); },
    sync,
    setMode,
    destroy() {
      window.removeEventListener('storage', onStorage);
    },
  };
})();
