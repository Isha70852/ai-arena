// 夜市攤販大戰 Night Market Duel —— 純邏輯核心引擎（無 UI、無 I/O；Node 與瀏覽器共用）。
//
//   const E = require('./engine/engine.js');
//   const g = new E.Game(7);
//   while (!g.over) g.step([actionA, actionB]);
//   console.log(g.scores());
//
// 所有數值都在 RULES 裡。本檔與舊版 Python 引擎逐位元相同（同種子、同指令 → 同結果）。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NightEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PRODUCTS = ['tea', 'chicken', 'ribs'];
  const CTYPES = ['student', 'tourist', 'local'];

  const RULES = {
    days: 10,
    ticks: 100,
    start_cash: 1000,
    start_rep: 50,
    bailout_floor: 200,
    max_products: 3,
    max_qty: 300,
    noise: 8, // 每位客人對每個選項的個人口味誤差：均勻分布 ±noise
    products: {
      //         成本      基礎吸引力  製作工時     售價上限
      tea:     { cost: 20, base: 60, work: 1.0, max_price: 90,  name: '珍珠奶茶' },
      chicken: { cost: 45, base: 85, work: 2.5, max_price: 150, name: '大雞排' },
      ribs:    { cost: 60, base: 75, work: 1.5, max_price: 180, name: '藥燉排骨' },
    },
    customers: {
      student: { w_price: 1.0,  w_wait: 0.4, w_rep: 0.2, likes: 'chicken', name: '學生族' },
      tourist: { w_price: 0.45, w_wait: 2.8, w_rep: 0.5, likes: 'tea',     name: '觀光客' },
      local:   { w_price: 0.65, w_wait: 1.2, w_rep: 1.0, likes: 'ribs',    name: '在地熟客' },
    },
    like_bonus: 10,
    equip: {
      rate: [1.0, 1.4, 1.8],      // Lv1 / Lv2 / Lv3 每 tick 可消化的工時
      upgrade_cost: [400, 700],   // Lv1->2 / Lv2->3
    },
    skills: {
      SECURITY:   { cost: 180, refund_ratio: 0.5 },
      FLYERS:     { cost: 200, rep_bonus: 10 },
      FAKE_QUEUE: { cost: 150, work: 25.0, ticks: [1, 34, 67] },
      REPORT:     { cost: 350, tick: 35, close_ticks: 20, rep_loss: 4, boycott_days: 1 },
      MONOPOLY:   { cost: 220, cost_mult: 1.6 },
    },
    promo: { early_bird_until: 30, clearance_from: 71, clearance_left_ratio: 0.30 },
    inspection: { tick: 40, close_ticks: 25, fine: 250, boycott_days: 1, fail_below: 50, award_at: 65, award_rep: 10 },
    rep_rules: { sellout_bonus: 3, sellout_min_served: 40, waste_ratio: 0.30, waste_penalty: 2, recover_below: 50, recover: 2 },
    // 每一局依種子從下面的範圍產生一張十日排程（見 makeSchedule）。
    // 雙方拿到的是同一張；bot 只會在當天看到「今天」的完整資料與「明天」的預報。
    variants: {
      weekend_first_start: [3, 5],   // 第一個週末從第 3~5 天開始，連兩天；5 天後是第二個週末（超過第 10 天的部分不算）
      weekday_total: [90, 115],
      weekend_total: [145, 180],
      weekday_share: { student: [0.30, 0.50], tourist: [0.15, 0.25] },   // 其餘為在地熟客
      weekend_share: { student: [0.16, 0.26], tourist: [0.52, 0.66] },
      inspection_day: [5, 9],        // 稽查日落在第 5~9 天其中一天
      extra_events: [3, 4],          // 另外 3~4 天各有一個特殊事件（第 1 天與稽查日除外）
      event_pool: ['rain', 'cold', 'heat', 'festival', 'exam'],
    },
    events: {
      rain:       { name: '午後陣雨', total_mult: 0.6, base: { tea: -30, ribs: 45 } },
      cold:       { name: '寒流來襲', total_mult: 0.9, base: { tea: -15, ribs: 25 } },
      heat:       { name: '熱浪', total_mult: 1.0, base: { tea: 25, ribs: -20, chicken: -5 } },
      festival:   { name: '廟會遶境', total_mult: 1.3, type_mult: { tourist: 1.4 }, base: {} },
      exam:       { name: '考試週', total_mult: 1.0, type_mult: { student: 0.4 }, base: {} },
      inspection: { name: '衛生局大稽查', total_mult: 1.0, base: {} },
    },
  };

  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const u32 = (big) => Number(BigInt.asUintN(32, big));
  // Python 的 round()：四捨六入五成雙
  function pyRound(x) {
    const f = Math.floor(x), d = x - f;
    if (d < 0.5) return f;
    if (d > 0.5) return f + 1;
    return f % 2 === 0 ? f : f + 1;
  }
  const round2 = (x) => Number(x.toFixed(2));

  // mulberry32：跨語言容易重現的 32-bit 亂數產生器。
  class Rng {
    constructor(seed) { this.s = seed >>> 0; }
    next() {
      this.s = (this.s + 0x6D2B79F5) >>> 0;
      let t = this.s;
      t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
      t = (t ^ ((t + (Math.imul(t ^ (t >>> 7), t | 61) >>> 0)) >>> 0)) >>> 0;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    shuffle(arr) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(this.next() * (i + 1));
        const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
      }
    }
  }

  // 依種子產生一局的十日排程：[{day, kind, event, student, tourist, local}, ...]
  function makeSchedule(seed, rules) {
    const R = rules || RULES, V = R.variants;
    const rng = new Rng(u32(BigInt(seed) * 7919n + 4099n));
    const ri = (r) => r[0] + Math.floor(rng.next() * (r[1] - r[0] + 1));
    const rf = (r) => r[0] + rng.next() * (r[1] - r[0]);
    const n = R.days;
    const w = ri(V.weekend_first_start);
    const weekend = new Set([w, w + 1, w + 5, w + 6].filter((d) => d >= 1 && d <= n));
    const insp = ri(V.inspection_day);
    const days = [];
    for (let d = 2; d <= n; d++) if (d !== insp) days.push(d);
    rng.shuffle(days);
    const events = {}; events[insp] = 'inspection';
    const extra = ri(V.extra_events);
    for (const d of days.slice(0, extra)) events[d] = V.event_pool[Math.floor(rng.next() * V.event_pool.length)];
    const out = [];
    for (let d = 1; d <= n; d++) {
      const kind = weekend.has(d) ? 'weekend' : 'weekday';
      const total = ri(V[kind + '_total']);
      const sh = V[kind + '_share'];
      const fs = rf(sh.student), ft = rf(sh.tourist);
      const cnt = { student: total * fs, tourist: total * ft, local: total * (1 - fs - ft) };
      const ev = events[d] || null;
      if (ev) {
        const spec = R.events[ev];
        for (const c of CTYPES) {
          const tm = spec.total_mult === undefined ? 1.0 : spec.total_mult;
          const ty = spec.type_mult && spec.type_mult[c] !== undefined ? spec.type_mult[c] : 1.0;
          cnt[c] *= tm * ty;
        }
      }
      const row = { day: d, kind, event: ev };
      for (const c of CTYPES) row[c] = Math.max(1, pyRound(cnt[c]));
      out.push(row);
    }
    return out;
  }

  function emptyAction() {
    return { products: [], promo: 'NONE', upgrade: false, flyers: false, security: false, attack: 'NONE', attack_target: null };
  }

  function toInt(v, lo, hi, def) {
    let x;
    if (typeof v === 'number') x = v;
    else if (typeof v === 'boolean') x = v ? 1 : 0;
    else if (typeof v === 'string' && v.trim() !== '') x = Number(v.trim());
    else return def;
    if (!Number.isFinite(x)) return def;
    return Math.max(lo, Math.min(hi, pyRound(x)));
  }

  // 把 bot 回傳的任意 JSON 整理成合法指令；不合法的欄位一律退回預設值。
  function sanitize(action, rules) {
    const R = rules || RULES;
    const out = emptyAction();
    if (!action || typeof action !== 'object' || Array.isArray(action)) return out;
    const seen = new Set();
    if (Array.isArray(action.products)) {
      for (const p of action.products) {
        if (!p || typeof p !== 'object' || Array.isArray(p)) continue;
        const pid = p.id;
        if (typeof pid !== 'string' || !has(R.products, pid) || seen.has(pid)) continue;
        if (out.products.length >= R.max_products) break;
        const spec = R.products[pid];
        const price = toInt(p.price, 1, spec.max_price, spec.max_price);
        const promo = toInt(has(p, 'promo_price') ? p.promo_price : price, 1, spec.max_price, price);
        const qty = toInt(p.qty, 0, R.max_qty, 0);
        if (qty <= 0) continue;
        seen.add(pid);
        out.products.push({ id: pid, price, promo_price: promo, qty });
      }
    }
    if (action.promo === 'NONE' || action.promo === 'EARLY_BIRD' || action.promo === 'CLEARANCE') out.promo = action.promo;
    for (const k of ['upgrade', 'flyers', 'security']) out[k] = action[k] === true;
    if (action.attack === 'FAKE_QUEUE' || action.attack === 'REPORT' || action.attack === 'MONOPOLY') {
      out.attack = action.attack;
      if (out.attack === 'MONOPOLY') {
        if (typeof action.attack_target === 'string' && has(R.products, action.attack_target)) out.attack_target = action.attack_target;
        else out.attack = 'NONE';
      }
    }
    return out;
  }

  function newState(rules) {
    const R = rules || RULES;
    return { cash: R.start_cash, debt: 0, rep: R.start_rep, equip: 1, boycott: 0 };
  }

  // 模擬一個營業日。
  //   dayIndex：0 起算；states：兩個 newState() 形式的物件（不會被修改）；
  //   actions：兩個指令物件（會先經過 sanitize）。
  // 回傳 [newStates, dayLog]。
  function simulateDay(dayIndex, states, actions, seed, rules, schedule) {
    const R = rules || RULES;
    const sched = (schedule || makeSchedule(seed, R))[dayIndex];
    const event = sched.event;
    const sk = R.skills;
    const st = states.map((s) => Object.assign({}, s));
    const act = actions.map((a) => sanitize(a, R));
    const events = [];

    // ---------- 1. 扣款：保全 -> 干擾 -> 升級 -> 傳單 -> 進貨（依序，買不起就取消/削減） ----------
    const paid = [0, 1].map(() => ({ security: 0, attack: 0, upgrade: 0, flyers: 0, stock: 0, fine: 0, refund: 0 }));
    const cancelled = [[], []];
    const budget = st.map((s) => s.cash);
    for (let i = 0; i < 2; i++) {
      const a = act[i];
      if (a.security) {
        if (budget[i] >= sk.SECURITY.cost) { budget[i] -= sk.SECURITY.cost; paid[i].security = sk.SECURITY.cost; }
        else { a.security = false; cancelled[i].push('security'); }
      }
      if (a.attack !== 'NONE') {
        const c = sk[a.attack].cost;
        if (budget[i] >= c) { budget[i] -= c; paid[i].attack = c; }
        else { cancelled[i].push('attack'); a.attack = 'NONE'; a.attack_target = null; }
      }
      if (a.upgrade) {
        if (st[i].equip < 3 && budget[i] >= R.equip.upgrade_cost[st[i].equip - 1]) {
          const c = R.equip.upgrade_cost[st[i].equip - 1];
          budget[i] -= c; paid[i].upgrade = c; st[i].equip += 1;
        } else { a.upgrade = false; cancelled[i].push('upgrade'); }
      }
      if (a.flyers) {
        if (budget[i] >= sk.FLYERS.cost) { budget[i] -= sk.FLYERS.cost; paid[i].flyers = sk.FLYERS.cost; }
        else { a.flyers = false; cancelled[i].push('flyers'); }
      }
    }

    // 原料壟斷：被指定的商品當日「雙方」進貨成本提高（兩邊都壟斷同一商品不疊加）
    const monopoly = new Set();
    for (let i = 0; i < 2; i++) {
      if (act[i].attack === 'MONOPOLY') {
        monopoly.add(act[i].attack_target);
        events.push({ t: 0, type: 'monopoly', by: i, product: act[i].attack_target });
      }
    }
    const unitCost = {};
    for (const pid of Object.keys(R.products)) {
      const spec = R.products[pid];
      unitCost[pid] = monopoly.has(pid) ? pyRound(spec.cost * sk.MONOPOLY.cost_mult) : spec.cost;
    }

    const stock = [{}, {}];
    for (let i = 0; i < 2; i++) {
      const kept = [];
      for (const p of act[i].products) {
        const c = unitCost[p.id];
        const q = Math.min(p.qty, Math.floor(budget[i] / c));
        if (q < p.qty) cancelled[i].push('stock:' + p.id);
        if (q <= 0) continue;
        budget[i] -= q * c; paid[i].stock += q * c;
        p.qty = q;
        stock[i][p.id] = q;
        kept.push(p);
      }
      act[i].products = kept;
    }
    for (let i = 0; i < 2; i++) st[i].cash = budget[i];

    // ---------- 2. 攻防碰撞 ----------
    const T = R.ticks;
    const closed = [new Uint8Array(T + 200), new Uint8Array(T + 200)];
    const close = (i, from, len) => { for (let t = from; t < from + len && t < closed[i].length; t++) closed[i][t] = 1; };
    const fakeAt = [{}, {}];   // tick -> work
    const reportTick = [null, null];
    for (let i = 0; i < 2; i++) {
      const o = 1 - i, atk = act[i].attack;
      if (atk === 'FAKE_QUEUE' || atk === 'REPORT') {
        if (act[o].security) {
          const refund = Math.trunc(sk[atk].cost * sk.SECURITY.refund_ratio);
          paid[o].refund += refund;
          st[o].cash += refund;
          events.push({ t: atk === 'REPORT' ? sk.REPORT.tick : 1, type: 'blocked', by: i, target: o, attack: atk, refund });
        } else if (atk === 'FAKE_QUEUE') {
          for (const t of sk.FAKE_QUEUE.ticks) {
            fakeAt[o][t] = sk.FAKE_QUEUE.work;
            events.push({ t, type: 'fake_queue', by: i, target: o, work: sk.FAKE_QUEUE.work });
          }
        } else {
          const t0 = sk.REPORT.tick;
          reportTick[o] = t0;
          close(o, t0, sk.REPORT.close_ticks);
          events.push({ t: t0, type: 'report', by: i, target: o, until: t0 + sk.REPORT.close_ticks - 1 });
        }
      }
    }
    for (let i = 0; i < 2; i++) {
      if (act[i].flyers) events.push({ t: 0, type: 'flyers', by: i });
      if (paid[i].upgrade) events.push({ t: 0, type: 'upgrade', by: i, level: st[i].equip });
    }

    // ---------- 3. 營業模擬 ----------
    const sumVals = (o) => { let s = 0; for (const k in o) s += o[k]; return s; };
    const rate = st.map((s) => R.equip.rate[s.equip - 1]);
    const rep = st.map((s) => s.rep);                           // 永久口碑（當日可能因檢舉/稽查變動）
    const repBonus = act.map((a) => (a.flyers ? sk.FLYERS.rep_bonus : 0));
    const boycottNow = st.map((s) => s.boycott > 0);            // 在地熟客是否拒買
    const boycottAdd = [0, 0];
    const queue = [0.0, 0.0];
    const initStock = stock.map(sumVals);
    const promoOn = [false, false];
    const revenue = [0, 0];
    const sold = [{}, {}];
    for (let i = 0; i < 2; i++) for (const p in stock[i]) sold[i][p] = 0;
    const served = [0, 0];
    const byType = [0, 1].map(() => ({ student: 0, tourist: 0, local: 0 }));
    const lost = { price: 0, queue: 0, closed: 0, boycott: 0 };
    const insp = R.inspection;
    const inspectionResult = [null, null];

    const rng = new Rng(u32(BigInt(seed) * 1000003n + BigInt(dayIndex) * 7919n + 17n));
    const order = [];
    for (const c of CTYPES) for (let k = 0; k < sched[c]; k++) order.push(c);
    rng.shuffle(order);
    const n = order.length;
    const arrivals = [];
    for (let t = 0; t < T + 2; t++) arrivals.push([]);
    for (let k = 0; k < n; k++) {
      const noise = [];
      for (let j = 0; j < 6; j++) noise.push((rng.next() * 2 - 1) * R.noise);
      arrivals[Math.floor((k * T) / n) + 1].push([k, order[k], noise]);
    }

    const ev = event ? (R.events[event].base || {}) : {};
    const customers = [];
    const qlog = [];
    for (let t = 1; t <= T; t++) {
      for (let i = 0; i < 2; i++) {
        if (has(fakeAt[i], t)) queue[i] += fakeAt[i][t];
        if (reportTick[i] === t) {
          rep[i] = Math.max(0, rep[i] - sk.REPORT.rep_loss);
          boycottNow[i] = true;
          boycottAdd[i] = Math.max(boycottAdd[i], sk.REPORT.boycott_days);
        }
      }
      if (event === 'inspection' && t === insp.tick) {
        for (let i = 0; i < 2; i++) {
          if (act[i].security || rep[i] >= insp.award_at) {
            rep[i] = Math.min(100, rep[i] + insp.award_rep);
            inspectionResult[i] = 'award';
          } else if (rep[i] < insp.fail_below) {
            close(i, t, insp.close_ticks);
            st[i].cash -= insp.fine; paid[i].fine += insp.fine;
            boycottNow[i] = true;
            boycottAdd[i] = Math.max(boycottAdd[i], insp.boycott_days);
            inspectionResult[i] = 'fail';
          } else {
            inspectionResult[i] = 'pass';
          }
          events.push({ t, type: 'inspection', target: i, result: inspectionResult[i], until: t + insp.close_ticks - 1 });
        }
      }
      if (t === R.promo.clearance_from) {
        for (let i = 0; i < 2; i++) {
          const left = sumVals(stock[i]);
          if (act[i].promo === 'CLEARANCE' && initStock[i] > 0 && left > initStock[i] * R.promo.clearance_left_ratio) {
            promoOn[i] = true;
            events.push({ t, type: 'clearance', by: i });
          }
        }
      }
      for (let i = 0; i < 2; i++) if (act[i].promo === 'EARLY_BIRD') promoOn[i] = t <= R.promo.early_bird_until;

      for (const [k, c, noise] of arrivals[t]) {
        const cs = R.customers[c];
        let best = null;          // [U, stall, product, price, wait]
        let bestNowait = -1e9;
        let anyOpen = false, hitBoycott = false;
        for (let i = 0; i < 2; i++) {
          if (closed[i][t]) continue;
          if (c === 'local' && boycottNow[i]) {
            for (const p in stock[i]) if (stock[i][p] > 0) { hitBoycott = true; break; }
            continue;
          }
          const wait = queue[i] / rate[i];
          for (const p of act[i].products) {
            const pid = p.id;
            if (stock[i][pid] <= 0) continue;
            anyOpen = true;
            const price = promoOn[i] ? p.promo_price : p.price;
            const spec = R.products[pid];
            const u0 = spec.base + (has(ev, pid) ? ev[pid] : 0) + (cs.likes === pid ? R.like_bonus : 0)
              - cs.w_price * price + cs.w_rep * (rep[i] + repBonus[i] - 50)
              + noise[i * 3 + PRODUCTS.indexOf(pid)];
            const u = u0 - cs.w_wait * wait;
            if (u0 > bestNowait) bestNowait = u0;
            if (best === null || u > best[0] + 1e-9 || (Math.abs(u - best[0]) <= 1e-9 && (k % 2) === i)) best = [u, i, pid, price, wait];
          }
        }
        if (best !== null && best[0] > 0) {
          const i = best[1], pid = best[2], price = best[3];
          stock[i][pid] -= 1;
          queue[i] += R.products[pid].work;
          revenue[i] += price;
          sold[i][pid] += 1;
          served[i] += 1;
          byType[i][c] += 1;
          const done = t + queue[i] / rate[i];
          customers.push([t, CTYPES.indexOf(c), i, PRODUCTS.indexOf(pid), price, round2(done), '']);
        } else {
          let reason;
          if (!anyOpen) reason = hitBoycott ? 'boycott' : 'closed';
          else if (bestNowait > 0) reason = 'queue';
          else reason = 'price';
          lost[reason] += 1;
          customers.push([t, CTYPES.indexOf(c), -1, -1, 0, 0, reason]);
        }
      }
      qlog.push([round2(queue[0] / rate[0]), round2(queue[1] / rate[1])]);
      for (let i = 0; i < 2; i++) queue[i] = Math.max(0.0, queue[i] - rate[i]);
    }

    // ---------- 4. 日結 ----------
    const rr = R.rep_rules;
    const stalls = [];
    for (let i = 0; i < 2; i++) {
      const left = sumVals(stock[i]);
      let wasteCost = 0;
      for (const p in stock[i]) wasteCost += stock[i][p] * unitCost[p];
      let repDelta = 0;
      if (initStock[i] > 0 && left === 0 && served[i] >= rr.sellout_min_served) repDelta = rr.sellout_bonus;
      else if (initStock[i] > 0 && left > initStock[i] * rr.waste_ratio) repDelta = -rr.waste_penalty;
      if (rep[i] < rr.recover_below) repDelta += Math.min(rr.recover, rr.recover_below - rep[i]);   // 負評會被淡忘
      rep[i] = Math.max(0, Math.min(100, rep[i] + repDelta));
      st[i].rep = rep[i];
      st[i].cash += revenue[i];
      st[i].boycott = Math.max(Math.max(0, st[i].boycott - 1), boycottAdd[i]);
      let bail = 0;
      if (st[i].cash < R.bailout_floor) {
        bail = R.bailout_floor - st[i].cash;
        st[i].debt += bail;
        st[i].cash = R.bailout_floor;
      }
      const spent = paid[i].security + paid[i].attack + paid[i].upgrade + paid[i].flyers + paid[i].stock + paid[i].fine;
      const stocked = {};
      for (const p of act[i].products) stocked[p.id] = p.qty;
      stalls.push({
        action: act[i], cancelled: cancelled[i], paid: paid[i], stocked,
        sold: sold[i], left: Object.assign({}, stock[i]), waste_cost: wasteCost,
        served: served[i], served_by_type: byType[i],
        revenue: revenue[i], profit: revenue[i] + paid[i].refund - spent,
        rep_delta_day_end: repDelta, inspection: inspectionResult[i], bailout: bail,
        cash: st[i].cash, debt: st[i].debt, rep: st[i].rep, equip: st[i].equip,
        boycott: st[i].boycott, score: st[i].cash - st[i].debt,
      });
    }
    const mix = {};
    for (const c of CTYPES) mix[c] = sched[c];
    const log = { day: dayIndex + 1, kind: sched.kind, event, mix, unit_cost: unitCost, stalls, lost, events, customers, wait: qlog };
    return [st, log];
  }

  // 一局 = 10 個營業日。
  class Game {
    constructor(seed, rules) {
      this.rules = rules || RULES;
      this.seed = seed === undefined ? 1 : seed;
      this.schedule = makeSchedule(this.seed, this.rules);
      this.day = 0;
      this.states = [newState(this.rules), newState(this.rules)];
      this.logs = [];
    }
    get over() { return this.day >= this.rules.days; }
    step(actions) {
      const r = simulateDay(this.day, this.states, actions, this.seed, this.rules, this.schedule);
      this.states = r[0];
      this.logs.push(r[1]);
      this.day += 1;
      return r[1];
    }
    scores() { return this.states.map((s) => s.cash - s.debt); }
    winner() { const s = this.scores(); return s[0] > s[1] ? 0 : s[1] > s[0] ? 1 : -1; }
  }

  // 給 bot 的上一日摘要（拿掉逐客明細，保留其餘全部資訊）。
  function publicDaySummary(log) {
    const out = {};
    for (const k of Object.keys(log)) if (k !== 'customers' && k !== 'wait' && k !== 'say') out[k] = log[k];
    return JSON.parse(JSON.stringify(out));
  }

  return { PRODUCTS, CTYPES, RULES, Rng, makeSchedule, emptyAction, sanitize, newState, simulateDay, Game, publicDaySummary, pyRound };
});
