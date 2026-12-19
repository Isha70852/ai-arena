// 夜市攤販大戰 —— Bot 沙盒與對局執行器（Node 與瀏覽器共用）。
// Bot 是一段只使用標準輸入／輸出的 JavaScript：每收到一行 JSON 就（在同一次呼叫內）回一行 JSON。
// 這裡提供假的 process.stdin / process.stdout，讓同一份程式碼在 Node、瀏覽器、獨立行程裡行為一致。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'), require('vm'));
  else root.NightHarness = factory(root.NightEngine, null);
})(typeof self !== 'undefined' ? self : this, function (E, vm) {
  'use strict';

  const LIMITS = {
    readyMs: 1000,     // match_start → ready 的運算時間上限
    turnMs: 100,       // 每回合決策的運算時間上限（只量 Bot 自己的運算，不含傳輸）
    hardMs: 1000,      // 單次呼叫超過這個時間：直接判定掛機
    maxStrikes: 3,     // 連續失敗幾次後整場判定掛機
  };
  const FAST_GLOBALS = 'process, console, performance, Math, JSON, Object, Array, Number, String, Boolean, Date, Map, Set, Infinity, NaN, parseInt, parseFloat, isFinite, isNaN';
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  // Bot 看到的時鐘固定是 0.1 毫秒一格：瀏覽器的 performance.now() 就是這個精度，Node 這邊對齊它，
  // 這樣同一支 Bot 在三種環境裡的行為才會一致。
  const botNow = () => Math.floor(now() * 10) / 10;

  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    str = String(str);
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  function seededRandom(seedStr) { const r = new E.Rng(hashSeed(seedStr)); return () => r.next(); }

  // ------------------------------------------------------------------ 沙盒
  // opts：{ name, seed（決定 Math.random 的序列）, trusted（Node：不套用 vm 逾時，較快） }
  function makeBox(src, opts) {
    opts = opts || {};
    const handlers = [];
    let out = '';
    const errLog = [];
    const stdin = { setEncoding() { return stdin; }, resume() { return stdin; },
      on(evName, cb) { if (evName === 'data' && typeof cb === 'function') handlers.push(cb); return stdin; } };
    const stdout = { write(s) { out += String(s); return true; } };
    const toErr = (...a) => { if (errLog.length < 200) errLog.push(a.map((v) => { try { return typeof v === 'string' ? v : (v && v.stack) || JSON.stringify(v); } catch (e) { return String(v); } }).join(' ')); };
    const proc = { stdin, stdout };
    const con = { log: toErr, error: toErr, warn: toErr, info: toErr, debug: toErr };
    const rand = seededRandom('bot:' + (opts.seed === undefined ? 0 : opts.seed));
    const box = { name: opts.name || 'bot', dead: null, errLog, faults: 0, strikes: 0, maxMs: 0, totalMs: 0, calls: 0, model: '', declare: '' };
    let line = '', call;
    const deliver = () => { for (const h of handlers) h(line); };
    try {
      if (vm) {
        const ctx = vm.createContext({ process: proc, console: con, performance: { now: botNow }, __deliver: deliver, __rand: rand },
          { codeGeneration: { strings: false, wasm: false } });
        vm.runInContext('Math.random = __rand; delete globalThis.WebAssembly;', ctx);
        // Bot 一律以嚴格模式執行：沒宣告就賦值的變數會變成全域變數，在瀏覽器裡會被同場的另一支 Bot 看到。
        // 把常用的內建物件當成參數傳進去：在 vm 裡直接讀全域物件很慢，包成區域變數後速度才和瀏覽器一致
        vm.runInContext('(function (' + FAST_GLOBALS + ') {"use strict";' + src + '\n}).call(undefined, ' + FAST_GLOBALS + ');', ctx, { filename: box.name + '.js', timeout: 3000 });
        const script = new vm.Script('__deliver()');
        call = opts.trusted ? deliver : () => script.runInContext(ctx, { timeout: opts.hardMs || LIMITS.hardMs });
      } else {
        // 瀏覽器（Web Worker 內）：把會碰到宿主環境的名字全部遮掉
        const hide = ['self', 'globalThis', 'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'postMessage',
          'indexedDB', 'caches', 'navigator', 'Worker', 'setTimeout', 'setInterval', 'queueMicrotask', 'WebAssembly', 'close', 'onmessage'];
        const fn = new Function('process', 'console', 'Math', 'performance', ...hide, '"use strict";' + src);
        const M = Object.create(Math); M.random = rand;
        fn.call(undefined, proc, con, M, { now: botNow });
        call = deliver;
      }
      if (!handlers.length) { box.dead = '載入後沒有註冊 process.stdin.on("data", …)'; }
    } catch (e) { box.dead = '載入失敗：' + ((e && e.message) || e); toErr(e); }

    // 送一行給 Bot。expectReply=false 時只通知、不計時也不計失敗。
    // 回傳 { res（解析後的第一行 JSON，或 null）, ms, error }
    box.send = function (obj, expectReply) {
      if (box.dead) return { res: null, ms: 0, error: 'dead' };
      line = JSON.stringify(obj) + '\n'; out = '';
      const t0 = now();
      let error = null;
      try { call(); } catch (e) {
        error = 'exception'; toErr(e);
        if (/timed out/i.test(String(e && e.message))) { error = 'hard_timeout'; box.dead = '單次運算超過硬性上限，已停用'; }
      }
      const ms = now() - t0;
      let res = null;
      if (expectReply !== false) {
        box.calls++; box.totalMs += ms; if (ms > box.maxMs) box.maxMs = ms;
        if (!error) {
          const first = out.split('\n').find((l) => l.trim());
          if (!first) error = 'no_reply';
          else { try { res = JSON.parse(first); if (!res || typeof res !== 'object' || Array.isArray(res)) { res = null; error = 'bad_json'; } } catch (e) { error = 'bad_json'; } }
        }
      }
      out = '';
      return { res, ms, error };
    };
    return box;
  }

  // ------------------------------------------------------------------ 訊息
  function viewFor(log, i) {          // 把日誌轉成第 i 位玩家視角（me / opp）
    if (!log) return null;
    const s = E.publicDaySummary(log);
    const who = (x) => (x === i ? 'me' : 'opp');
    const evs = s.events.map((e) => { const o = Object.assign({}, e); for (const k of ['by', 'target']) if (k in o) o[k] = who(o[k]); return o; });
    return { day: s.day, kind: s.kind, event: s.event, mix: s.mix, unit_cost: s.unit_cost, lost: s.lost, events: evs, me: s.stalls[i], opp: s.stalls[1 - i] };
  }
  function dayInfo(game) {            // 今天的完整資料，以及明天的預報（只有平日/週末與事件，沒有人數）
    const sc = game.schedule[game.day];
    const mix = {}; let total = 0;
    for (const c of E.CTYPES) { mix[c] = sc[c]; total += sc[c]; }
    const today = { day: sc.day, kind: sc.kind, event: sc.event, mix, total };
    let forecast = null;
    if (game.day + 1 < game.schedule.length) { const nx = game.schedule[game.day + 1]; forecast = { day: nx.day, kind: nx.kind, event: nx.event }; }
    return { today, forecast };
  }
  const pubState = (s) => ({ cash: s.cash, debt: s.debt, score: s.cash - s.debt, rep: s.rep, equip: s.equip, boycott: s.boycott });
  function turnMsg(game, i, gameNo, last) {
    const d = dayInfo(game);
    return { type: 'turn', game: gameNo, day: game.day + 1, days_left: game.rules.days - game.day, today: d.today, forecast: d.forecast,
      me: pubState(game.states[i]), opp: pubState(game.states[1 - i]), last_day: viewFor(last, i) };
  }
  function startMsg(games, oppName, limits) {
    return { type: 'match_start', games, rules: E.RULES, opp_name: oppName, turn_timeout_ms: (limits || LIMITS).turnMs };
  }

  // 依回覆與耗時記帳；回傳可用的回覆（或 null）
  function judge(box, r, limitMs, limits) {
    const L = limits || LIMITS;
    if (!r) r = { res: null, ms: 0, error: 'dead' };
    let ok = !!r.res && !r.error;
    if (ok && r.ms > limitMs) { ok = false; r.error = 'timeout'; }
    if (ok) { box.strikes = 0; return r.res; }
    if (box.dead && r.error === 'dead') return null;
    box.faults++; box.strikes++;
    if (box.strikes >= L.maxStrikes && !box.dead) box.dead = '連續 ' + L.maxStrikes + ' 次逾時或格式錯誤，判定掛機';
    return null;
  }

  // ------------------------------------------------------------------ 對局
  // 產生器版本：每次 yield 一個 { box, msg, reply }，由外部（同步或非同步）送出並把結果傳回來。
  // opts：{ games=5, seed=1, playAll=false, record=true, limits }
  function* matchSteps(boxes, opts) {
    opts = opts || {};
    const games = opts.games || 5, seed = opts.seed === undefined ? 1 : opts.seed, L = opts.limits || LIMITS;
    const R = E.RULES;
    for (let i = 0; i < 2; i++) {
      const b = boxes[i];
      const r = judge(b, yield { box: b, msg: startMsg(games, boxes[1 - i].name, L), reply: true }, L.readyMs, L);
      if (!r) { if (!b.dead) b.dead = '沒有在時限內回覆 ready'; }
      else { b.model = String(r.model || '').slice(0, 30); b.declare = String(r.declare || '').slice(0, 60); b.strikes = 0; }
    }
    const wins = [0, 0], need = Math.floor(games / 2) + 1, outGames = [];
    for (let g = 0; g < games; g++) {
      if (!opts.playAll && Math.max(wins[0], wins[1]) >= need) break;
      const gseed = seed * 101 + g;
      const game = new E.Game(gseed);
      for (let i = 0; i < 2; i++) yield { box: boxes[i], msg: { type: 'game_start', game: g + 1, wins_me: wins[i], wins_opp: wins[1 - i] }, reply: false };
      let last = null;
      while (!game.over) {
        const acts = [], say = [];
        for (let i = 0; i < 2; i++) {
          const b = boxes[i];
          const r = b.dead ? null : judge(b, yield { box: b, msg: turnMsg(game, i, g + 1, last), reply: true }, L.turnMs, L);
          acts.push(r || E.emptyAction());
          say.push(r && typeof r.say === 'string' ? r.say.slice(0, 40) : (r ? '' : '（沒有回應…）'));
        }
        last = game.step(acts);
        last.say = say;
      }
      const sc = game.scores(), w = game.winner();
      if (w >= 0) wins[w]++;
      for (let i = 0; i < 2; i++) {
        yield { box: boxes[i], reply: false, msg: { type: 'game_end', game: g + 1, my_score: sc[i], opp_score: sc[1 - i],
          result: w < 0 ? 'draw' : (w === i ? 'win' : 'lose'), last_day: viewFor(last, i) } };
      }
      outGames.push({ seed: gseed, schedule: game.schedule, days: opts.record === false ? [] : game.logs, scores: sc, winner: w });
    }
    for (let i = 0; i < 2; i++) yield { box: boxes[i], msg: { type: 'match_end' }, reply: false };
    const mw = wins[0] > wins[1] ? 0 : wins[1] > wins[0] ? 1 : -1;
    return { version: 2, game: 'night-market',
      bots: boxes.map((b) => ({ name: b.name, model: b.model, declare: b.declare, faults: b.faults, dead: !!b.dead, deadReason: b.dead || null,
        maxMs: +b.maxMs.toFixed(2), avgMs: +(b.totalMs / Math.max(1, b.calls)).toFixed(3) })),
      rules: R, games: outGames, wins, winner: mw };
  }

  // 同步執行（同行程沙盒；瀏覽器與 Node 快速模式）
  function runMatch(boxes, opts) {
    const it = matchSteps(boxes, opts);
    let st = it.next();
    while (!st.done) { const q = st.value; st = it.next(q.box.dead ? null : q.box.send(q.msg, q.reply)); }
    return st.value;
  }
  // 非同步執行（獨立行程版：box.send 回傳 Promise）
  async function runMatchAsync(boxes, opts) {
    const it = matchSteps(boxes, opts);
    let st = it.next();
    while (!st.done) { const q = st.value; st = it.next(q.box.dead ? null : await q.box.send(q.msg, q.reply)); }
    return st.value;
  }
  // 直接給原始碼：sources = [紅方, 藍方]，names = [名字, 名字]
  function runSources(sources, names, opts) {
    opts = opts || {};
    const seed = opts.seed === undefined ? 1 : opts.seed;
    const boxes = sources.map((src, i) => makeBox(src, { name: (names && names[i]) || 'bot' + i, seed: seed + ':' + i, trusted: opts.trusted }));
    return runMatch(boxes, opts);
  }

  return { LIMITS, makeBox, hashSeed, seededRandom, viewFor, dayInfo, pubState, turnMsg, startMsg, judge, matchSteps, runMatch, runMatchAsync, runSources };
});
