// 肉搜大作戰（大數據肉搜：匿名軌跡大逃殺）— 裁判引擎。
// 純 JavaScript、零相依、不碰 DOM；Node.js 與瀏覽器（含 Worker）共用同一份。
// 確定性：同一個種子 + 同一串動作，一定得到同一場比賽。引擎內不使用 Math.random()。
(function (G) {
  'use strict';

  // ============================ 規則參數（全部集中在這裡） ============================
  const CONFIG = {
    MAP: 16,                 // 地圖邊長，座標 0..15
    DAYS: 5,
    TURNS_PER_DAY: 36,       // turnInDay 0..29 白天，30..35 夜晚
    DAY_TURNS: 30,
    SLEEP_REQ: 2,            // 夜晚要在家累計停留的回合數
    LOOP_MAX: 26,            // 每日任務路線「家→A→B→家」的最長步數
    PLAYERS: 6,
    NPCS: 30,
    HOUSES: 30,
    BATTERY_MAX: 4,
    NPC_DROP_RATE: 0.04,     // NPC 每回合開始斷訊的機率（斷 1~3 回合）
    NPC_MOVES_PER_DAY: 3,    // 每天換日時搬家的 NPC 數
    NPC_IDLE_RATE: 0.10,     // NPC 當天不出門的機率
    SCORE_CHECKIN: 100,
    SCORE_DAILY_BONUS: 50,
    SCORE_NO_SLEEP: 120,     // 沒睡滿的扣分
    DOX_MIN: 100,            // 肉搜成功至少搶多少（不超過目標現有分數）
    DOX_RATE: 0.3,           // 肉搜成功搶走目標分數的比例
    DOX_FAIL: 150,           // 肉搜失敗扣分
    DOX_COOLDOWN: 12,        // 肉搜失敗後的冷卻回合數
    STEP_LIMIT_MS: 100,      // 每回合 step 的時間上限
    INIT_LIMIT_MS: 500,      // 載入程式 + createBot 的時間上限
    MAX_CONSEC_TIMEOUTS: 3,  // 連續逾時幾次就整局掛機
    DEBUG_MAX_BYTES: 4096,
    MAX_SOURCE_BYTES: 200 * 1024,
  };
  const LANDMARKS = [
    { id: 0, name: '公司', x: 3, y: 3 }, { id: 1, name: '醫院', x: 12, y: 3 }, { id: 2, name: '超商', x: 8, y: 8 },
    { id: 3, name: '夜市', x: 3, y: 12 }, { id: 4, name: '公園', x: 12, y: 12 },
  ];
  const MOVE_NAMES = ['STAY', 'UP', 'DOWN', 'LEFT', 'RIGHT'];
  const MOVE_D = { STAY: [0, 0], UP: [0, -1], DOWN: [0, 1], LEFT: [-1, 0], RIGHT: [1, 0] };

  // ============================ 亂數 ============================
  function hashSeed(s) {
    if (typeof s === 'number' && isFinite(s)) return s >>> 0;
    s = String(s); let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  // 各用途獨立的子串流：新增功能不會讓舊回放的亂數錯位
  const STREAM = { MAP: 0x1B873593, NPC: 0x2545F491, DROP: 0x3C6EF372, SHUFFLE: 0x4F1BBCDC, TASK: 0x5A827999, MOVE: 0x6ED9EBA1, TRAIT: 0x7F4A7C15 };
  function shuffle(a, rnd) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  // ============================ H 工具函式（會原樣注入機器人的執行環境） ============================
  function makeH() {
    function xy(a) { return Array.isArray(a) ? { x: a[0], y: a[1] } : a; }
    function dist(a, b) { a = xy(a); b = xy(b); return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }
    function stepToward(from, to) {
      from = xy(from); to = xy(to);
      var dx = to.x - from.x, dy = to.y - from.y;
      if (!dx && !dy) return 'STAY';
      if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'RIGHT' : 'LEFT';
      return dy > 0 ? 'DOWN' : 'UP';
    }
    function countAt(dots, x, y) { var n = 0; for (var i = 0; i < dots.length; i++) if (dots[i][0] === x && dots[i][1] === y) n++; return n; }
    function dotsNear(dots, x, y, r) { var out = []; for (var i = 0; i < dots.length; i++) if (Math.abs(dots[i][0] - x) + Math.abs(dots[i][1] - y) <= r) out.push([dots[i][0], dots[i][1]]); return out; }
    function houseAt(houses, x, y) { for (var i = 0; i < houses.length; i++) if (houses[i].x === x && houses[i].y === y) return houses[i].id; return -1; }
    function eventsOf(events, type) { var out = []; for (var i = 0; i < events.length; i++) if (events[i].type === type) out.push(events[i]); return out; }
    return Object.freeze({ dist: dist, stepToward: stepToward, countAt: countAt, dotsNear: dotsNear, houseAt: houseAt, eventsOf: eventsOf });
  }
  const H = makeH();
  const H_SOURCE = '(' + makeH.toString() + ')()';
  const md = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);

  // ============================ 地圖 ============================
  function feasiblePairs(x, y, C) {
    const out = [];
    for (let a = 0; a < LANDMARKS.length; a++) for (let b = a + 1; b < LANDMARKS.length; b++) {
      const A = LANDMARKS[a], B = LANDMARKS[b];
      if (md(x, y, A.x, A.y) + md(A.x, A.y, B.x, B.y) + md(B.x, B.y, x, y) <= C.LOOP_MAX) out.push([a, b]);
    }
    return out;
  }
  function buildMap(C, rnd) {
    for (let attempt = 0; attempt < 500; attempt++) {
      const cells = [];
      for (let y = 0; y < C.MAP; y++) for (let x = 0; x < C.MAP; x++) cells.push([x, y]);
      shuffle(cells, rnd);
      const hs = [];
      for (const c of cells) {
        if (hs.length >= C.HOUSES) break;
        if (LANDMARKS.some(l => l.x === c[0] && l.y === c[1])) continue;
        if (hs.some(h => Math.max(Math.abs(h.x - c[0]), Math.abs(h.y - c[1])) < 2)) continue;
        if (feasiblePairs(c[0], c[1], C).length < 3) continue;
        hs.push({ x: c[0], y: c[1] });
      }
      if (hs.length === C.HOUSES) { hs.sort((a, b) => a.y - b.y || a.x - b.x); return hs.map((h, i) => ({ id: i, x: h.x, y: h.y })); }
    }
    throw new Error('無法產生住宅配置');
  }

  // ============================ 動作驗證 ============================
  function cleanDebug(d, C) {
    if (!d || typeof d !== 'object') return null;
    let s; try { s = JSON.stringify(d); } catch (e) { return null; }
    if (typeof s !== 'string' || s.length > C.DEBUG_MAX_BYTES) return null;
    const out = { suspectedHomes: {}, note: '' };
    if (typeof d.note === 'string') out.note = d.note.slice(0, 40);
    const sh = d.suspectedHomes;
    if (sh && typeof sh === 'object') for (let i = 0; i < C.PLAYERS; i++) {
      const v = sh['p' + i];
      if (v && typeof v === 'object' && Number.isInteger(v.houseId) && v.houseId >= 0 && v.houseId < C.HOUSES) {
        const c = typeof v.confidence === 'number' && isFinite(v.confidence) ? Math.max(0, Math.min(1, v.confidence)) : 0;
        out.suspectedHomes['p' + i] = { houseId: v.houseId, confidence: Math.round(c * 100) / 100 };
      }
    }
    return out;
  }

  // ============================ 一場比賽 ============================
  function createGame(seed, cfgOver) {
    const C = Object.assign({}, CONFIG, cfgOver || {});
    const s32 = hashSeed(seed);
    const R = {}; for (const k in STREAM) R[k] = mulberry32((s32 ^ STREAM[k]) >>> 0);
    const houses = buildMap(C, R.MAP);
    const pairs = houses.map(h => feasiblePairs(h.x, h.y, C));
    const TOTAL = C.DAYS * C.TURNS_PER_DAY;
    const pick = (arr, rnd) => arr[Math.floor(rnd() * arr.length)];

    // ---- 玩家 ----
    const homeOrder = shuffle(houses.map(h => h.id), R.MAP).slice(0, C.PLAYERS);
    const players = homeOrder.map((hid, i) => ({
      id: 'p' + i, x: houses[hid].x, y: houses[hid].y, homeId: hid, nextHomeId: null, battery: C.BATTERY_MAX, sleep: 0, cooldown: 0, score: 0, immune: false, on: true, tasks: [],
      stats: { checkins: 0, bonusDays: 0, noSleep: 0, doxOk: 0, doxFail: 0, doxxed: 0, gained: 0, lost: 0, airplane: 0, timeouts: 0, errors: 0, badActions: 0, disabled: false, firstDoxTurn: -1 },
    }));
    function assignTasks(p) { const pr = pick(pairs[p.homeId], R.TASK); const ab = R.TASK() < 0.5 ? [pr[0], pr[1]] : [pr[1], pr[0]]; p.tasks = ab.map(l => ({ landmarkId: l, done: false })); }
    players.forEach(assignTasks);

    // ---- NPC ----
    const npcs = [];
    for (let i = 0; i < C.NPCS; i++) {
      const hid = Math.floor(R.TRAIT() * C.HOUSES);
      npcs.push({ x: houses[hid].x, y: houses[hid].y, homeId: hid, on: true, drop: 0,
        eff: 0.85 + R.TRAIT() * 0.15, linger: 1 + Math.floor(R.TRAIT() * 4), homeBuffer: Math.floor(R.TRAIT() * 5), wander: R.TRAIT() * 0.3,
        targets: [], lingerLeft: 0, goHome: false, idle: false, wanderDecided: false });
    }
    function routeLen(h, seq) { let x = h.x, y = h.y, d = 0; for (const l of seq) { d += md(x, y, LANDMARKS[l].x, LANDMARKS[l].y); x = LANDMARKS[l].x; y = LANDMARKS[l].y; } return d + md(x, y, h.x, h.y); }
    function npcPlanDay(n) {
      const rnd = R.NPC, h = houses[n.homeId];
      n.targets = []; n.lingerLeft = 0; n.goHome = false; n.idle = false; n.wanderDecided = false;
      if (rnd() < C.NPC_IDLE_RATE) { n.idle = true; return; }
      const k = 1 + Math.floor(rnd() * 3);
      for (let tries = 0; tries < 12; tries++) {
        const seq = shuffle([0, 1, 2, 3, 4], rnd).slice(0, k);
        if (routeLen(h, seq) <= C.LOOP_MAX) { n.targets = seq; return; }
      }
      const one = [0, 1, 2, 3, 4].filter(l => routeLen(h, [l]) <= C.LOOP_MAX);
      if (one.length) n.targets = [pick(one, rnd)]; else n.idle = true;
    }
    function towardStep(x, y, tx, ty) { const dx = tx - x, dy = ty - y; if (!dx && !dy) return [0, 0]; if (Math.abs(dx) >= Math.abs(dy)) return [dx > 0 ? 1 : -1, 0]; return [0, dy > 0 ? 1 : -1]; }
    function randomStep(n, rnd) {
      const opts = [[0, -1], [0, 1], [-1, 0], [1, 0]].filter(d => n.x + d[0] >= 0 && n.x + d[0] < C.MAP && n.y + d[1] >= 0 && n.y + d[1] < C.MAP);
      return pick(opts, rnd);
    }
    function npcMove(n, left) {
      const rnd = R.NPC, h = houses[n.homeId];
      if (!n.goHome && md(n.x, n.y, h.x, h.y) + 2 + n.homeBuffer >= left) n.goHome = true;
      let d;
      if (n.goHome) d = towardStep(n.x, n.y, h.x, h.y);               // 趕回家時一定走最短路，保證睡得滿
      else if (n.lingerLeft > 0) { n.lingerLeft--; d = [0, 0]; }
      else if (n.idle) {                                                // 不出門：在家附近 3 格內閒晃
        if (rnd() < 0.5) d = [0, 0];
        else { d = randomStep(n, rnd); if (md(n.x + d[0], n.y + d[1], h.x, h.y) > 3) d = towardStep(n.x, n.y, h.x, h.y); }
      } else {
        if (!n.targets.length && !n.wanderDecided) { n.wanderDecided = true; if (rnd() < n.wander) n.targets.push(rnd() < 0.5 ? 3 : 4); }
        if (!n.targets.length) { n.goHome = true; d = towardStep(n.x, n.y, h.x, h.y); }
        else {
          const L = LANDMARKS[n.targets[0]];
          d = rnd() < n.eff ? towardStep(n.x, n.y, L.x, L.y) : randomStep(n, rnd);
          if (n.x + d[0] === L.x && n.y + d[1] === L.y) { n.targets.shift(); n.lingerLeft = n.linger - 1; }
        }
      }
      n.x += d[0]; n.y += d[1];
      if (n.drop > 0) { n.drop--; n.on = false; }
      else if (R.DROP() < C.NPC_DROP_RATE) { n.drop = Math.floor(R.DROP() * 3); n.on = false; }
      else n.on = true;
    }
    npcs.forEach(npcPlanDay);

    // ---- 狀態 ----
    const S = { turn: 0, over: false, dots: [], events: [], acts: null };
    const actionLog = [], debugLog = [], faultLog = [], lastDebug = new Array(C.PLAYERS).fill('null');
    function makeDots() {
      const d = [];
      for (const p of players) if (p.on) d.push([p.x, p.y]);
      for (const n of npcs) if (n.on) d.push([n.x, n.y]);
      S.dots = shuffle(d, R.SHUFFLE);
    }
    makeDots();

    function observe(i) {
      const p = players[i], tid = S.turn % C.TURNS_PER_DAY;
      return {
        turn: S.turn, day: Math.floor(S.turn / C.TURNS_PER_DAY) + 1, turnInDay: tid, isNight: tid >= C.DAY_TURNS, turnsLeftToday: C.TURNS_PER_DAY - tid, mapSize: C.MAP,
        landmarks: LANDMARKS.map(l => ({ id: l.id, name: l.name, x: l.x, y: l.y })),
        houses: houses.map(h => ({ id: h.id, x: h.x, y: h.y })),
        me: { id: p.id, x: p.x, y: p.y, homeId: p.homeId, nextHomeId: p.nextHomeId, battery: p.battery, sleepTurnsTonight: p.sleep, reportCooldown: p.cooldown, tasks: p.tasks.map(t => ({ landmarkId: t.landmarkId, done: t.done })) },
        scoreboard: players.map(q => ({ id: q.id, score: q.score, immune: q.immune })),
        dots: S.dots.map(d => [d[0], d[1]]),
        events: S.events.map(e => Object.assign({}, e)),
      };
    }

    function sanitize(raw, p, i) {
      const a = { move: 'STAY', airplane: false, report: null, debug: null };
      if (!raw || typeof raw !== 'object') { if (raw !== null && raw !== undefined) p.stats.badActions++; return a; }
      if (typeof raw.move === 'string' && MOVE_D[raw.move]) {
        const d = MOVE_D[raw.move], nx = p.x + d[0], ny = p.y + d[1];
        if (nx >= 0 && nx < C.MAP && ny >= 0 && ny < C.MAP) a.move = raw.move;
      }
      a.airplane = raw.airplane === true && p.battery > 0;
      const r = raw.report;
      if (r && typeof r === 'object' && typeof r.targetId === 'string' && /^p\d$/.test(r.targetId) && Number.isInteger(r.houseId) && r.houseId >= 0 && r.houseId < C.HOUSES) {
        const t = +r.targetId.slice(1);
        if (t < C.PLAYERS && t !== i && p.cooldown === 0) a.report = { target: t, houseId: r.houseId };
      }
      a.debug = cleanDebug(raw.debug, C);
      return a;
    }
    function newHomeFor() {
      const taken = {}; for (const q of players) { taken[q.homeId] = 1; if (q.nextHomeId !== null) taken[q.nextHomeId] = 1; }
      return pick(houses.filter(h => !taken[h.id]), R.MOVE).id;
    }

    // raw[i]：機器人回傳的原始動作（或 null）；faults[i]：'timeout' | 'error' | 'dead' | null
    function step(raw, faults) {
      if (S.over) return;
      const t = S.turn, tid = t % C.TURNS_PER_DAY, night = tid >= C.DAY_TURNS, events = [];
      faults = faults || [];
      const acts = players.map((p, i) => {
        if (faults[i] === 'timeout') { p.stats.timeouts++; faultLog.push([t, i, 'timeout']); }
        else if (faults[i] === 'error') { p.stats.errors++; faultLog.push([t, i, 'error']); }
        else if (faults[i] === 'dead') p.stats.disabled = true;
        return sanitize(faults[i] ? null : raw[i], p, i);
      });
      // 3. 扣電
      players.forEach((p, i) => { if (acts[i].airplane) { p.battery--; p.on = false; p.stats.airplane++; } else p.on = true; });
      // 4. 移動
      players.forEach((p, i) => { const d = MOVE_D[acts[i].move]; p.x += d[0]; p.y += d[1]; });
      for (const n of npcs) npcMove(n, C.TURNS_PER_DAY - tid);
      // 5. 打卡與睡眠
      for (const p of players) {
        if (p.on) for (const tk of p.tasks) {
          const L = LANDMARKS[tk.landmarkId];
          if (!tk.done && L.x === p.x && L.y === p.y) {
            tk.done = true; p.score += C.SCORE_CHECKIN; p.stats.checkins++;
            events.push({ turn: t, type: 'CHECKIN', playerId: p.id, landmarkId: tk.landmarkId });
            if (p.tasks.every(z => z.done)) { p.score += C.SCORE_DAILY_BONUS; p.stats.bonusDays++; }
          }
        }
        const h = houses[p.homeId];
        if (night && h.x === p.x && h.y === p.y && p.sleep < C.SLEEP_REQ) p.sleep++;
      }
      // 6. 舉報：先扣舊的冷卻，再結算（猜錯的人下一回合看到的冷卻是完整的 DOX_COOLDOWN）
      for (const p of players) if (p.cooldown > 0) p.cooldown--;
      const hits = {};
      players.forEach((p, i) => {
        const r = acts[i].report; if (!r) return;
        const T = players[r.target];
        if (T.immune) { acts[i].report = null; return; }                        // 免疫中：無效，不扣分、不入冷卻
        if (r.houseId === T.homeId) (hits[r.target] = hits[r.target] || []).push(i);
        else { p.score -= C.DOX_FAIL; p.cooldown = C.DOX_COOLDOWN; p.stats.doxFail++; events.push({ turn: t, type: 'DOX_FAIL', attackerId: p.id, targetId: T.id }); }
      });
      const snap = players.map(p => p.score);
      for (let ti = 0; ti < C.PLAYERS; ti++) {
        const att = hits[ti]; if (!att) continue;
        const T = players[ti], sc = snap[ti];
        const amount = sc > 0 ? Math.min(sc, Math.max(C.DOX_MIN, Math.floor(sc * C.DOX_RATE))) : 0, each = Math.floor(amount / att.length);
        T.score -= each * att.length; T.stats.lost += each * att.length; T.stats.doxxed++;
        const oldHome = T.homeId;
        T.immune = true; T.nextHomeId = newHomeFor();
        for (const ai of att) {
          const A = players[ai]; A.score += each; A.stats.gained += each; A.stats.doxOk++;
          if (A.stats.firstDoxTurn < 0) A.stats.firstDoxTurn = t;
          events.push({ turn: t, type: 'DOX_SUCCESS', attackerId: A.id, targetId: T.id, houseId: oldHome, amount: each });
        }
      }
      // 7. 換日
      if (tid === C.TURNS_PER_DAY - 1) {
        for (const p of players) {
          if (p.sleep < C.SLEEP_REQ) { p.score -= C.SCORE_NO_SLEEP; p.stats.noSleep++; events.push({ turn: t, type: 'NO_SLEEP', playerId: p.id }); }
          else p.battery = C.BATTERY_MAX;
        }
        if (t + 1 < TOTAL) {
          for (const p of players) {
            if (p.nextHomeId !== null) { p.homeId = p.nextHomeId; p.nextHomeId = null; p.x = houses[p.homeId].x; p.y = houses[p.homeId].y; }
            p.immune = false; p.sleep = 0; assignTasks(p);
          }
          const movers = shuffle(npcs.map((n, i) => i), R.MOVE).slice(0, C.NPC_MOVES_PER_DAY);
          for (const mi of movers) {
            const n = npcs[mi]; let nh = Math.floor(R.MOVE() * (C.HOUSES - 1)); if (nh >= n.homeId) nh++;
            n.homeId = nh; n.x = houses[nh].x; n.y = houses[nh].y;
          }
          npcs.forEach(npcPlanDay);
        }
      }
      // 8. 定位點與紀錄
      makeDots();
      S.events = events;
      S.acts = acts.map(a => ({ move: a.move, airplane: a.airplane, report: a.report ? { targetId: 'p' + a.report.target, houseId: a.report.houseId } : null }));
      actionLog.push(acts.map(a => [MOVE_NAMES.indexOf(a.move), a.airplane ? 1 : 0, a.report ? a.report.target : -1, a.report ? a.report.houseId : -1]));
      acts.forEach((a, i) => { const s = JSON.stringify(a.debug); if (s !== lastDebug[i]) { lastDebug[i] = s; debugLog.push([t, i, a.debug]); } });
      S.turn++;
      if (S.turn >= TOTAL) S.over = true;
    }

    // 上帝視角快照（給回放與測試用）
    function frame() {
      const t = S.turn - 1;
      return {
        turn: t, day: Math.floor(Math.max(0, t) / C.TURNS_PER_DAY) + 1, turnInDay: t < 0 ? -1 : t % C.TURNS_PER_DAY,
        players: players.map(p => ({ x: p.x, y: p.y, on: p.on, score: p.score, battery: p.battery, sleep: p.sleep, cooldown: p.cooldown, immune: p.immune, homeId: p.homeId, nextHomeId: p.nextHomeId, tasks: p.tasks.map(k => ({ landmarkId: k.landmarkId, done: k.done })) })),
        npcs: npcs.map(n => ({ x: n.x, y: n.y, on: n.on, homeId: n.homeId })),
        events: S.events.map(e => Object.assign({}, e)), acts: S.acts, dots: S.dots.length,
      };
    }
    function final() {
      const scores = players.map(p => p.score), stats = players.map(p => Object.assign({}, p.stats));
      return { scores: scores, places: placesOf(scores, stats), stats: stats };
    }
    return {
      config: C, seed: seed, seed32: s32, houses: houses, pairs: pairs, total: TOTAL, players: players, npcs: npcs,
      get turn() { return S.turn; }, get over() { return S.over; }, get dots() { return S.dots; }, get events() { return S.events; },
      observe: observe, step: step, frame: frame, final: final,
      record: function () { return { actions: actionLog, debug: debugLog, faults: faultLog }; },
    };
  }

  // 名次：分數高者前；同分比肉搜成功次數（多者勝）、被肉搜次數（少者勝）；再同則並列。回傳每位的名次（1 起算）。
  function cmpRank(sa, sb, ta, tb) { return (sb - sa) || (tb.doxOk - ta.doxOk) || (ta.doxxed - tb.doxxed); }
  function placesOf(scores, stats) {
    return scores.map((s, i) => 1 + scores.filter((s2, j) => j !== i && cmpRank(s, s2, stats[i], stats[j]) > 0).length);
  }

  // 同步跑完一場（Node 用）。bots[i] = { init(info) -> {ok,error}, step(obs, limitMs) -> {action, fault, error, ms} }
  function runGame(seed, bots, opts) {
    opts = opts || {};
    const g = createGame(seed, opts.config), C = g.config;
    const tm = bots.map(() => ({ calls: 0, totalMs: 0, maxMs: 0, lastError: null, initError: null })), dead = bots.map(() => false), consec = bots.map(() => 0);
    bots.forEach((b, i) => {
      const r = b.init({ seat: i, rngSeed: (g.seed32 + i) >>> 0, config: C });
      if (!r.ok) { dead[i] = true; tm[i].initError = tm[i].lastError = r.error || '初始化失敗'; }
    });
    while (!g.over) {
      const raw = [], faults = [];
      for (let i = 0; i < bots.length; i++) {
        if (dead[i]) { raw.push(null); faults.push('dead'); continue; }
        const r = bots[i].step(g.observe(i), C.STEP_LIMIT_MS);
        tm[i].calls++; tm[i].totalMs += r.ms; if (r.ms > tm[i].maxMs) tm[i].maxMs = r.ms;
        if (r.fault) { tm[i].lastError = r.error || r.fault; raw.push(null); faults.push(r.fault); }
        else { raw.push(r.action); faults.push(null); }
        consec[i] = r.fault === 'timeout' ? consec[i] + 1 : 0;
        if (consec[i] >= C.MAX_CONSEC_TIMEOUTS) dead[i] = true;
      }
      g.step(raw, faults);
    }
    return makeReplay(g, opts.seats, tm.map(x => ({ calls: x.calls, avgMs: x.calls ? x.totalMs / x.calls : 0, maxMs: x.maxMs, lastError: x.lastError, initError: x.initError })), opts.config);
  }
  function makeReplay(g, seats, timing, cfgOver) {
    const rec = g.record();
    return { version: 1, game: 'doxx-arena', seed: g.seed, config: cfgOver || null,
      seats: (seats || []).concat([]).slice(0, g.config.PLAYERS).map((s, i) => ({ id: String(s.id || 'p' + i), name: String(s.name || s.id || 'p' + i), kind: String(s.kind || 'bot') })),
      actions: rec.actions, debug: rec.debug, faults: rec.faults, final: g.final(), timing: timing || null };
  }

  // 把精簡回放（種子 + 動作）展開成逐回合的上帝視角畫面。載入的回放檔一律當資料檢查，不含可執行內容。
  function expand(rp) {
    if (!rp || typeof rp !== 'object' || rp.version !== 1 || rp.game !== 'doxx-arena') throw new Error('不是肉搜大作戰的回放檔');
    if (typeof rp.seed !== 'string' && typeof rp.seed !== 'number') throw new Error('回放檔缺少種子');
    let cfg = null;
    if (rp.config && typeof rp.config === 'object') { cfg = {}; for (const k in CONFIG) if (typeof rp.config[k] === 'number' && isFinite(rp.config[k])) cfg[k] = rp.config[k]; }
    const g = createGame(rp.seed, cfg), C = g.config;
    if (!Array.isArray(rp.actions) || rp.actions.length > g.total) throw new Error('回放檔的動作紀錄格式不對');
    const frames = [g.frame()];
    const dbg = Array.isArray(rp.debug) ? rp.debug : [], cur = new Array(C.PLAYERS).fill(null);
    let di = 0;
    const flt = {};
    if (Array.isArray(rp.faults)) for (const f of rp.faults) if (Array.isArray(f) && Number.isInteger(f[0]) && Number.isInteger(f[1])) (flt[f[0]] = flt[f[0]] || []).push({ seat: f[1], type: f[2] === 'timeout' ? 'timeout' : 'error' });
    frames[0].debug = cur.slice(); frames[0].faults = [];
    for (let t = 0; t < rp.actions.length; t++) {
      const row = rp.actions[t];
      if (!Array.isArray(row) || row.length !== C.PLAYERS) throw new Error('回放檔第 ' + t + ' 回合的動作格式不對');
      g.step(row.map(a => {
        if (!Array.isArray(a)) return null;
        return { move: MOVE_NAMES[a[0]] || 'STAY', airplane: a[1] === 1, report: Number.isInteger(a[2]) && a[2] >= 0 ? { targetId: 'p' + a[2], houseId: a[3] } : null };
      }), []);
      const f = g.frame();
      while (di < dbg.length && Array.isArray(dbg[di]) && dbg[di][0] <= t) { const e = dbg[di++]; if (Number.isInteger(e[1]) && e[1] >= 0 && e[1] < C.PLAYERS) cur[e[1]] = cleanDebug(e[2], C); }
      f.debug = cur.slice(); f.faults = flt[t] || [];
      frames.push(f);
    }
    const seats = [];
    for (let i = 0; i < C.PLAYERS; i++) { const s = (Array.isArray(rp.seats) && rp.seats[i]) || {}; seats.push({ id: String(s.id || 'p' + i).slice(0, 40), name: String(s.name || 'p' + i).slice(0, 40), kind: String(s.kind || 'bot').slice(0, 20) }); }
    const fin = g.final(), os = rp.final && Array.isArray(rp.final.stats) ? rp.final.stats : [];
    fin.stats.forEach((s, i) => { const q = os[i]; if (q && typeof q === 'object') { for (const key of ['timeouts', 'errors', 'badActions']) if (Number.isInteger(q[key]) && q[key] >= 0) s[key] = q[key]; s.disabled = q.disabled === true; } });   // 逾時與錯誤屬於原局的紀錄，重播時不重新判定
    return { seed: rp.seed, config: C, houses: g.houses, landmarks: LANDMARKS, seats: seats, frames: frames, final: fin, complete: g.over };
  }

  const API = { CONFIG: CONFIG, LANDMARKS: LANDMARKS, MOVE_NAMES: MOVE_NAMES, MOVE_D: MOVE_D, H: H, H_SOURCE: H_SOURCE, hashSeed: hashSeed, mulberry32: mulberry32, shuffle: shuffle,
    feasiblePairs: feasiblePairs, createGame: createGame, runGame: runGame, makeReplay: makeReplay, expand: expand, placesOf: placesOf, cleanDebug: cleanDebug };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.DOXX = API;
})(typeof self !== 'undefined' ? self : this);
