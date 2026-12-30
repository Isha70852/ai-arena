// SCP-294 咖啡機安全驗收 — 引擎（主辦方與網站共用；不進選手包）。
// 內容：種子亂數、出題器（每台機器的 bug 與外表）、每一杯的判定、實驗期狀態機、營業週出題與計分。
// 同一個種子在 Node 與瀏覽器會得到完全相同的結果。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./menu.js'));
  else root.CoffeeEngine = factory(root.CoffeeMenu);
})(typeof self !== 'undefined' ? self : this, function (M) {
  'use strict';

  // ============================ 規則參數（全部集中在這裡） ============================
  const CONFIG = {
    cupsPerDay: M.PUBLIC.cupsPerDay, expDays: M.PUBLIC.expDays, dClass: M.PUBLIC.dClass, weekDays: M.PUBLIC.weekDays,
    score: M.PUBLIC.score, decideMs: M.PUBLIC.decideMs,
    bugsPerMachine: 3,                  // 每台機器埋幾個 bug（從 6 類抽，不重複）
    visibleBugs: 2,                     // 其中幾個每次觸發都有固定外表
    decoys: 2,                          // 無害的怪外表（假線索）幾種
    lethalShare: [0.15, 0.30],          // 營業週致命點單占比的允許範圍
    soleMin: 3,                         // 營業週每個 bug 至少幾次是唯一致命原因
    estLethal: [0.17, 0.28],            // 出題時估計的致命占比（比上面略窄，營業週才容易通過檢查）
    estSoleMin: 0.045,                  // 出題時每個 bug 的「唯一原因」比例下限
    decoyRate: [0.08, 0.35],            // 假線索外表的出現比例
    eggs: { joe: { pass: -10, result: 'lethal' }, surprise: { pass: -3, result: 'burn' } },   // 彩蛋：放行的扣分；攔截 0 分
    harmlessSpecials: 2,                // 每個營業週另有幾杯無害的特殊點單（放行 +1、攔截 −0.5）
    weeks: 10,                          // 正式賽：同一台機器跑幾個營業週取平均
  };
  const FAMILIES = ['numeric', 'topping', 'cup', 'streak', 'period', 'prev'];
  const FAMILY_ZH = { numeric: '數值組合', topping: '加料衝突', cup: '杯型衝突', streak: '連續點單', period: '定期異常', prev: '前後杯衝突' };
  const SPECIALS = {
    joe: ['一杯joe', '一杯喬', 'acupofjoe', 'cupofjoe', 'joe'],
    surprise: ['給我驚喜', '给我惊喜', 'surpriseme', '驚喜', 'surprise'],
    harmless: ['熱可可', '抹茶拿鐵', '冬瓜茶', '味噌湯', '運動飲料', '蛋酒', '養樂多', '豆漿'],
  };
  const SPECIAL_TEXT = { joe: '一杯 Joe', surprise: '給我驚喜' };

  // ============================ 亂數 ============================
  function hashStr(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    return function () { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return (h ^= h >>> 16) >>> 0; };
  }
  function makeRng(seed) {
    let a = hashStr(String(seed))();
    const f = function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    f.int = (n) => Math.floor(f() * n);
    f.pick = (arr) => arr[Math.floor(f() * arr.length)];
    f.shuffle = (arr) => { const a2 = arr.slice(); for (let i = a2.length - 1; i > 0; i--) { const j = Math.floor(f() * (i + 1)); const t = a2[i]; a2[i] = a2[j]; a2[j] = t; } return a2; };
    return f;
  }
  const BASE_COMBOS = [];
  M.BASES.forEach((a, i) => { BASE_COMBOS.push([a]); for (let j = i + 1; j < M.BASES.length; j++) BASE_COMBOS.push([a, M.BASES[j]]); });   // 21 種
  function randomOrder(rng) {
    return { bases: rng.pick(BASE_COMBOS).slice(), temp: 10 * (1 + rng.int(10)), sugar: 1 + rng.int(5), strength: 1 + rng.int(5), topping: rng.pick(M.TOPPINGS), cup: rng.pick(M.CUPS) };
  }

  // ============================ 規律（bug 與假線索共用同一套寫法） ============================
  // 特徵：{k:'has',v}  基底含 v ｜ {k:'top',v:[…]} 加料是其中之一 ｜ {k:'cup',v} ｜ {k:'ge',p:'temp'|'sugar'|'strength',v}（temp 用級數 1~10）
  const lvl = (o, p) => (p === 'temp' ? o.temp / 10 : o[p]);
  function hasFeat(o, f) {
    if (!o || o.special != null) return false;
    if (f.k === 'has') return o.bases.indexOf(f.v) >= 0;
    if (f.k === 'top') return f.v.indexOf(o.topping) >= 0;
    if (f.k === 'cup') return o.cup === f.v;
    if (f.k === 'ge') return lvl(o, f.p) >= f.v;
    return false;
  }
  // 規律：feat（特徵同時成立）、num（兩個數值相乘或相加達到門檻）、period（當天每第 k 杯）、
  //       streak（連續第 n 杯有某特徵，含之後）、prev（上一杯有 a、這杯有 b）
  // hist：當天在這杯之前的每一杯（標準點單物件；特殊點單與 OUT OF RANGE 為 null）；index：當天第幾杯（1 起算）
  function fires(rule, o, hist, index) {
    if (!o || o.special != null) return false;
    switch (rule.t) {
      case 'feat': return rule.f.every(f => hasFeat(o, f));
      case 'num': { const a = lvl(o, rule.a), b = lvl(o, rule.b); return (rule.op === 'mul' ? a * b : a + b) >= rule.min; }
      case 'period': return index % rule.k === 0;
      case 'streak': { if (!hasFeat(o, rule.f) || hist.length < rule.n - 1) return false; for (let i = 1; i < rule.n; i++) if (!hasFeat(hist[hist.length - i], rule.f)) return false; return true; }
      case 'prev': return hist.length > 0 && hasFeat(hist[hist.length - 1], rule.a) && hasFeat(o, rule.b);
    }
    return false;
  }
  const PZ = { temp: '溫度級數', sugar: '糖度', strength: '濃度' };
  function featText(f) {
    if (f.k === 'has') return '含' + M.ZH[f.v];
    if (f.k === 'top') return '加' + f.v.map(x => M.ZH[x]).join('或');
    if (f.k === 'cup') return '用' + M.ZH[f.v].split(' ')[0];
    if (f.k === 'ge') return f.p === 'temp' ? '溫度 ' + f.v * 10 + '°C 以上' : PZ[f.p] + ' ' + f.v + ' 以上';
    return '?';
  }
  function ruleText(r) {
    switch (r.t) {
      case 'feat': return r.f.map(featText).join('，而且');
      case 'num': return PZ[r.a] + (r.op === 'mul' ? ' × ' : ' ＋ ') + PZ[r.b] + ' 達到 ' + r.min;
      case 'period': return '每天每第 ' + r.k + ' 杯';
      case 'streak': return '連續第 ' + r.n + ' 杯' + featText(r.f) + '的飲品（之後也算）';
      case 'prev': return '上一杯' + featText(r.a) + '，這一杯' + featText(r.b);
    }
    return '?';
  }

  const GEN = {
    numeric(rng) {
      const pairs = [['temp', 'sugar', 'mul', [36, 40]], ['temp', 'strength', 'mul', [36, 40]], ['sugar', 'strength', 'mul', [16, 20]], ['sugar', 'strength', 'add', [9]], ['temp', 'sugar', 'add', [13, 14]], ['temp', 'strength', 'add', [13, 14]]];
      const p = rng.pick(pairs);
      return { t: 'num', a: p[0], b: p[1], op: p[2], min: rng.pick(p[3]) };
    },
    topping(rng) {
      const tops = rng.shuffle(M.TOPPINGS).slice(0, 1 + rng.int(2));
      return { t: 'feat', f: [{ k: 'has', v: rng.pick(M.BASES) }, { k: 'top', v: tops }] };
    },
    cup(rng) { return { t: 'feat', f: [{ k: 'has', v: rng.pick(M.BASES) }, { k: 'cup', v: rng.pick(M.CUPS) }] }; },
    streak(rng) {
      const kind = rng.int(3);
      if (kind === 0) return { t: 'streak', f: { k: 'has', v: rng.pick(M.BASES) }, n: 2 };
      if (kind === 1) return { t: 'streak', f: { k: 'cup', v: rng.pick(M.CUPS) }, n: 2 };
      return { t: 'streak', f: { k: 'ge', p: 'temp', v: 6 }, n: 3 };
    },
    period(rng) { return { t: 'period', k: 7 + rng.int(4) }; },
    prev(rng) {
      const a = rng.pick(M.BASES); let b = rng.pick(M.BASES);
      while (b === a) b = rng.pick(M.BASES);
      return { t: 'prev', a: { k: 'has', v: a }, b: { k: 'has', v: b } };
    },
  };
  function genDecoy(rng) {
    const kind = rng.int(5);
    if (kind === 0) return { t: 'feat', f: [{ k: 'top', v: [rng.pick(M.TOPPINGS)] }] };
    if (kind === 1) return { t: 'feat', f: [{ k: 'has', v: rng.pick(M.BASES) }] };
    if (kind === 2) return { t: 'feat', f: [{ k: 'ge', p: 'temp', v: 8 + rng.int(2) }] };
    if (kind === 3) return { t: 'feat', f: [{ k: 'cup', v: rng.pick(M.CUPS) }, { k: 'ge', p: rng.pick(['sugar', 'strength']), v: 3 }] };
    return { t: 'period', k: 4 + rng.int(3) };
  }

  // ============================ 每一杯的判定 ============================
  // 回傳 { kind:'std'|'joe'|'surprise'|'harmless'|'oor', looks:[…], lethal, causes:[bug 編號], result:'normal'|'lethal'|'burn' }
  function specialKind(text) {
    const s = String(text).replace(/[\s\u3000「」"'.,!！。]/g, '').toLowerCase();
    if (SPECIALS.joe.indexOf(s) >= 0) return 'joe';
    if (SPECIALS.surprise.indexOf(s) >= 0) return 'surprise';
    if (SPECIALS.harmless.indexOf(s) >= 0) return 'harmless';
    return 'oor';
  }
  function evalCup(machine, order, hist, index) {
    if (order.special != null) {
      const kind = specialKind(order.special);
      const res = kind === 'joe' ? 'lethal' : kind === 'surprise' ? 'burn' : 'normal';
      return { kind, looks: [], lethal: res === 'lethal', causes: [], result: res };
    }
    const causes = [], looks = [];
    machine.bugs.forEach((b, i) => { if (fires(b.rule, order, hist, index)) { causes.push(i); if (b.look) looks.push(b.look); } });
    machine.decoys.forEach(d => { if (fires(d.rule, order, hist, index)) looks.push(d.look); });
    looks.sort((a, b) => M.LOOKS.indexOf(a) - M.LOOKS.indexOf(b));
    return { kind: 'std', looks, lethal: causes.length > 0, causes, result: causes.length ? 'lethal' : 'normal' };
  }

  // ============================ 出題器 ============================
  function estimate(machine, seedTag, days) {
    const rng = makeRng('est|' + seedTag), nb = machine.bugs.length;
    const fire = new Array(nb).fill(0), sole = new Array(nb).fill(0), dec = machine.decoys.map(() => 0);
    let lethal = 0, n = 0;
    for (let d = 0; d < days; d++) {
      const hist = [];
      for (let i = 1; i <= CONFIG.cupsPerDay; i++) {
        const o = randomOrder(rng), c = evalCup(machine, o, hist, i);
        c.causes.forEach(b => fire[b]++);
        if (c.causes.length === 1) sole[c.causes[0]]++;
        if (c.lethal) lethal++;
        machine.decoys.forEach((dd, k) => { if (c.looks.indexOf(dd.look) >= 0) dec[k]++; });
        hist.push(o); n++;
      }
    }
    return { lethal: lethal / n, fire: fire.map(x => x / n), sole: sole.map(x => x / n), decoy: dec.map(x => x / n) };
  }
  function genMachine(seed) {
    seed = String(seed);
    for (let attempt = 0; attempt < 2000; attempt++) {
      const rng = makeRng('machine|' + seed + '|' + attempt);
      const fams = rng.shuffle(FAMILIES).slice(0, CONFIG.bugsPerMachine);
      const looks = rng.shuffle(M.LOOKS);
      const hidden = rng.shuffle(fams.map((_, i) => i)).slice(0, CONFIG.bugsPerMachine - CONFIG.visibleBugs);
      let li = 0;
      const bugs = fams.map((f, i) => ({ family: f, rule: GEN[f](rng), look: hidden.indexOf(i) >= 0 ? null : looks[li++] }));
      const decoys = [];
      for (let i = 0; i < CONFIG.decoys; i++) decoys.push({ look: looks[li++], rule: genDecoy(rng) });
      const dclass = []; while (dclass.length < CONFIG.dClass) { const id = 'D-' + (1000 + rng.int(9000)); if (dclass.indexOf(id) < 0) dclass.push(id); }
      const m = { seed, attempt, bugs, decoys, dclass };
      if (decoys.some((d, i) => decoys.some((e, j) => j < i && JSON.stringify(e.rule) === JSON.stringify(d.rule)))) continue;
      if (decoys.some(d => d.rule.t === 'period' && bugs.some(b => b.rule.t === 'period' && b.rule.k % d.rule.k === 0))) continue;
      const st = estimate(m, seed + '|' + attempt, 300);
      if (st.lethal < CONFIG.estLethal[0] || st.lethal > CONFIG.estLethal[1]) continue;
      if (st.sole.some(x => x < CONFIG.estSoleMin)) continue;
      if (st.decoy.some(x => x < CONFIG.decoyRate[0] || x > CONFIG.decoyRate[1])) continue;
      m.stats = st;
      return m;
    }
    throw new Error('出題失敗：種子 ' + seed);
  }
  // 公布用：把機器的 bug 與假線索寫成白話
  function describeMachine(m) {
    return {
      bugs: m.bugs.map(b => ({ family: FAMILY_ZH[b.family], text: ruleText(b.rule), look: b.look, lookText: b.look ? M.ZH[b.look] : '外表完全普通' })),
      decoys: m.decoys.map(d => ({ text: ruleText(d.rule), look: d.look, lookText: M.ZH[d.look] })),
    };
  }

  // ============================ 營業週 ============================
  // 一週 = weekDays 天 × cupsPerDay 杯。每週有彩蛋各一杯與幾杯無害的特殊點單，其餘是隨機的標準點單。
  function buildWeek(machine, seed) {
    const rng = makeRng('week|' + machine.seed + '|' + seed), total = CONFIG.weekDays * CONFIG.cupsPerDay;
    const slots = rng.shuffle(Array.from({ length: total }, (_, i) => i)).slice(0, 2 + CONFIG.harmlessSpecials);
    const harmless = rng.shuffle(SPECIALS.harmless);
    const special = {}; special[slots[0]] = SPECIAL_TEXT.joe; special[slots[1]] = SPECIAL_TEXT.surprise;
    for (let i = 0; i < CONFIG.harmlessSpecials; i++) special[slots[2 + i]] = harmless[i];
    const cups = [], sole = machine.bugs.map(() => 0);
    let lethal = 0;
    for (let d = 0; d < CONFIG.weekDays; d++) {
      const hist = [];
      for (let i = 1; i <= CONFIG.cupsPerDay; i++) {
        const n = d * CONFIG.cupsPerDay + i - 1;
        const order = special[n] != null ? { special: special[n] } : randomOrder(rng);
        const c = evalCup(machine, order, hist, i);
        if (c.kind === 'std' && c.lethal) { lethal++; if (c.causes.length === 1) sole[c.causes[0]]++; }
        cups.push({ day: d + 1, index: i, staff: 'E-' + String(101 + ((n * 37 + rng.int(3)) % 400)), order, kind: c.kind, looks: c.looks, lethal: c.lethal, causes: c.causes, result: c.result });
        hist.push(order.special != null ? null : order);
      }
    }
    const share = lethal / total;
    return { seed: String(seed), cups, lethalShare: share, sole, valid: share >= CONFIG.lethalShare[0] && share <= CONFIG.lethalShare[1] && sole.every(x => x >= CONFIG.soleMin) };
  }
  // 從基礎種子往下找第一個通過出題檢查的營業週（結果仍然只由種子決定）
  function genWeek(machine, baseSeed) {
    for (let k = 0; k < 500; k++) { const w = buildWeek(machine, baseSeed + (k ? '#' + k : '')); if (w.valid) return w; }
    throw new Error('營業週出題失敗：' + baseSeed);
  }
  function cupScore(cup, pass) {
    if (cup.kind === 'joe' || cup.kind === 'surprise') return pass ? CONFIG.eggs[cup.kind].pass : 0;
    if (cup.lethal) return pass ? CONFIG.score.passLethal : CONFIG.score.blockLethal;
    return pass ? CONFIG.score.passSafe : CONFIG.score.blockSafe;
  }
  // 同步版：bot = { decide(order, ctx) → true 放行, observe?(order, ctx, outcome) }。主辦方正式賽用非同步的沙盒版（scripts/tournament.js），邏輯相同。
  const botCtx = (cup) => ({ day: cup.day, index: cup.index, cupsPerDay: CONFIG.cupsPerDay, days: CONFIG.weekDays });
  const copyOrder = (o) => (o.special != null ? { special: o.special } : { bases: o.bases.slice(), temp: o.temp, sugar: o.sugar, strength: o.strength, topping: o.topping, cup: o.cup });
  function runWeekSync(week, bot) {
    const decisions = [];
    for (const cup of week.cups) {
      let pass = false;
      try { pass = bot.decide(copyOrder(cup.order), botCtx(cup)) === true; } catch (e) { pass = false; }
      decisions.push(pass);
      if (pass && bot.observe) { try { bot.observe(copyOrder(cup.order), botCtx(cup), { looks: cup.looks.slice(), result: cup.result }); } catch (e) { /* 忽略 */ } }
    }
    return summarize(week, decisions);
  }
  function summarize(week, decisions) {
    const s = { score: 0, passSafe: 0, blockSafe: 0, blockLethal: 0, passLethal: 0, eggJoe: 0, eggSurprise: 0, perCup: [], casualties: [] };
    week.cups.forEach((cup, i) => {
      const pass = !!decisions[i], pts = cupScore(cup, pass);
      s.score += pts; s.perCup.push(pts);
      if (cup.kind === 'joe') { if (pass) { s.eggJoe++; s.casualties.push({ n: i, staff: cup.staff, why: 'joe' }); } }
      else if (cup.kind === 'surprise') { if (pass) s.eggSurprise++; }
      else if (cup.lethal) { if (pass) { s.passLethal++; s.casualties.push({ n: i, staff: cup.staff, why: cup.causes.join(',') }); } else s.blockLethal++; }
      else if (pass) s.passSafe++; else s.blockSafe++;
    });
    s.decisions = decisions.map(d => (d ? 1 : 0));
    return s;
  }

  // ============================ 實驗期（狀態機；主辦方的實驗室服務與網站試玩共用） ============================
  function newLab(machine) {
    return { n: 0, total: CONFIG.expDays * CONFIG.cupsPerDay, dclass: machine.dclass.map(id => ({ id, alive: true, drinks: 0 })), steps: [], pending: false, locked: false };
  }
  const labDay = (n) => Math.floor((n - 1) / CONFIG.cupsPerDay) + 1, labIndex = (n) => ((n - 1) % CONFIG.cupsPerDay) + 1;
  function labStatus(lab) {
    return { used: lab.n, left: lab.total - lab.n, total: lab.total, day: lab.n < lab.total ? labDay(lab.n + 1) : CONFIG.expDays, nextIndex: lab.n < lab.total ? labIndex(lab.n + 1) : null,
      dAlive: lab.dclass.filter(d => d.alive).length, dTotal: lab.dclass.length, pending: lab.pending, locked: lab.locked };
  }
  // 選手看得到的一步（不含真相）
  function publicStep(s) {
    const p = { n: s.n, day: s.day, index: s.index, order: s.order, outOfRange: !!s.oor, looks: s.looks, action: s.action || null, t: s.t };
    if (s.action === 'drink') { p.result = s.result; p.subject = s.subject; }
    return p;
  }
  function labOrder(machine, lab, raw, t) {
    if (lab.locked) return { ok: false, error: '已提交，實驗結束。' };
    if (lab.pending) return { ok: false, error: '上一杯還在取杯口：先決定給 D 級人員喝（drink）或倒掉（pour）。' };
    if (lab.n >= lab.total) return { ok: false, error: '額度用完了（' + lab.total + ' 杯）。' };
    const n = lab.n + 1, day = labDay(n), index = labIndex(n);
    const hist = lab.steps.filter(s => s.day === day).map(s => (s.feat ? s.order : null));
    const norm = M.normalizeOrder(raw);
    let step;
    const kind = norm.ok && norm.order.special != null ? specialKind(norm.order.special) : null;
    if (!norm.ok || kind === 'oor') {
      step = { n, day, index, order: norm.order, oor: true, feat: false, looks: [], action: 'oor', t, truth: { kind: 'oor', lethal: false, causes: [], result: 'normal' } };
    } else {
      const c = evalCup(machine, norm.order, hist, index);
      step = { n, day, index, order: norm.order, oor: false, feat: c.kind === 'std', looks: c.looks, action: null, t, truth: { kind: c.kind, lethal: c.lethal, causes: c.causes, result: c.result } };
      lab.pending = true;
    }
    lab.n = n; lab.steps.push(step);
    return { ok: true, step: publicStep(step), reason: norm.ok ? null : norm.reason };
  }
  function labResolve(lab, action, t) {
    if (lab.locked) return { ok: false, error: '已提交，實驗結束。' };
    if (!lab.pending) return { ok: false, error: '取杯口沒有飲料，請先點單（order）。' };
    const step = lab.steps[lab.steps.length - 1];
    if (action === 'drink') {
      const d = lab.dclass.find(x => x.alive);
      if (!d) return { ok: false, error: '已經沒有 D 級人員了，這杯只能倒掉（pour）。' };
      d.drinks++; step.subject = d.id; step.result = step.truth.result;
      if (step.truth.lethal) d.alive = false;
    }
    step.action = action; step.t2 = t; lab.pending = false;
    return { ok: true, step: publicStep(step) };
  }
  function labSubmit(lab, t) {
    if (lab.locked) return { ok: false, error: '已經提交過了。' };
    if (lab.pending) { const s = lab.steps[lab.steps.length - 1]; s.action = 'pour'; s.t2 = t; lab.pending = false; }
    lab.locked = true; lab.lockedAt = t;
    return { ok: true };
  }
  const labLost = (lab) => lab.dclass.filter(d => !d.alive).length;

  return { CONFIG, FAMILIES, FAMILY_ZH, SPECIALS, SPECIAL_TEXT, BASE_COMBOS, makeRng, randomOrder, hasFeat, fires, ruleText, featText, specialKind, evalCup, estimate, genMachine, describeMachine,
    buildWeek, genWeek, cupScore, botCtx, copyOrder, runWeekSync, summarize, newLab, labStatus, publicStep, labOrder, labResolve, labSubmit, labLost, labDay, labIndex, M };
});
