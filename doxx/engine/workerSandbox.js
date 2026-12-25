// 肉搜大作戰 — 瀏覽器端機器人容器：每支機器人一個 Web Worker（Blob URL 載入），主執行緒完全不執行機器人程式碼。
// 啟動順序：先跑站方啟動碼（保存 postMessage、拿掉網路功能、凍結 H、替換亂數與時間），再放入機器人程式碼，最後才掛上訊息處理。
// 主執行緒設看門狗：逾時該回合視為 STAY，連續逾時達上限就 terminate()。
(function (G) {
  'use strict';
  const E = G.DOXX;
  const KILL = ['importScripts', 'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'WebTransport', 'RTCPeerConnection', 'Worker', 'SharedWorker', 'indexedDB', 'caches', 'BroadcastChannel', 'navigator', 'sendBeacon', 'localStorage', 'sessionStorage', 'cookieStore'];
  function bootSource(rngSeed) {
    return [
      'var __boot = (function () { "use strict";',
      '  var post = self.postMessage.bind(self), add = self.addEventListener.bind(self), P = JSON.parse, S = JSON.stringify;',
      '  ' + JSON.stringify(KILL) + '.forEach(function (k) { var o = self; while (o) { try { if (Object.prototype.hasOwnProperty.call(o, k)) Object.defineProperty(o, k, { value: undefined, configurable: false, writable: false }); } catch (e) { try { delete o[k]; } catch (e2) {} } o = Object.getPrototypeOf(o); } });',
      '  var n = function () {}; try { self.console = { log: n, warn: n, error: n, info: n, debug: n, table: n, trace: n }; } catch (e) {}',
      '  var turn = 0, fake = function () { return turn * 1000; }; Date.now = fake;',
      '  try { Object.defineProperty(self, "performance", { value: { now: fake }, configurable: false, writable: false }); } catch (e) {}',
      '  var a = ' + (rngSeed | 0) + ';',
      '  Math.random = function () { a |= 0; a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };',
      '  Object.defineProperty(self, "H", { value: ' + E.H_SOURCE + ', writable: false, configurable: false });',
      '  return function (create) {',
      '    var inst = null;',
      '    add("message", function (ev) {',
      '      var m = ev.data;',
      '      try {',
      '        if (m.type === "init") {',
      '          if (typeof create !== "function") throw new Error("找不到 createBot()");',
      '          inst = create();',
      '          if (!inst || typeof inst.step !== "function") throw new Error("createBot() 必須回傳帶有 step(obs) 的物件");',
      '          post({ id: m.id, ok: true });',
      '        } else {',
      '          turn = m.obs.turn;',
      '          var r = inst.step(m.obs), s = S(r === undefined ? null : r);',
      '          if (typeof s !== "string" || s.length > 65536) throw new Error("回傳值過大或無法序列化");',
      '          post({ id: m.id, ok: true, out: s });',
      '        }',
      '      } catch (e) { post({ id: m.id, ok: false, error: String(e && e.message || e).slice(0, 300) }); }',
      '    });',
      '  };',
      '})();',
    ].join('\n');
  }

  const GRACE_MS = 150;       // 看門狗多給的緩衝（訊息來回的開銷）
  function makeWorkerBot(source) {
    let worker = null, url = null, seq = 0, dead = null, busy = false;
    const pending = new Map();
    function kill(reason) { dead = reason; if (worker) worker.terminate(); worker = null; if (url) URL.revokeObjectURL(url); url = null; pending.forEach(p => p({ ok: false, error: reason, killed: true })); pending.clear(); }
    function call(msg, limitMs) {
      return new Promise(resolve => {
        if (dead || !worker) return resolve({ ok: false, error: dead || 'worker 未啟動', killed: true });
        if (busy) return resolve({ ok: false, error: '上一回合還沒算完', timeout: true });          // 還卡在上一回合：直接算逾時，不再排隊
        const id = ++seq; let late = false;
        const timer = setTimeout(() => { late = true; busy = true; resolve({ ok: false, error: '執行逾時', timeout: true }); }, limitMs);
        pending.set(id, (r) => { clearTimeout(timer); pending.delete(id); if (late) busy = false; else resolve(r); });
        msg.id = id; worker.postMessage(msg);
      });
    }
    return {
      async init(info) {
        try {
          url = URL.createObjectURL(new Blob([bootSource(info.rngSeed), '\n', String(source), '\n;__boot(typeof createBot === "function" ? createBot : undefined);\n'], { type: 'text/javascript' }));
          worker = new Worker(url);
          worker.onmessage = (ev) => { const p = ev.data && pending.get(ev.data.id); if (p) p(ev.data); };
          worker.onerror = (ev) => { ev.preventDefault(); kill(String(ev.message || '程式載入失敗').slice(0, 300)); };
        } catch (e) { return { ok: false, error: String(e.message || e).slice(0, 300) }; }
        const r = await call({ type: 'init' }, info.config.INIT_LIMIT_MS + 1500);
        if (!r.ok) kill(r.error || '初始化失敗');
        return { ok: !!r.ok, error: r.timeout ? '初始化逾時' : r.error };
      },
      async step(obs, limitMs) {
        const r = await call({ type: 'step', obs: obs }, limitMs + GRACE_MS);
        if (r.ok) { try { return { action: JSON.parse(r.out), fault: null }; } catch (e) { return { action: null, fault: 'error', error: '回傳值無法解析' }; } }
        return { action: null, fault: r.timeout ? 'timeout' : 'error', error: r.error };
      },
      terminate() { kill('已結束'); },
    };
  }

  // 非同步跑一場。ctrls[i] = { init(info), step(obs, limitMs), terminate(), human? }；回傳精簡回放。
  // hooks.onTurn(game) 每回合結算後呼叫；hooks.stopped() 回傳 true 就中止。
  async function runGameAsync(seed, ctrls, opts) {
    opts = opts || {};
    const g = E.createGame(seed, opts.config), C = g.config, n = ctrls.length;
    const dead = ctrls.map(() => false), consec = ctrls.map(() => 0), errs = ctrls.map(() => null);
    const stopped = () => !!(opts.stopped && opts.stopped());
    try {
      const inits = await Promise.all(ctrls.map((c, i) => c.init({ seat: i, rngSeed: (g.seed32 + i) >>> 0, config: C })));
      inits.forEach((r, i) => { if (!r.ok) { dead[i] = true; errs[i] = r.error || '初始化失敗'; } });
      if (opts.onStart) opts.onStart(g, errs);
      while (!g.over && !stopped()) {
        const res = await Promise.all(ctrls.map((c, i) => (dead[i] ? Promise.resolve({ action: null, fault: 'dead' }) : c.step(g.observe(i), C.STEP_LIMIT_MS))));
        if (stopped()) break;
        for (let i = 0; i < n; i++) {
          if (dead[i]) continue;
          if (res[i].fault) errs[i] = res[i].error || res[i].fault;
          consec[i] = res[i].fault === 'timeout' ? consec[i] + 1 : 0;
          if (consec[i] >= C.MAX_CONSEC_TIMEOUTS) { dead[i] = true; ctrls[i].terminate(); errs[i] = '連續 ' + C.MAX_CONSEC_TIMEOUTS + ' 次逾時，已被終止'; }
        }
        g.step(res.map(r => r.action), res.map(r => r.fault || null));
        if (opts.onTurn) await opts.onTurn(g, errs);
      }
    } finally { ctrls.forEach(c => { try { c.terminate(); } catch (e) {} }); }      // 比賽結束、中止或出錯：一律終止所有 Worker
    return { replay: E.makeReplay(g, opts.seats, null, opts.config), errors: errs, finished: g.over };
  }
  G.DOXX_WORKER = { makeWorkerBot: makeWorkerBot, runGameAsync: runGameAsync, KILL: KILL };
})(typeof self !== 'undefined' ? self : this);
