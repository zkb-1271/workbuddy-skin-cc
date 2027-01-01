#!/usr/bin/env node
// 极简 CDP 客户端（零依赖，Node 22 内建 fetch / WebSocket；实测 v22.23.4）
// 用法：
//   node cdp.mjs targets                 列出所有 page target
//   CDP_APP=main node cdp.mjs eval "<js>" 在指定窗口求值（支持 Promise；按窗口身份选，绝不靠序号）
//   CDP_APP=main node cdp.mjs css <file>  注入 CSS（默认 #wb-cc-skin，可用 CDP_STYLE_ID 覆盖）
//   CDP_APP=main node cdp.mjs run <js>    执行脚本（包在 async IIFE 里，支持顶层 return/await）
//   CDP_APP=main node cdp.mjs shot <png>  截图
//   CDP_APP=main node cdp.mjs pseudo <selector> <png>  强制 :hover 后截图
//   CDP_APP=main node cdp.mjs tokens [json] 导出 --cb-* / --wb-* 等令牌快照
// 环境变量：CDP_PORT（默认 9222）、CDP_APP（main | settings | global-search…）、CDP_TIMEOUT_MS（默认 15000）。

import fs from 'node:fs';

const PORT = process.env.CDP_PORT || 9222;
const BASE = `http://127.0.0.1:${PORT}`;
const STYLE_ID = process.env.CDP_STYLE_ID || 'wb-cc-skin';
const TIMEOUT = Number(process.env.CDP_TIMEOUT_MS || 15000);

async function listTargets() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const r = await fetch(`${BASE}/json/list`, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`/json/list ${r.status}`);
    return (await r.json()).filter(t => t.type === 'page' && t.webSocketDebuggerUrl);
  } finally {
    clearTimeout(timer);
  }
}

/** 在 target 上做一次短求值（探测窗口身份用） */
function evalOn(t, expression, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    const timer = setTimeout(() => { ws.close(); reject(new Error('evalOn timeout')); }, timeoutMs);
    ws.onopen = () => {
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
    };
    ws.onerror = () => { clearTimeout(timer); ws.close(); reject(new Error('ws error')); };
    ws.onmessage = (ev) => {
      try {
        const m = JSON.parse(ev.data);
        if (m.id === 1) {
          clearTimeout(timer);
          ws.close();
          if (m.error) reject(new Error(JSON.stringify(m.error)));
          else resolve(m.result?.result?.value);
        }
      } catch { /* ignore */ }
    };
  });
}

async function pickTarget() {
  const ts = await listTargets();
  if (!ts.length) throw new Error('没有可用的 page target');
  const want = process.env.CDP_APP || 'main';

  /* 只认 app.asar/renderer 页面：
     合并进程里会出现 about:blank / global-search 等额外 page target，
     它们没有 windowAppId 或身份不同，绝不能靠「序号 0」或 `|| 'main'` 盲猜。 */
  const renderers = ts.filter(t => (t.url || '').includes('app.asar/renderer'));
  for (const t of renderers) {
    try {
      // 主窗口 url 带 windowAppId=main 或 documentElement.dataset.windowAppId 为空；
      // 同时核对 URL 参数，防止 dataset 尚未初始化时把 global-search 当主窗口。
      const r = await evalOn(t, `(() => {
        const ds = document.documentElement.dataset.windowAppId || '';
        const qp = new URLSearchParams(location.search).get('windowAppId') || '';
        return qp || ds || 'main';
      })()`);
      if (r === want) return t;
    } catch { /* 该窗口暂不可达就跳过 */ }
  }
  throw new Error(`没有 windowAppId=${want} 的 renderer 窗口（当前 renderer 数=${renderers.length}）`);
}

async function withSession(fn) {
  const t = await pickTarget();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  let seq = 0;
  const waiting = new Map();
  let closed = false;
  const rejectAll = (err) => {
    if (closed) return;
    closed = true;
    for (const { rej, timer } of waiting.values()) { clearTimeout(timer); rej(err); }
    waiting.clear();
  };
  const overall = setTimeout(() => { rejectAll(new Error(`会话总超时（${TIMEOUT}ms，渲染进程可能卡死）`)); ws.close(); process.exit(2); }, TIMEOUT);

  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = () => rej(new Error('WebSocket 连接失败'));
  });
  ws.onmessage = (ev) => {
    let m;
    try { m = JSON.parse(ev.data); } catch { return; }
    if (m.id && waiting.has(m.id)) {
      const { res, rej, timer } = waiting.get(m.id);
      clearTimeout(timer);
      waiting.delete(m.id);
      m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
    }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const id = ++seq;
    const timer = setTimeout(() => { waiting.delete(id); rej(new Error(`${method} 超时`)); }, Math.min(TIMEOUT, 20000));
    waiting.set(id, { res, rej, timer });
    ws.send(JSON.stringify({ id, method, params }));
  });
  try {
    return await fn(send, t);
  } finally {
    clearTimeout(overall);
    closed = true;
    for (const { timer } of waiting.values()) clearTimeout(timer);
    ws.close();
  }
}

async function main() {
  const cmd = process.argv[2];
  if (!cmd || cmd === '--help') {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 12).join('\n'));
    return;
  }
  if (cmd === 'targets') {
    for (const t of await listTargets()) console.log(`${t.id}\n  title: ${t.title}\n  url:   ${(t.url || '').slice(0, 140)}`);
    return;
  }
  if (cmd === 'eval') {
    await withSession(async (send) => {
      const r = await send('Runtime.evaluate', { expression: process.argv[3] || '1', returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error('页面内异常: ' + (r.exceptionDetails.exception?.description || JSON.stringify(r.exceptionDetails)));
      console.log(JSON.stringify(r.result?.value ?? null));
    });
    return;
  }
  if (cmd === 'run') {
    const file = process.argv[3];
    if (!file) throw new Error('缺少脚本路径');
    const code = fs.readFileSync(file, 'utf8');
    await withSession(async (send) => {
      const r = await send('Runtime.evaluate', {
        expression: `(async () => { ${code}\n })()`,
        returnByValue: true, awaitPromise: true, userGesture: true,
      });
      if (r.exceptionDetails) throw new Error('页面内异常: ' + (r.exceptionDetails.exception?.description || JSON.stringify(r.exceptionDetails)));
      const v = r.result?.value;
      console.log(typeof v === 'string' ? v : JSON.stringify(v ?? null));
    });
    return;
  }
  if (cmd === 'css') {
    const file = process.argv[3];
    if (!file) throw new Error('用法: css <样式文件路径>');
    const css = fs.readFileSync(file, 'utf8');
    await withSession(async (send) => {
      const r = await send('Runtime.evaluate', {
        expression: `(() => {
          let el = document.getElementById(${JSON.stringify(STYLE_ID)});
          if (!el) { el = document.createElement('style'); el.id = ${JSON.stringify(STYLE_ID)}; document.head.appendChild(el); }
          el.textContent = ${JSON.stringify(css)};
          return el.textContent.length;
        })()`, returnByValue: true,
      });
      console.log(`→ 已注入 ${r.result.value} 字节到 #${STYLE_ID}`);
    });
    return;
  }
  if (cmd === 'restore') {
    await withSession(async (send) => {
      const r = await send('Runtime.evaluate', {
        expression: `(() => { const e = document.getElementById(${JSON.stringify(STYLE_ID)}); if (e) { e.remove(); return 'removed'; } return 'none'; })()`,
        returnByValue: true,
      });
      console.log('→ ' + r.result.value);
    });
    return;
  }
  if (cmd === 'tokens') {
    const out = process.argv[3] || 'runtime-tokens.json';
    await withSession(async (send) => {
      const expr = `(() => {
        const cs = getComputedStyle(document.documentElement);
        const bs = getComputedStyle(document.body);
        const grab = (st, pre) => {
          const o = {};
          for (const n of st) if (n.startsWith(pre)) o[n] = st.getPropertyValue(n).trim();
          return o;
        };
        return {
          rootClass: document.documentElement.className,
          bodyClass: document.body.className,
          bodyAttrs: [...document.body.attributes].map(a => a.name + '=' + a.value),
          root: { cb: grab(cs,'--cb-'), wb: grab(cs,'--wb-'), cr: grab(cs,'--cr-') },
          body: { cb: grab(bs,'--cb-'), wb: grab(bs,'--wb-'), cr: grab(bs,'--cr-') }
        };
      })()`;
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
      fs.writeFileSync(out, JSON.stringify(r.result.value, null, 1));
      console.log('→ 已写 ' + out);
    });
    return;
  }
  if (cmd === 'shot') {
    const out = process.argv[3];
    if (!out) throw new Error('缺少输出路径');
    await withSession(async (send) => {
      const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(out, Buffer.from(r.data, 'base64'));
      console.log('→ ' + out);
    });
    return;
  }
  if (cmd === 'pseudo') {
    const [selector, out] = process.argv.slice(3, 5);
    if (!selector || !out) throw new Error('用法: pseudo <selector> <out.png>');
    await withSession(async (send) => {
      await send('DOM.enable');
      await send('CSS.enable');
      const doc = await send('DOM.getDocument', { depth: -1 });
      const q = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector });
      if (!q.nodeId) throw new Error('选择器没匹配到元素: ' + selector);
      await send('CSS.forcePseudoState', { nodeId: q.nodeId, forcedPseudoClasses: ['hover'] });
      await new Promise(r => setTimeout(r, 320));
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
      await send('CSS.forcePseudoState', { nodeId: q.nodeId, forcedPseudoClasses: [] });
      console.log('→ ' + out);
    });
    return;
  }
  if (cmd === 'hshot') {
    const [x, y, out] = process.argv.slice(3, 6).map((v, i) => i < 2 ? Number(v) : v);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !out) throw new Error('用法: hshot <x> <y> <out.png>');
    await withSession(async (send) => {
      for (let i = 0; i < 3; i++) {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + i, y, button: 'none', buttons: 0 });
        await new Promise(r => setTimeout(r, 60));
      }
      await new Promise(r => setTimeout(r, 260));
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
      console.log('→ ' + out);
    });
    return;
  }
  if (cmd === 'click' || cmd === 'move') {
    const [x, y] = [Number(process.argv[3]), Number(process.argv[4])];
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error(`用法: ${cmd} <x> <y>`);
    await withSession(async (send) => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
      if (cmd === 'click') {
        const base = { x, y, button: 'left', clickCount: 1, buttons: 1, pointerType: 'mouse' };
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...base });
        await new Promise(r => setTimeout(r, 40));
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...base, buttons: 0 });
      }
      console.log(`→ ${cmd} ${x},${y}`);
    });
    return;
  }
  if (cmd === 'drag') {
    const [x1, y1, x2, y2] = process.argv.slice(3, 7).map(Number);
    if ([x1, y1, x2, y2].some(n => !Number.isFinite(n))) throw new Error('用法: drag <x1> <y1> <x2> <y2>');
    await withSession(async (send) => {
      const base = { button: 'left', buttons: 1, pointerType: 'mouse' };
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: y1, button: 'none', buttons: 0 });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, clickCount: 1, ...base });
      for (let i = 1; i <= 8; i++) {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(x1 + (x2 - x1) * i / 8), y: Math.round(y1 + (y2 - y1) * i / 8), ...base });
        await new Promise(r => setTimeout(r, 16));
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, clickCount: 1, ...base, buttons: 0 });
      console.log('→ dragged');
    });
    return;
  }
  if (cmd === 'key') {
    const spec = process.argv[3];
    if (!spec) throw new Error('用法: key "Meta+Comma"');
    const parts = spec.split('+');
    const code = parts.pop();
    const mods = parts.map(p => p.toLowerCase());
    const KEYMAP = {
      Comma: { key: ',', vk: 188, text: ',' },
      Period: { key: '.', vk: 190, text: '.' },
      Escape: { key: 'Escape', vk: 27 },
      Enter: { key: 'Enter', vk: 13, text: '\r' },
    };
    const k = KEYMAP[code] || { key: code, vk: 0 };
    let modifiers = 0;
    if (mods.includes('alt')) modifiers |= 1;
    if (mods.includes('control')) modifiers |= 2;
    if (mods.includes('meta')) modifiers |= 4;
    if (mods.includes('shift')) modifiers |= 8;
    await withSession(async (send) => {
      const base = { modifiers, key: k.key, code, windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk };
      await send('Input.dispatchKeyEvent', { type: k.text ? 'keyDown' : 'rawKeyDown', ...base, text: k.text });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
      console.log(`→ key ${spec}`);
    });
    return;
  }
  if (cmd === 'front') {
    await withSession(async (send) => { await send('Page.bringToFront'); console.log('→ 已置前'); });
    return;
  }
  throw new Error('未知命令: ' + cmd);
}

main().then(() => process.exit(0)).catch(e => { console.error('✘ ' + e.message); process.exit(1); });
