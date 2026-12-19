// 迴轉壽司大胃王（Kaiten Sushi Arena）— 裁判引擎。
// 純邏輯、零依賴；Node（require）與瀏覽器（<script> / Worker importScripts）共用同一份。
// 所有規則參數集中在 CONFIG 與 MENU，調整數值只改這裡（並同步改 規則/ 內的文件）。
(function (G) {
  'use strict';

  const CONFIG = {
    PLAYERS: 4,
    BELT_LENGTH: 24,
    MAX_TURNS: 120,
    SEAT_POS: [2, 8, 14, 20],
    MAIN_OUTLET: 0,
    REFILL_OUTLET: 11,
    REFILL_RATE: 1.0,
    MAX_FULLNESS: 100,
    DIGEST: 3,
    TEA_RELIEF: 30,
    TEA_CD: 1,
    HOT_AGE: 5,
    COMBO_BONUS: 40,
    FATIGUE: [1.0, 0.75, 0.5],
    SPECIALS_PER_GAME: 8,
    SPECIAL_SEAT_COUNT: [1, 2, 2, 3],
    SPECIAL_NOTICE: 1,
    SPECIAL_FIRST_TURN: 10,
    SPECIAL_LAST_TURN: 110,
    SPECIAL_MIN_GAP: 8,
    // 執行時間限制（毫秒）
    INIT_LIMIT_MS: 500,
    HARD_LIMIT_MS: 100,
    TIME_BANK_MS: 1500,
    FAULT_LIMIT: 5,
  };

  // weight：出現權重（%）。code：回放檔裡的單字元代號。
  const MENU = {
    cucumber:    { id: 'cucumber',    name: '小黃瓜細卷',   color: 'GREEN',   score: 12, vol: 8,  cd: 0, isHot: false, hotCd: 0, weight: 18, code: 'c' },
    tamago:      { id: 'tamago',      name: '厚燒玉子',     color: 'GREEN',   score: 28, vol: 14, cd: 1, isHot: false, hotCd: 1, weight: 18, code: 't' },
    salmon:      { id: 'salmon',      name: '鮮切鮭魚',     color: 'RED',     score: 36, vol: 18, cd: 1, isHot: false, hotCd: 1, weight: 24, code: 's' },
    otoro:       { id: 'otoro',       name: '黑鮪魚大腹',   color: 'RED',     score: 68, vol: 30, cd: 2, isHot: false, hotCd: 2, weight: 14, code: 'o' },
    wagyu:       { id: 'wagyu',       name: '炙燒和牛',     color: 'GOLD',    score: 75, vol: 26, cd: 2, isHot: true,  hotCd: 4, weight: 14, code: 'w' },
    uni:         { id: 'uni',         name: '極上馬糞海膽', color: 'GOLD',    score: 85, vol: 16, cd: 2, isHot: false, hotCd: 2, weight: 12, code: 'u' },
    special_don: { id: 'special_don', name: '特製海鮮丼',   color: 'RAINBOW', score: 70, vol: 20, cd: 1, isHot: false, hotCd: 1, weight: 0,  code: 'D' },
  };
  const SPECIAL_ID = 'special_don';
  // 平衡拉丁方陣（Williams design）：每列是一局 seatId 0~3 坐的選手（0~3）
  const WILLIAMS = [[0, 1, 3, 2], [1, 2, 0, 3], [2, 3, 1, 0], [3, 0, 2, 1]];
  const RANK_POINTS = [4, 2, 1, 0];

  // ---------- 亂數：每個序列從主種子衍生自己的子種子 ----------
  function xmur3(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    return function () { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return (h ^= h >>> 16) >>> 0; };
  }
  function mulberry32(a) {
    return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const subSeed = (seed, label) => xmur3(String(seed) + '/' + label)();
  const rngFor = (seed, label) => mulberry32(subSeed(seed, label));

  function makeConfig(overrides) {
    const cfg = Object.assign({}, CONFIG, overrides || {});
    const menu = {};
    for (const id in MENU) menu[id] = Object.assign({}, MENU[id], overrides && overrides.MENU && overrides.MENU[id]);
    cfg.MENU = menu;
    return cfg;
  }
  function pickSeq(rng, menu, n, weightKey) {
    const ids = Object.keys(menu).filter(id => (menu[id][weightKey] !== undefined ? menu[id][weightKey] : menu[id].weight) > 0);
    const w = ids.map(id => (menu[id][weightKey] !== undefined ? menu[id][weightKey] : menu[id].weight));
    const total = w.reduce((a, b) => a + b, 0), out = [];
    for (let i = 0; i < n; i++) {
      let r = rng() * total, k = 0;
      while (k < ids.length - 1 && r >= w[k]) { r -= w[k]; k++; }
      out.push(ids[k]);
    }
    return out;
  }
  function specialSchedule(seed, cfg) {
    const rng = rngFor(seed, 'special'), n = cfg.SPECIALS_PER_GAME, gap = cfg.SPECIAL_MIN_GAP;
    const seats = [];
    cfg.SPECIAL_SEAT_COUNT.forEach((c, s) => { for (let i = 0; i < c; i++) seats.push(s); });
    for (let i = seats.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = seats[i]; seats[i] = seats[j]; seats[j] = t; }
    // 在 [FIRST, LAST] 內抽 n 個回合，任兩張至少間隔 gap：先抽不重複的 y 再攤開
    const span = cfg.SPECIAL_LAST_TURN - cfg.SPECIAL_FIRST_TURN - (n - 1) * (gap - 1);
    const ys = [];
    while (ys.length < n) { const y = Math.floor(rng() * (span + 1)); if (ys.indexOf(y) < 0) ys.push(y); }
    ys.sort((a, b) => a - b);
    return ys.map((y, i) => ({ turn: cfg.SPECIAL_FIRST_TURN + y + i * (gap - 1), targetSeat: seats[i], plate: SPECIAL_ID }));
  }

  function makePlate(cfg, id, age, target) {
    const m = cfg.MENU[id];
    return { id: m.id, color: m.color, score: m.score, vol: m.vol, cd: m.cd, isHot: m.isHot, hotCd: m.hotCd, age: age,
      special: target !== undefined && target !== null, target: target !== undefined && target !== null ? target : null };
  }
  // 回放用的輸送帶編碼：每格「代號+age」，特製盤再加「>目標座位」，空格為空字串，以逗號分隔
  function encodeBelt(cfg, belt) {
    return belt.map(p => (p ? cfg.MENU[p.id].code + p.age + (p.special ? '>' + p.target : '') : '')).join(',');
  }
  function decodeBelt(cfg, str) {
    const byCode = {};
    for (const id in cfg.MENU) byCode[cfg.MENU[id].code] = id;
    return str.split(',').map(s => {
      if (!s) return null;
      const m = s.match(/^(.)(\d+)(?:>(\d))?$/);
      return makePlate(cfg, byCode[m[1]], +m[2], m[3] === undefined ? null : +m[3]);
    });
  }

  // ---------- 對局 ----------
  function newGame(seed, overrides, seats) {
    const cfg = makeConfig(overrides);
    const g = {
      seed: seed, cfg: cfg, turn: -1, over: false,
      belt: new Array(cfg.BELT_LENGTH).fill(null),
      seq: {
        main: pickSeq(rngFor(seed, 'main'), cfg.MENU, cfg.MAX_TURNS, 'weight'),
        refill: pickSeq(rngFor(seed, 'refill'), cfg.MENU, cfg.MAX_TURNS, 'refillWeight'),
        refillRoll: (function () { const r = rngFor(seed, 'refillRoll'), a = []; for (let i = 0; i < cfg.MAX_TURNS; i++) a.push(r()); return a; })(),
      },
      specials: specialSchedule(seed, cfg),
      players: [], need: [], cur: null,
    };
    const opening = pickSeq(rngFor(seed, 'opening'), cfg.MENU, cfg.BELT_LENGTH, 'weight');
    for (let i = 0; i < cfg.BELT_LENGTH; i++) g.belt[i] = makePlate(cfg, opening[i], i);
    for (let s = 0; s < cfg.PLAYERS; s++) g.players.push({
      id: s, seatPos: cfg.SEAT_POS[s], score: 0, fullness: 0, cd: 0, lastColor: null, sameColorStreak: 0, comboColors: [], comboWild: 0,
      stats: { plates: 0, eaten: {}, combos: 0, comboPoints: 0, teas: 0, hotEats: 0, steals: 0, stolen: 0, ownSpecials: 0, targetedSpecials: 0,
        invalidEats: 0, badActions: 0, timeouts: 0, errors: 0, waits: 0, decisions: 0, forced: null },
    });
    for (const sp of g.specials) g.players[sp.targetSeat].stats.targetedSpecials++;
    const cfgOut = Object.assign({}, cfg);
    g.replay = {
      version: 2, game: 'kaiten-sushi-arena', seed: seed, config: cfgOut,
      seats: (seats || []).map((s, i) => Object.assign({ seatId: i }, s)),
      initialBelt: opening.slice(), specials: g.specials.map(s => ({ turn: s.turn, targetSeat: s.targetSeat })),
      turns: [], final: null,
    };
    return g;
  }

  // 步驟 1~4：推進、主出餐、補餐、特製訂單。回傳本回合需要決策的座位。
  function beginTurn(g) {
    const cfg = g.cfg, L = cfg.BELT_LENGTH, t = ++g.turn;
    const rec = { turn: t, spawn: { main: null, refill: null, special: null }, belt: '', actions: [], events: [], players: null };
    for (let i = L - 1; i > 0; i--) { g.belt[i] = g.belt[i - 1]; if (g.belt[i]) g.belt[i].age++; }
    g.belt[cfg.MAIN_OUTLET] = makePlate(cfg, g.seq.main[t], 0);
    rec.spawn.main = g.seq.main[t];
    if (!g.belt[cfg.REFILL_OUTLET] && g.seq.refillRoll[t] < cfg.REFILL_RATE) {
      g.belt[cfg.REFILL_OUTLET] = makePlate(cfg, g.seq.refill[t], 0);
      rec.spawn.refill = g.seq.refill[t];
    }
    for (const sp of g.specials) {
      if (sp.turn === t) {
        const pos = cfg.SEAT_POS[sp.targetSeat], old = g.belt[pos];
        g.belt[pos] = makePlate(cfg, sp.plate, 0, sp.targetSeat);
        rec.spawn.special = { seat: sp.targetSeat, plate: sp.plate, replaced: old ? old.id : null };
        rec.events.push({ type: 'special_drop', seat: sp.targetSeat, plate: sp.plate, replaced: old ? old.id : null });
      } else if (sp.turn === t + cfg.SPECIAL_NOTICE) {
        rec.events.push({ type: 'special_notice', seat: sp.targetSeat, turn: sp.turn, plate: sp.plate });
      }
    }
    rec.belt = encodeBelt(cfg, g.belt);
    g.need = [];
    for (const p of g.players) {
      if (p.cd > 0) { p.cd--; rec.actions.push(null); } else { g.need.push(p.id); rec.actions.push('WAIT'); }
    }
    g.cur = rec;
    return g.need;
  }

  function stateFor(g, seat, timeBankMs) {
    const cfg = g.cfg, t = g.turn;
    return {
      turn: t, maxTurns: cfg.MAX_TURNS, myId: seat, beltLength: cfg.BELT_LENGTH, seatPositions: cfg.SEAT_POS.slice(),
      mainOutlet: cfg.MAIN_OUTLET, refillOutlet: cfg.REFILL_OUTLET,
      belt: g.belt.map(p => (p ? Object.assign({}, p) : null)),
      players: g.players.map(p => ({ id: p.id, seatPos: p.seatPos, score: p.score, fullness: p.fullness, maxFullness: cfg.MAX_FULLNESS,
        cd: p.cd, lastColor: p.lastColor, sameColorStreak: p.sameColorStreak, comboColors: p.comboColors.slice(), comboWild: p.comboWild })),
      upcomingSpecials: g.specials.filter(s => s.turn > t && s.turn <= t + cfg.SPECIAL_NOTICE).map(s => {
        const m = cfg.MENU[s.plate];
        return { turn: s.turn, targetSeat: s.targetSeat, plate: { id: m.id, color: m.color, score: m.score, vol: m.vol, cd: m.cd } };
      }),
      timeBankMs: timeBankMs === undefined ? cfg.TIME_BANK_MS : timeBankMs,
    };
  }
  function infoFor(g, seat) {
    const cfg = g.cfg, menu = {};
    for (const id in cfg.MENU) { const m = cfg.MENU[id]; menu[id] = { id: m.id, name: m.name, color: m.color, score: m.score, vol: m.vol, cd: m.cd, isHot: m.isHot, hotCd: m.hotCd, weight: m.weight }; }
    const config = {};
    for (const k in cfg) if (k !== 'MENU') config[k] = Array.isArray(cfg[k]) ? cfg[k].slice() : cfg[k];
    return { myId: seat, seatPositions: cfg.SEAT_POS.slice(), beltLength: cfg.BELT_LENGTH, maxTurns: cfg.MAX_TURNS, menu: menu, config: config };
  }

  // 步驟 6~7：同步結算＋消化。actions[seat] 為機器人回傳值；extraEvents 為驅動層補上的超時／例外事件。
  function resolveTurn(g, actions, extraEvents) {
    const cfg = g.cfg, rec = g.cur, ev = rec.events;
    if (extraEvents) for (const e of extraEvents) {
      ev.push(e);
      const st = g.players[e.seat].stats;
      if (e.type === 'timeout') st.timeouts++; else if (e.type === 'error') st.errors++;
      else if (e.type === 'bank_exhausted' || e.type === 'init_fail' || e.type === 'fault_limit') st.forced = st.forced || e.type;
    }
    for (const s of g.need) {
      const p = g.players[s], st = p.stats;
      let a = actions[s];
      st.decisions++;
      if (a !== 'EAT' && a !== 'WAIT' && a !== 'TEA') {
        if (a !== undefined && a !== null || !(extraEvents || []).some(e => e.seat === s)) { st.badActions++; ev.push({ type: 'bad_action', seat: s, got: String(a).slice(0, 40) }); }
        a = 'WAIT';
      }
      rec.actions[s] = a;
      if (a === 'TEA') {
        const before = p.fullness;
        p.fullness = Math.max(0, p.fullness - cfg.TEA_RELIEF); p.lastColor = null; p.sameColorStreak = 0; p.cd = cfg.TEA_CD;
        st.teas++; ev.push({ type: 'tea', seat: s, relief: before - p.fullness });
      } else if (a === 'EAT') {
        const plate = g.belt[p.seatPos];
        if (!plate || p.fullness + plate.vol > cfg.MAX_FULLNESS) {
          st.invalidEats++; ev.push({ type: 'invalid_eat', seat: s, plate: plate ? plate.id : null, reason: plate ? 'full' : 'empty' });
          continue;
        }
        const hot = plate.isHot && plate.age <= cfg.HOT_AGE;
        let mult = 1;
        if (plate.color === 'RAINBOW') { p.lastColor = null; p.sameColorStreak = 0; p.comboWild++; }
        else {
          p.sameColorStreak = plate.color === p.lastColor ? p.sameColorStreak + 1 : 1;
          p.lastColor = plate.color;
          mult = cfg.FATIGUE[Math.min(p.sameColorStreak, cfg.FATIGUE.length) - 1];
          if (p.comboColors.indexOf(plate.color) < 0) p.comboColors.push(plate.color);
        }
        const gain = Math.floor(plate.score * mult);
        p.score += gain; p.fullness += plate.vol; p.cd = hot ? plate.hotCd : plate.cd;
        g.belt[p.seatPos] = null;
        st.plates++; st.eaten[plate.id] = (st.eaten[plate.id] || 0) + 1;
        ev.push({ type: 'eat', seat: s, plate: plate.id, gain: gain, base: plate.score, fatigue: mult, hot: hot, age: plate.age, cd: p.cd });
        if (hot) { st.hotEats++; ev.push({ type: 'hot_eat', seat: s, plate: plate.id }); }
        if (plate.special) {
          if (plate.target === s) st.ownSpecials++;
          else { st.steals++; g.players[plate.target].stats.stolen++; ev.push({ type: 'special_steal', seat: s, from: plate.target, plate: plate.id }); }
        }
        if (p.comboColors.length + p.comboWild >= 3) {
          p.score += cfg.COMBO_BONUS; p.comboColors = []; p.comboWild = 0;
          st.combos++; st.comboPoints += cfg.COMBO_BONUS; ev.push({ type: 'combo', seat: s, bonus: cfg.COMBO_BONUS });
        }
      } else st.waits++;
    }
    for (const p of g.players) p.fullness = Math.max(0, p.fullness - cfg.DIGEST);
    rec.players = g.players.map(p => ({ score: p.score, fullness: p.fullness, cd: p.cd, streak: p.sameColorStreak, lastColor: p.lastColor,
      comboColors: p.comboColors.slice(), comboWild: p.comboWild }));
    g.replay.turns.push(rec);
    if (g.turn >= cfg.MAX_TURNS - 1) {
      g.over = true;
      const scores = g.players.map(p => p.score);
      g.replay.final = { scores: scores, rank: scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a] || a - b), stats: g.players.map(p => p.stats) };
    }
    return rec;
  }

  // ---------- 時間限制（Node 與瀏覽器的驅動層共用） ----------
  function makeLimiter(cfg) {
    const L = { cfg: cfg, bank: [], faults: [], dead: [], initMs: [], maxMs: [], totalMs: [], calls: [], bankUsed: [], lastError: [] };
    for (let i = 0; i < cfg.PLAYERS; i++) { L.bank.push(cfg.TIME_BANK_MS); L.faults.push(0); L.dead.push(null); L.initMs.push(0); L.maxMs.push(0); L.totalMs.push(0); L.calls.push(0); L.bankUsed.push(0); L.lastError.push(null); }
    L.init = function (s, r) { L.initMs[s] = r.ms || 0; if (!r.ok) { L.dead[s] = 'init_fail'; L.lastError[s] = r.error || 'init failed'; } };
    L.budget = function (s, turn) { return turn === 0 ? Math.max(1, cfg.INIT_LIMIT_MS - L.initMs[s]) : cfg.HARD_LIMIT_MS; };
    // r = { action, ms, fault: null | 'timeout' | 'error', error }；回傳 { action, events }
    L.after = function (s, turn, r) {
      const ev = [];
      let action = r.action;
      L.calls[s]++; L.totalMs[s] += r.ms; if (r.ms > L.maxMs[s]) L.maxMs[s] = r.ms;
      if (turn === 0) {
        if (L.initMs[s] + r.ms > cfg.INIT_LIMIT_MS || r.fault === 'timeout') { L.dead[s] = 'init_fail'; ev.push({ type: 'init_fail', seat: s, ms: Math.round(L.initMs[s] + r.ms) }); return { action: 'WAIT', events: ev }; }
      } else {
        L.bank[s] -= r.ms; L.bankUsed[s] += r.ms;
        if (!r.fault && r.ms > cfg.HARD_LIMIT_MS) r = { action: r.action, ms: r.ms, fault: 'timeout' };
      }
      if (r.fault) {
        L.faults[s]++; action = 'WAIT'; if (r.error) L.lastError[s] = r.error;
        ev.push(r.fault === 'timeout' ? { type: 'timeout', seat: s, ms: Math.round(r.ms) } : { type: 'error', seat: s, message: String(r.error || '').slice(0, 200) });
        if (L.faults[s] >= cfg.FAULT_LIMIT) { L.dead[s] = 'fault_limit'; ev.push({ type: 'fault_limit', seat: s }); }
      }
      if (turn > 0 && L.bank[s] <= 0 && !L.dead[s]) { L.dead[s] = 'bank_exhausted'; ev.push({ type: 'bank_exhausted', seat: s }); }
      return { action: action, events: ev };
    };
    L.summary = function () {
      return L.calls.map((c, s) => ({ calls: c, avgMs: c ? L.totalMs[s] / c : 0, maxMs: L.maxMs[s], bankUsedMs: L.bankUsed[s], initMs: L.initMs[s], faults: L.faults[s], dead: L.dead[s], lastError: L.lastError[s] }));
    };
    return L;
  }

  // bots[seat]：{ init(info, rngSeed) -> {ok, ms, error}, decide(state, budgetMs) -> {action, ms, fault, error} }
  function runGame(seed, bots, opts) {
    opts = opts || {};
    const g = newGame(seed, opts.config, opts.seats), L = makeLimiter(g.cfg);
    for (let s = 0; s < g.cfg.PLAYERS; s++) {
      L.init(s, bots[s].init(infoFor(g, s), subSeed(seed, 'bot' + s)));
      if (L.dead[s]) g.players[s].stats.forced = 'init_fail';
    }
    while (!g.over) {
      const need = beginTurn(g), actions = [], extra = [];
      for (const s of need) {
        if (L.dead[s]) { actions[s] = 'WAIT'; continue; }
        const out = L.after(s, g.turn, bots[s].decide(stateFor(g, s, Math.max(0, L.bank[s])), L.budget(s, g.turn)));
        actions[s] = out.action;
        for (const e of out.events) extra.push(e);
      }
      resolveTurn(g, actions, extra);
    }
    g.replay.timing = L.summary();
    return g.replay;
  }
  // 非同步版（瀏覽器：Worker 機器人與人類玩家）。hooks.onBegin(g)、hooks.onTurn(rec, g) 可用來即時繪製。
  async function runGameAsync(seed, bots, opts) {
    opts = opts || {};
    const g = newGame(seed, opts.config, opts.seats), L = makeLimiter(g.cfg);
    if (opts.onCreate) opts.onCreate(g);
    const inits = await Promise.all(bots.map((b, s) => b.init(infoFor(g, s), subSeed(seed, 'bot' + s))));
    inits.forEach((r, s) => { L.init(s, r); if (L.dead[s]) g.players[s].stats.forced = 'init_fail'; });
    while (!g.over) {
      if (opts.cancelled && opts.cancelled()) return null;
      const need = beginTurn(g), actions = [], extra = [];
      if (opts.onBegin) await opts.onBegin(g);
      const outs = await Promise.all(need.map(s => (L.dead[s] ? null : bots[s].decide(stateFor(g, s, Math.max(0, L.bank[s])), L.budget(s, g.turn)))));
      need.forEach((s, i) => {
        if (!outs[i]) { actions[s] = 'WAIT'; return; }
        const out = L.after(s, g.turn, outs[i]);
        actions[s] = out.action;
        for (const e of out.events) extra.push(e);
      });
      const rec = resolveTurn(g, actions, extra);
      if (opts.onTurn) await opts.onTurn(rec, g);
    }
    g.replay.timing = L.summary();
    return g.replay;
  }

  // 把選手的 ES Module 寫法轉成可在沙盒內執行的指派式
  function transformSource(src) {
    if (!/\bexport\s+default\b/.test(src)) throw new Error('找不到 export default（bot.js 必須以 export default 匯出一個類別）');
    return src.replace(/\bexport\s+default\b/, 'globalThis.__Bot =');
  }
  // 預估吃下某盤的得分（人類模式提示、工具共用）
  function previewEat(cfg, player, plate) {
    if (!plate) return null;
    let mult = 1, streak = 0;
    if (plate.color !== 'RAINBOW') { streak = plate.color === player.lastColor ? player.sameColorStreak + 1 : 1; mult = cfg.FATIGUE[Math.min(streak, cfg.FATIGUE.length) - 1]; }
    const colors = player.comboColors.length + (plate.color !== 'RAINBOW' && player.comboColors.indexOf(plate.color) < 0 ? 1 : 0);
    const wild = player.comboWild + (plate.color === 'RAINBOW' ? 1 : 0);
    const combo = colors + wild >= 3;
    const hot = plate.isHot && plate.age <= cfg.HOT_AGE;
    return { gain: Math.floor(plate.score * mult), mult: mult, combo: combo, total: Math.floor(plate.score * mult) + (combo ? cfg.COMBO_BONUS : 0),
      hot: hot, cd: hot ? plate.hotCd : plate.cd, fits: player.fullness + plate.vol <= cfg.MAX_FULLNESS };
  }

  const API = { CONFIG, MENU, SPECIAL_ID, WILLIAMS, RANK_POINTS, xmur3, mulberry32, subSeed, rngFor, makeConfig, makePlate, encodeBelt, decodeBelt,
    specialSchedule, newGame, beginTurn, stateFor, infoFor, resolveTurn, makeLimiter, runGame, runGameAsync, transformSource, previewEat };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.SUSHI = API;
})(typeof self !== 'undefined' ? self : this);
