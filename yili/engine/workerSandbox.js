// 以「理」服人 — 瀏覽器端機器人容器：每支機器人一個 Web Worker（Blob URL 載入）。
// Worker 內拿掉網路相關功能、Math.random 換成種子亂數；主執行緒設看門狗，超時就 terminate()。
(function (G) {
  'use strict';
  const PRELUDE = [
    '"use strict";',
    'var __post = self.postMessage.bind(self);',
    '["fetch","XMLHttpRequest","WebSocket","EventSource","importScripts","indexedDB","caches","BroadcastChannel","Worker","SharedWorker","navigator"].forEach(function(k){ try { Object.defineProperty(self, k, { value: undefined, configurable: false, writable: false }); } catch (e) { try { self[k] = undefined; } catch (e2) {} } });',
    'try { if (self.navigator && self.navigator.sendBeacon) self.navigator.sendBeacon = undefined; } catch (e) {}',
    '(function(){ var n = function(){}; self.console = { log: n, warn: n, error: n, info: n, debug: n, table: n, trace: n }; })();',
    'var __inst = null;',
    'self.onmessage = function (ev) {',
    '  var m = ev.data, t0 = performance.now();',
    '  try {',
    '    if (m.type === "init") {',
    '      var a = m.rngSeed | 0;',
    '      Math.random = function(){ a |= 0; a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };',
    '      if (typeof self.__Bot !== "function") throw new Error("export default 必須是一個類別");',
    '      __inst = new self.__Bot(m.info);',
    '      __post({ id: m.id, ok: true, ms: performance.now() - t0 });',
    '    } else {',
    '      var out = __inst.step(m.state), t1 = performance.now();',
    '      __post({ id: m.id, ok: true, action: out === undefined ? null : JSON.parse(JSON.stringify(out)), ms: t1 - t0 });',
    '    }',
    '  } catch (e) { __post({ id: m.id, ok: false, ms: performance.now() - t0, error: String(e && e.message || e).slice(0, 300) }); }',
    '};',
  ].join('\n');

  function makeWorkerBot(source) {
    let worker = null, url = null, seq = 0, dead = null, loadError = null;
    const pending = new Map();
    function kill(reason) { dead = reason; if (worker) worker.terminate(); worker = null; if (url) URL.revokeObjectURL(url); url = null; pending.forEach(p => p({ ok: false, ms: 0, error: reason, killed: true })); pending.clear(); }
    function call(msg, limitMs) {
      return new Promise(resolve => {
        if (dead || !worker) return resolve({ ok: false, ms: 0, error: dead || loadError || 'worker 未啟動', killed: true });
        const id = ++seq, timer = setTimeout(() => { if (pending.has(id)) { pending.delete(id); kill('執行超時，已被中止'); resolve({ ok: false, ms: limitMs, error: '執行超時', timeout: true }); } }, limitMs);
        pending.set(id, (r) => { clearTimeout(timer); pending.delete(id); resolve(r); });
        msg.id = id; worker.postMessage(msg);
      });
    }
    return {
      async init(info, rngSeed) {
        try {
          const body = G.YILI.transformSource(source).replace('globalThis.__Bot =', 'self.__Bot =');
          url = URL.createObjectURL(new Blob([PRELUDE + '\n' + body + '\n'], { type: 'text/javascript' }));
          worker = new Worker(url);
          worker.onmessage = (ev) => { const p = pending.get(ev.data.id); if (p) p(ev.data); };
          worker.onerror = (ev) => { loadError = String(ev.message || '程式載入失敗'); ev.preventDefault(); kill(loadError); };
        } catch (e) { return { ok: false, ms: 0, error: String(e.message || e) }; }
        const r = await call({ type: 'init', info: info, rngSeed: rngSeed }, info.config.INIT_LIMIT_MS + 1500);
        return { ok: !!r.ok, ms: r.ms || 0, error: r.error };
      },
      async step(state, budgetMs) {
        const r = await call({ type: 'step', state: state }, budgetMs + 400);          // 看門狗多給一點緩衝，實際耗時以 Worker 內量到的為準
        if (r.ok) return { action: r.action, ms: r.ms, fault: null };
        return { action: null, ms: r.ms || 0, fault: r.timeout ? 'timeout' : 'error', error: r.error };
      },
      terminate() { kill('已結束'); },
    };
  }
  G.YILI_WORKER = { makeWorkerBot: makeWorkerBot, PRELUDE: PRELUDE };
})(typeof self !== 'undefined' ? self : this);
