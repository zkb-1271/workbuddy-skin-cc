#!/usr/bin/env node
// CC 皮肤 · 文档/图片查看器 iframe 持续注入守护（轻量、随皮肤启停）
// 背景：markdown 预览与 miora 图片查看器是跨源 OOPIF（http://127.0.0.1:端口/static-html/...），
// 主窗口 JS 拿不到 contentDocument，只能在 apply.sh 时一次性注入；用户之后每次新开图片预览都会
// 生成一个全新的 iframe，没赶上那次注入 → 画布回原生 #f5f5f5 灰底（用户报「侧边栏底色没有改变」）。
// 本脚本由 apply.sh cc 拉起一个常驻轻量 worker（默认约 1.2s 巡检一次 /json/list），
// 对新出现的 iframe 立即补注入 _iframe.css；检测到主窗口 <html> 摘掉 data-wbcc（切原生/dsh）或 CDP
// 连续失联 30s 时，自动清掉各 iframe 内样式并退出，绝不残留。
// 用法：
//   node tools/iframe-watch.mjs          # 重启/拉起 worker（立即返回）
//   node tools/iframe-watch.mjs --stop   # 停止 worker
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const CSS_FILE = path.join(ROOT, 'skin', '_iframe.css');
const STYLE_ID = 'wbcc-frame-style';
const PORT = process.env.CDP_PORT || 9222;
const STATE_DIR = path.join(os.homedir(), '.wbcc-skin', 'state');
const PID_FILE = path.join(STATE_DIR, 'iframe-watch.pid');
const SELF_PID = String(process.pid);

function pidAlive(pid) {
  if (!pid || !/^\d+$/.test(String(pid))) return false;
  try { process.kill(Number(pid), 0); return true; } catch { return false; }
}

function readPid() {
  try { return fs.readFileSync(PID_FILE, 'utf8').trim(); } catch { return ''; }
}

function removePidFileIfMine() {
  try { if (readPid() === SELF_PID) fs.unlinkSync(PID_FILE); } catch { /* ignore */ }
}

if (process.argv.includes('--stop')) {
  const pid = readPid();
  if (pidAlive(pid)) {
    try { process.kill(Number(pid), 'SIGTERM'); } catch { /* ignore */ }
  }
  try { fs.unlinkSync(PID_FILE); } catch { /* ignore */ }
  console.log('✔ iframe-watch 已停止');
  process.exit(0);
}

if (!process.argv.includes('--worker')) {
  // 先停掉旧实例，避免多开重复注入
  const oldPid = readPid();
  if (pidAlive(oldPid)) {
    try { process.kill(Number(oldPid), 'SIGTERM'); } catch { /* ignore */ }
  }
  fs.mkdirSync(STATE_DIR, { recursive: true });
  const child = spawn(process.execPath, [__filename, '--worker'], {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
  fs.writeFileSync(PID_FILE, String(child.pid));
  console.log(`✔ iframe-watch 已启动（PID ${child.pid}，新预览 iframe 自动暖纸化）`);
  process.exit(0);
}

/* ---------------- worker ---------------- */
let cachedCss = '';
let cssMtime = 0;
function getCss() {
  const st = fs.statSync(CSS_FILE);
  if (st.mtimeMs !== cssMtime) { cssMtime = st.mtimeMs; cachedCss = fs.readFileSync(CSS_FILE, 'utf8'); }
  return cachedCss;
}

class TargetClient {
  constructor(target) {
    this.id = target.id;
    this.url = target.webSocketDebuggerUrl;
    this.ws = null;
    this.nextId = 1;
    this.pend = new Map();
    this.connecting = null;
  }
  async connect() {
    if (this.ws && this.ws.readyState === 1) return;
    if (this.connecting) return this.connecting;
    this.connecting = new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      const timer = setTimeout(() => { try { ws.close(); } catch {} reject(new Error('ws connect timeout')); }, 2500);
      ws.onopen = () => { clearTimeout(timer); this.connecting = null; resolve(); };
      ws.onerror = () => { clearTimeout(timer); this.connecting = null; reject(new Error('ws error')); };
      ws.onclose = () => {
        for (const { rej } of this.pend.values()) rej(new Error('ws closed'));
        this.pend.clear();
        if (this.ws === ws) this.ws = null;
      };
      ws.onmessage = (ev) => {
        let m; try { m = JSON.parse(ev.data); } catch { return; }
        if (m.id && this.pend.has(m.id)) {
          const p = this.pend.get(m.id);
          this.pend.delete(m.id);
          m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result);
        }
      };
    });
    return this.connecting;
  }
  async eval(expression, timeoutMs = 2500) {
    await this.connect();
    const id = this.nextId++;
    const p = new Promise((res, rej) => {
      const t = setTimeout(() => { if (this.pend.has(id)) { this.pend.delete(id); rej(new Error('eval timeout')); } }, timeoutMs);
      this.pend.set(id, {
        res: (v) => { clearTimeout(t); res(v); },
        rej: (e) => { clearTimeout(t); rej(e); },
      });
      this.ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
    });
    return p;
  }
  close() {
    try { if (this.ws) this.ws.close(); } catch { /* ignore */ }
    this.ws = null;
  }
}

const clients = new Map(); // targetId -> TargetClient

const ensureExpr = (css) => `(() => {
  const html = document.documentElement;
  if (!html || !document.head) return { ready: false };
  if (html.getAttribute('data-wbcc') !== 'frame') html.setAttribute('data-wbcc', 'frame');
  let s = document.getElementById(${JSON.stringify(STYLE_ID)});
  if (!s) { s = document.createElement('style'); s.id = ${JSON.stringify(STYLE_ID)}; document.head.appendChild(s); }
  const css = ${JSON.stringify(css)};
  if (s.textContent !== css) s.textContent = css;
  return { ready: true };
})()`;

const removeExpr = `(() => {
  document.documentElement?.removeAttribute('data-wbcc');
  document.getElementById(${JSON.stringify(STYLE_ID)})?.remove();
  return true;
})()`;

async function fetchTargets(timeoutMs = 1500) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`http://127.0.0.1:${PORT}/json/list`, { signal: ctrl.signal });
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

async function cleanAllAndExit(code = 0) {
  try {
    const list = await fetchTargets(800);
    for (const t of list.filter(x => x.type === 'iframe' && /127\.0\.0\.1:\d+\/static-html\//.test(x.url || '') && /(markdown|miora-viewer)/.test(x.url || ''))) {
      const c = clients.get(t.id) || new TargetClient(t);
      try { await c.eval(removeExpr, 900); } catch { /* ignore */ }
      c.close();
    }
  } catch { /* ignore */ }
  for (const c of clients.values()) c.close();
  removePidFileIfMine();
  process.exit(code);
}

process.on('SIGTERM', () => { cleanAllAndExit(0); });
process.on('SIGINT', () => { cleanAllAndExit(0); });
process.on('unhandledRejection', () => { /* 下一轮自愈 */ });

async function tick() {
  const list = await fetchTargets(1500);
  // 1. 确认 CC 仍是激活皮肤（主窗口 <html> 上有 data-wbcc）
  const pages = list.filter(t => t.type === 'page' && (t.url || '').includes('app.asar/renderer') && !(t.url || '').includes('windowAppId'));
  let ccActive = false;
  for (const p of pages) {
    let c = clients.get('main:' + p.id);
    if (!c) { c = new TargetClient(p); clients.set('main:' + p.id, c); }
    try {
      const r = await c.eval(`document.documentElement.hasAttribute('data-wbcc')`, 2000);
      if (r?.result?.value === true) { ccActive = true; break; }
    } catch { c.close(); }
  }
  if (!ccActive) { await cleanAllAndExit(0); return; }

  // 2. 给所有当前存在的文档 / 图片查看器 iframe 补齐样式（新建的自动纳入）
  const css = getCss();
  const frames = list.filter(t => t.type === 'iframe' && /127\.0\.0\.1:\d+\/static-html\//.test(t.url || '') && /(markdown|miora-viewer)/.test(t.url || ''));
  const liveIds = new Set(frames.map(f => f.id));
  for (const [id, c] of clients) {
    if (!id.startsWith('main:') && !liveIds.has(id)) { c.close(); clients.delete(id); }
  }
  await Promise.all(frames.map(async (f) => {
    let c = clients.get(f.id);
    if (!c || c.url !== f.webSocketDebuggerUrl) {
      if (c) c.close();
      c = new TargetClient(f);
      clients.set(f.id, c);
    }
    try { await c.eval(ensureExpr(css), 2500); } catch { c.close(); }
  }));
}

let unreachableSince = Date.now();
(async function loop() {
  for (;;) {
    try {
      await tick();
      unreachableSince = Date.now();
    } catch {
      if (Date.now() - unreachableSince > 30000) { await cleanAllAndExit(0); return; }
    }
    await new Promise(r => setTimeout(r, 1200));
  }
})();
