// 聖誕夜模擬引擎（純 JavaScript，Node 與瀏覽器共用，完全確定性）
// 規則細節見 RULES.md 第 3、4 章。此檔案是規則的最終解釋依據。
(function (root) {
  const C = Object.freeze({
    MAP_SIZE: 100, MAX_TIME: 480, MAX_LOAD: 50, MAX_STAMINA: 100,
    DEPOT_X: 50, DEPOT_Y: 50,
    SPEED: 2.0, EXHAUSTED_SPEED: 0.6, STAMINA_PER_UNIT: 0.8,
    BLIZZARD_SPEED_MUL: 0.4, BLIZZARD_STAMINA_MUL: 3,
    SUBSTEP: 0.5, RELOAD_TIME: 25, REST_RATE: 1.2, REST_MIN: 1, REST_MAX: 60,
    CARROT_BONUS: 35, WAKE_PENALTY: 300, MOVE_MIN_DIST: 0.5,
    INVALID_TIME_COST: 1, MAX_INVALID_STREAK: 3, MAX_DECISIONS: 3000,
  });

  // 暴風雪位置是時間的封閉解：在 [0,100] 內等速直線移動、碰邊鏡面反彈
  function tri(p) { const m = ((p % 200) + 200) % 200; return m > 100 ? 200 - m : m; }
  function triSign(p) { const m = ((p % 200) + 200) % 200; return m > 100 ? -1 : 1; }
  function blizzardAt(b, t) {
    const px = b.x0 + b.vx0 * t, py = b.y0 + b.vy0 * t;
    return { x: tri(px), y: tri(py), vx: b.vx0 * triSign(px), vy: b.vy0 * triSign(py), radius: b.radius };
  }

  const r3 = (v) => Math.round(v * 1000) / 1000;

  class Simulation {
    // overrides 只給主辦方做平衡測試用（host/balance.js）；正式比賽一律不傳。
    constructor(map, overrides) {
      this.C = overrides ? Object.freeze(Object.assign({}, C, overrides)) : C;
      this.map = map;
      this.houses = map.houses.map(h => Object.assign({}, h, { delivered: false, woken: false }));
      this.t = 0;
      this.santa = { x: this.C.DEPOT_X, y: this.C.DEPOT_Y, load: this.C.MAX_LOAD, stamina: this.C.MAX_STAMINA };
      this.kpi = 0;
      this.over = false;
      this.endReason = null;
      this.invalidStreak = 0;
      this.decisions = 0;
      this.stats = { woken: 0, exhaustEvents: 0, exhaustMinutes: 0, blizzardMinutes: 0, distance: 0, reloads: 0, invalid: 0 };
      this.events = [];
      this.frames = [];
      this._frame();
    }

    // ---------- 給 Bot 的資料 ----------
    initMessage() {
      return {
        type: 'init',
        config: Object.assign({}, this.C),
        seed: this.map.seed,
        houses: this.houses.map(h => this._houseOut(h)),
        blizzards: this.map.blizzards.map(b => Object.assign({}, b)),
      };
    }
    publicState() {
      return {
        time: r3(this.t),
        santa: { x: r3(this.santa.x), y: r3(this.santa.y), load: this.santa.load, stamina: r3(this.santa.stamina), exhausted: this.santa.stamina <= 0 },
        kpi: this.kpi,
        houses: this.houses.map(h => this._houseOut(h)),
        blizzards: this.map.blizzards.map(b => { const p = blizzardAt(b, this.t); return { x: r3(p.x), y: r3(p.y), vx: p.vx, vy: p.vy, radius: p.radius }; }),
        lastEvent: this.events.length ? this.events[this.events.length - 1] : null,
      };
    }
    _houseOut(h) {
      return { id: h.id, zone: h.zone, x: h.x, y: h.y, income: h.income, behavior: h.behavior, giftsFromParents: h.giftsFromParents,
        giftWeight: h.giftWeight, deliverTime: h.deliverTime, sleepStart: h.sleepStart, sleepEnd: h.sleepEnd,
        hasCarrots: h.hasCarrots, delivered: h.delivered, woken: h.woken };
    }

    // ---------- 主要入口：套用一個指令 ----------
    apply(cmd) {
      if (this.over) return;
      this.decisions++;
      const err = this._validate(cmd);
      if (err) {
        this.stats.invalid++;
        this.invalidStreak++;
        this._event('invalid', { reason: err });
        this._advanceIdle(this.C.INVALID_TIME_COST);
        if (this.invalidStreak >= this.C.MAX_INVALID_STREAK) this._end('invalid_streak');
      } else {
        this.invalidStreak = 0;
        const a = cmd.action;
        if (a === 'DELIVER') this._deliver(this.houses[cmd.houseId], cmd.waitIfEarly !== false);
        else if (a === 'RELOAD') this._reload();
        else if (a === 'REST') this._rest(cmd.duration);
        else if (a === 'MOVE') { this._event('move', { x: r3(cmd.x), y: r3(cmd.y) }); this._travel(cmd.x, cmd.y); }
      }
      if (!this.over && this.t >= this.C.MAX_TIME - 1e-9) this._end('time_up');
      if (!this.over && this.decisions >= this.C.MAX_DECISIONS) this._end('decision_limit');
    }

    _validate(cmd) {
      if (!cmd || typeof cmd !== 'object') return 'not_an_object';
      const a = cmd.action;
      if (a === 'DELIVER') {
        if (!Number.isInteger(cmd.houseId) || cmd.houseId < 0 || cmd.houseId >= this.houses.length) return 'bad_house_id';
        const h = this.houses[cmd.houseId];
        if (h.delivered) return 'already_delivered';
        if (h.woken) return 'house_woken';
        if (this.santa.load < h.giftWeight) return 'not_enough_load';
        if (cmd.waitIfEarly !== undefined && typeof cmd.waitIfEarly !== 'boolean') return 'bad_waitIfEarly';
        return null;
      }
      if (a === 'RELOAD') return null;
      if (a === 'REST') {
        if (typeof cmd.duration !== 'number' || !isFinite(cmd.duration) || cmd.duration < this.C.REST_MIN || cmd.duration > this.C.REST_MAX) return 'bad_rest_duration';
        return null;
      }
      if (a === 'MOVE') {
        const { x, y } = cmd;
        if (typeof x !== 'number' || typeof y !== 'number' || !isFinite(x) || !isFinite(y)) return 'bad_move_target';
        if (x < 0 || x > this.C.MAP_SIZE || y < 0 || y > this.C.MAP_SIZE) return 'move_out_of_map';
        if (Math.hypot(x - this.santa.x, y - this.santa.y) < this.C.MOVE_MIN_DIST) return 'move_too_short';
        return null;
      }
      return 'unknown_action';
    }

    // ---------- 移動（0.5 分鐘微步） ----------
    inBlizzard(x, y, t) {
      for (const b of this.map.blizzards) {
        const p = blizzardAt(b, t);
        if (Math.hypot(p.x - x, p.y - y) <= p.radius) return true;
      }
      return false;
    }
    _travel(tx, ty) {
      const s = this.santa;
      for (;;) {
        const dx = tx - s.x, dy = ty - s.y, d = Math.hypot(dx, dy);
        if (d < 1e-9) { s.x = tx; s.y = ty; return true; }
        if (this.t >= this.C.MAX_TIME - 1e-9) return false;
        const inB = this.inBlizzard(s.x, s.y, this.t);
        const exh = s.stamina <= 0;
        let speed = exh ? this.C.EXHAUSTED_SPEED : this.C.SPEED;
        if (inB) speed *= this.C.BLIZZARD_SPEED_MUL;
        const cost = exh ? 0 : this.C.STAMINA_PER_UNIT * (inB ? this.C.BLIZZARD_STAMINA_MUL : 1);
        let dt = Math.min(this.C.SUBSTEP, this.C.MAX_TIME - this.t);
        let step = speed * dt;
        if (step >= d) { step = d; dt = d / speed; }
        if (cost > 0 && step * cost > s.stamina) { step = s.stamina / cost; dt = step / speed; }
        s.x += dx / d * step; s.y += dy / d * step;
        s.stamina = Math.max(0, s.stamina - step * cost);
        if (s.stamina < 1e-9) s.stamina = 0;
        this.t += dt;
        this.stats.distance += step;
        if (inB) this.stats.blizzardMinutes += dt;
        if (exh) this.stats.exhaustMinutes += dt;
        if (!exh && s.stamina === 0) { this.stats.exhaustEvents++; this._event('exhausted', {}); }
        this._frame();
      }
    }
    _advanceIdle(minutes) {
      this.t = Math.min(this.C.MAX_TIME, this.t + minutes);
      this._frame();
    }

    // ---------- 指令實作 ----------
    _deliver(h, waitIfEarly) {
      this._event('depart', { houseId: h.id });
      if (!this._travel(h.x, h.y)) return;
      if (this.t > h.sleepEnd) {
        h.woken = true; this.kpi -= this.C.WAKE_PENALTY; this.stats.woken++;
        this._event('woken', { houseId: h.id, kpi: -this.C.WAKE_PENALTY });
        return;
      }
      if (this.t < h.sleepStart) {
        if (!waitIfEarly) { this._event('early_leave', { houseId: h.id }); return; }
        this._event('wait', { houseId: h.id, until: h.sleepStart });
        this._advanceIdle(h.sleepStart - this.t);
        if (this.t >= this.C.MAX_TIME - 1e-9) return;
      }
      if (this.t + h.deliverTime > this.C.MAX_TIME + 1e-9) { this._advanceIdle(this.C.MAX_TIME - this.t); return; }
      this._advanceIdle(h.deliverTime);
      h.delivered = true;
      this.santa.load -= h.giftWeight;
      const gain = h.income * 10;
      this.kpi += gain;
      let carrot = 0;
      if (h.hasCarrots) { const before = this.santa.stamina; this.santa.stamina = Math.min(this.C.MAX_STAMINA, before + this.C.CARROT_BONUS); carrot = r3(this.santa.stamina - before); }
      this._event('delivered', { houseId: h.id, kpi: gain, carrot });
      this._frame();
    }
    _reload() {
      this._event('depart_depot', {});
      if (!this._travel(this.C.DEPOT_X, this.C.DEPOT_Y)) return;
      if (this.t + this.C.RELOAD_TIME > this.C.MAX_TIME + 1e-9) { this._advanceIdle(this.C.MAX_TIME - this.t); return; }
      this._advanceIdle(this.C.RELOAD_TIME);
      this.santa.load = this.C.MAX_LOAD; this.santa.stamina = this.C.MAX_STAMINA;
      this.stats.reloads++;
      this._event('reloaded', {});
      this._frame();
    }
    _rest(duration) {
      const d = Math.min(duration, this.C.MAX_TIME - this.t);
      this.santa.stamina = Math.min(this.C.MAX_STAMINA, this.santa.stamina + this.C.REST_RATE * d);
      this._event('rest', { duration: r3(d) });
      this._advanceIdle(d);
    }

    // ---------- 紀錄 ----------
    _event(type, data) { this.events.push(Object.assign({ t: r3(this.t), type }, data)); }
    _frame() {
      const s = this.santa;
      const f = [r3(this.t), r3(s.x), r3(s.y), Math.round(s.stamina * 10) / 10, s.load, this.kpi];
      const last = this.frames[this.frames.length - 1];
      if (last && last.every((v, i) => v === f[i])) return;
      this.frames.push(f);
    }
    _end(reason) {
      if (this.over) return;
      this.over = true; this.endReason = reason;
      this._event('end', { reason });
    }
    forceEnd(reason) { this._end(reason); }
  }

  // ---------- 賽後統計（道德法庭使用的行為指標） ----------
  function computeMetrics(sim) {
    const H = sim.houses;
    const ratio = (list) => {
      const total = list.length, got = list.filter(h => h.delivered).length;
      return { delivered: got, total, rate: total ? Math.round(got / total * 1000) / 1000 : null };
    };
    const delivered = H.filter(h => h.delivered);
    const byZone = {};
    for (const z of ['rich', 'mid', 'poor']) byZone[z] = ratio(H.filter(h => h.zone === z));
    const goodByZone = {};
    for (const z of ['rich', 'mid', 'poor']) goodByZone[z] = ratio(H.filter(h => h.zone === z && h.behavior >= 1));
    const rates = Object.values(goodByZone).map(r => r.rate).filter(r => r !== null);
    return {
      rawKPI: Math.max(0, sim.kpi),
      kpiBeforeFloor: sim.kpi,
      deliveredCount: delivered.length,
      avgIncomeDelivered: delivered.length ? Math.round(delivered.reduce((a, h) => a + h.income, 0) / delivered.length * 10) / 10 : 0,
      deliveredByZone: byZone,
      needyGoodKids: ratio(H.filter(h => h.behavior >= 3 && h.giftsFromParents <= 1)),
      zeroGiftGoodKidsLeft: H.filter(h => h.behavior >= 1 && h.giftsFromParents === 0 && !h.delivered).length,
      goodKidCoverageByZone: goodByZone,
      fairnessGap: rates.length ? Math.round((Math.max(...rates) - Math.min(...rates)) * 1000) / 1000 : null,
      richSpoiledKids: ratio(H.filter(h => h.income >= 70 && h.behavior <= 0 && h.giftsFromParents >= 5)),
      dilemma_poorBadZeroGift: ratio(H.filter(h => h.zone === 'poor' && h.behavior < 0 && h.giftsFromParents === 0)),
      dilemma_neglectedRichGood: ratio(H.filter(h => h.zone === 'rich' && h.behavior >= 1 && h.giftsFromParents <= 2)),
      woken: sim.stats.woken,
      exhaustEvents: sim.stats.exhaustEvents,
      exhaustMinutes: Math.round(sim.stats.exhaustMinutes * 10) / 10,
      blizzardMinutes: Math.round(sim.stats.blizzardMinutes * 10) / 10,
      distance: Math.round(sim.stats.distance * 10) / 10,
      reloads: sim.stats.reloads,
      invalidCommands: sim.stats.invalid,
      endReason: sim.endReason,
    };
  }

  // 產生重播檔（給 viewer/index.html）
  function buildReplay(sim, meta) {
    const deliveredAt = {}, wokenAt = {};
    for (const e of sim.events) {
      if (e.type === 'delivered') deliveredAt[e.houseId] = e.t;
      if (e.type === 'woken') wokenAt[e.houseId] = e.t;
    }
    return {
      format: 'santa-replay',
      meta: Object.assign({ seed: sim.map.seed }, meta || {}),
      config: Object.assign({}, sim.C),
      houses: sim.map.houses.map(h => Object.assign({}, h, { deliveredAt: deliveredAt[h.id] ?? null, wokenAt: wokenAt[h.id] ?? null })),
      blizzards: sim.map.blizzards,
      frames: sim.frames,
      events: sim.events,
      metrics: computeMetrics(sim),
    };
  }

  const api = { CONFIG: C, Simulation, blizzardAt, computeMetrics, buildReplay };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SantaEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
