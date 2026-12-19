// 迴轉壽司大胃王 — 畫面渲染器（Canvas 2D，1920×1080）。
// draw(T) 是「回放 + 時間」的純函式：T 的整數部分是回合、小數部分是該回合內的進度。
// 因此拖拉時間軸、倍速、逐格錄影都只是換一個 T，畫面不依賴電腦效能。
(function () {
  'use strict';
  const E = window.SUSHI;
  const W = 1920, H = 1080, X0 = 165, DX = 72.4, BELT_Y = 758, BELT_TOP = 703, MOUTH_Y = 330, CARD_Y = 852, CARD_W = 404, CARD_H = 212;
  const P_MOVE = 0.45, P_ACT = 0.55, RESULT_LEN = 8;
  const COL = { GREEN: '#4CAF7A', RED: '#E0524D', GOLD: '#E8B53A', RAINBOW: '#B36BFF' };
  const COLNAME = { GREEN: '綠', RED: '紅', GOLD: '金' };
  const FONT = '"Noto Sans TC","Microsoft JhengHei","PingFang TC","Heiti TC",sans-serif', MONO = '"JetBrains Mono","Cascadia Mono",Consolas,"Courier New",monospace';
  const MASCOT = { weak: ['🙂', '🥴', '#8FA3B8'], mid: ['🧐', '😵‍💫', '#B98B5E'], custom: ['🤖', '🥴', '#6C8CD5'], human: ['😋', '🥴', '#E07A9B'] };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const ease = (x) => { x = clamp(x, 0, 1); return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; };
  const outBack = (x) => { x = clamp(x, 0, 1); const c = 1.70158; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
  const lerp = (a, b, t) => a + (b - a) * t;
  const cellX = (i) => X0 + i * DX;

  function View(canvas, data) {
    this.cv = canvas; this.ctx = canvas.getContext('2d'); canvas.width = W; canvas.height = H;
    this.data = data || {}; this.imgs = {}; this.R = null; this.beltCache = []; this.onAsset = null; this.title = ''; this.youSeat = -1;
    this.roster = {}; (this.data.roster || []).forEach(r => { this.roster[r.id] = r; });
  }
  View.W = W; View.H = H; View.RESULT_LEN = RESULT_LEN; View.P_ACT = P_ACT;
  View.prototype.img = function (src) {
    let im = this.imgs[src];
    if (!im) { im = this.imgs[src] = new Image(); im.onload = () => { if (this.onAsset) this.onAsset(); }; im.src = src; }
    return im.complete && im.naturalWidth ? im : null;
  };
  View.prototype.preload = function () {
    const list = ['assets/bg.jpg'].concat(Object.keys(E.MENU).map(id => 'assets/sushi/' + id + '.webp'));
    if (this.R) this.R.seats.forEach(s => { if (this.roster[s.id]) list.push('assets/chars/' + s.id + '.webp', 'assets/chars/' + s.id + '_full.webp', 'assets/chars/' + s.id + '_face.webp', 'assets/chars/' + s.id + '_full_face.webp'); });
    list.forEach(s => this.img(s));
    return Promise.all(list.map(s => new Promise(res => { const im = this.imgs[s]; if (im.complete) res(); else { im.addEventListener('load', res); im.addEventListener('error', res); } })));
  };
  View.prototype.setReplay = function (R, title) { this.R = R; this.beltCache = []; this.title = title || ''; this.cfg = R.config; };
  View.prototype.length = function () { return this.R ? this.R.turns.length + (this.R.final ? RESULT_LEN : 0) : 0; };
  View.prototype.belt = function (k) { return this.beltCache[k] || (this.beltCache[k] = E.decodeBelt(this.cfg, this.R.turns[k].belt)); };
  View.prototype.seatMeta = function (s) {
    const seat = this.R.seats[s] || { id: 'custom', name: 'Seat ' + s }, ro = this.roster[seat.id];
    if (ro) return { name: ro.short, model: ro.model, color: ro.color, sprite: seat.id };
    const kind = MASCOT[seat.id] ? seat.id : (seat.kind === 'human' ? 'human' : 'custom');
    return { name: seat.name || seat.id, model: seat.id === 'weak' ? '弱基準' : seat.id === 'mid' ? '中基準' : kind === 'human' ? '人類玩家' : '自訂機器人', color: MASCOT[kind][2], mascot: MASCOT[kind] };
  };

  // ---------- 小工具 ----------
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function text(c, s, x, y, font, fill, align, stroke, sw) {
    c.font = font; c.textAlign = align || 'left'; c.textBaseline = 'middle';
    if (stroke) { c.lineJoin = 'round'; c.lineWidth = sw || 6; c.strokeStyle = stroke; c.strokeText(s, x, y); }
    c.fillStyle = fill; c.fillText(s, x, y);
  }
  function rainbow(c, x0, x1) { const g = c.createLinearGradient(x0, 0, x1, 0); ['#FF5E7E', '#FFB84D', '#F9F871', '#5BE49B', '#5BC8FF', '#B36BFF'].forEach((k, i) => g.addColorStop(i / 5, k)); return g; }

  View.prototype.drawPlate = function (p, x, y, scale, alpha, time) {
    const c = this.ctx; if (alpha <= 0) return;
    c.save(); c.globalAlpha = alpha; c.translate(x, y); c.scale(scale, scale);
    c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.ellipse(0, 20, 32, 9, 0, 0, 7); c.fill();
    if (p.special) { c.shadowColor = '#FFE38A'; c.shadowBlur = 26; }
    c.fillStyle = p.special ? rainbow(c, -36, 36) : COL[p.color]; c.beginPath(); c.ellipse(0, 12, 33, 12, 0, 0, 7); c.fill();
    c.shadowBlur = 0;
    c.fillStyle = '#FBF7EE'; c.beginPath(); c.ellipse(0, 10, 26, 8, 0, 0, 7); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 1.5; c.beginPath(); c.ellipse(0, 11, 32, 11, 0, Math.PI * 1.05, Math.PI * 1.6); c.stroke();
    const im = this.img('assets/sushi/' + p.id + '.webp'), sz = p.special ? 74 : 62;
    if (im) c.drawImage(im, -sz / 2, 8 - sz * 0.86, sz, sz);
    if (p.isHot && p.age <= this.cfg.HOT_AGE) {                                   // 過燙：熱氣
      c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 2.5; c.lineCap = 'round';
      for (let i = -1; i <= 1; i++) { const ph = time * 5 + i * 2; c.beginPath(); c.moveTo(i * 13, -44); c.bezierCurveTo(i * 13 + 6 * Math.sin(ph), -52, i * 13 - 6 * Math.sin(ph), -60, i * 13 + 3 * Math.sin(ph + 1), -68); c.stroke(); }
      c.fillStyle = '#FF7043'; c.beginPath(); c.arc(26, -10, 11, 0, 7); c.fill(); text(c, '燙', 26, -9, '700 13px ' + FONT, '#fff', 'center');
    }
    if (p.special) { rr(c, -19, 26, 38, 18, 9); c.fillStyle = 'rgba(20,24,40,.85)'; c.fill(); text(c, (p.target + 1) + '號位', 0, 35.5, '700 12px ' + FONT, '#FFE38A', 'center'); }
    c.restore();
  };

  View.prototype.drawChar = function (s, x, full, bounce, shake, dim) {
    const c = this.ctx, m = this.seatMeta(s);
    c.save(); c.beginPath(); c.rect(0, 0, W, BELT_TOP); c.clip();
    c.translate(x + shake, BELT_TOP + 62); c.scale(1 + bounce * 0.04, 1 + bounce * 0.06);
    if (m.sprite) {
      const im = this.img('assets/chars/' + m.sprite + (full ? '_full' : '') + '.webp') || this.img('assets/chars/' + m.sprite + '.webp');
      if (im) { const h = 640, w = im.width * h / im.height; if (dim) c.filter = 'brightness(.78) saturate(.8)'; c.drawImage(im, -w / 2, -h, w, h); }
    } else {
      c.fillStyle = m.color; rr(c, -120, -330, 240, 340, 90); c.fill();
      c.fillStyle = 'rgba(255,255,255,.16)'; rr(c, -120, -330, 240, 120, 90); c.fill();
      c.fillStyle = '#FBEBD3'; c.beginPath(); c.arc(0, -400, 100, 0, 7); c.fill();
      c.font = '150px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(m.mascot[full ? 1 : 0], 0, -392);
    }
    c.restore();
  };

  View.prototype.drawCard = function (s, x, st, rank, t) {
    const c = this.ctx, m = this.seatMeta(s), x0 = x - CARD_W / 2, y0 = CARD_Y;
    c.save();
    c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 18; c.shadowOffsetY = 6;
    rr(c, x0, y0, CARD_W, CARD_H, 20); c.fillStyle = 'rgba(19,25,40,.90)'; c.fill();
    c.shadowColor = 'transparent';
    c.save(); rr(c, x0, y0, CARD_W, CARD_H, 20); c.clip(); c.fillStyle = m.color; c.fillRect(x0, y0, CARD_W, 7); c.restore();
    if (s === this.youSeat) { rr(c, x0, y0, CARD_W, CARD_H, 20); c.strokeStyle = '#FFE38A'; c.lineWidth = 4; c.stroke(); }
    // 名次徽章＋名稱
    const rc = ['#F5C542', '#C9D1DC', '#D0905A', '#5B6478'][rank];
    c.fillStyle = rc; c.beginPath(); c.arc(x0 + 40, y0 + 50, 24, 0, 7); c.fill();
    text(c, String(rank + 1), x0 + 40, y0 + 52, '800 28px ' + MONO, rank === 3 ? '#fff' : '#1B2333', 'center');
    text(c, m.name, x0 + 76, y0 + 40, '800 32px ' + FONT, '#fff');
    text(c, (s + 1) + ' 號位 · ' + m.model, x0 + 76, y0 + 72, '500 16px ' + FONT, '#9AA7BD');
    text(c, String(Math.round(st.score)), x0 + CARD_W - 22, y0 + 52, '800 54px ' + MONO, '#FFFFFF', 'right');
    // 胃容量
    const bx = x0 + 62, by = y0 + 108, bw = CARD_W - 62 - 84, f = clamp(st.fullness / this.cfg.MAX_FULLNESS, 0, 1);
    const jit = st.fullness >= 85 ? Math.sin(t * 60) * 2 : 0;
    text(c, '胃', x0 + 24, by + 9, '700 20px ' + FONT, '#C9D3E3');
    rr(c, bx, by, bw, 18, 9); c.fillStyle = 'rgba(255,255,255,.12)'; c.fill();
    if (f > 0.01) { rr(c, bx + jit, by, Math.max(18, bw * f), 18, 9); c.fillStyle = st.fullness >= 85 ? '#E0524D' : st.fullness >= 60 ? '#E8B53A' : '#4CAF7A'; c.fill(); }
    text(c, Math.round(st.fullness) + '/' + this.cfg.MAX_FULLNESS, x0 + CARD_W - 22, by + 10, '700 18px ' + MONO, '#C9D3E3', 'right');
    // 三色進度
    const dy = y0 + 166; let wild = st.comboWild;
    text(c, '三色', x0 + 24, dy, '700 18px ' + FONT, '#C9D3E3');
    ['GREEN', 'RED', 'GOLD'].forEach((k, i) => {
      const cx = x0 + 92 + i * 36, on = st.comboColors.indexOf(k) >= 0;
      c.beginPath(); c.arc(cx, dy, 13, 0, 7);
      if (on) { c.fillStyle = COL[k]; c.fill(); }
      else if (wild > 0) { wild--; c.fillStyle = rainbow(c, cx - 13, cx + 13); c.fill(); }
      else { c.fillStyle = 'rgba(255,255,255,.08)'; c.fill(); c.strokeStyle = COL[k]; c.lineWidth = 2.5; c.stroke(); }
    });
    // 疲勞標記
    if (st.lastColor && st.streak >= 1) {
      const mult = this.cfg.FATIGUE[Math.min(st.streak + 1, this.cfg.FATIGUE.length) - 1];
      rr(c, x0 + 196, dy - 15, 96, 30, 15); c.fillStyle = 'rgba(255,255,255,.09)'; c.fill();
      c.fillStyle = COL[st.lastColor]; c.beginPath(); c.arc(x0 + 213, dy, 8, 0, 7); c.fill();
      text(c, '再吃×' + mult, x0 + 226, dy + 1, '700 15px ' + FONT, mult <= 0.5 ? '#FF8A80' : '#C9D3E3');
    }
    // 冷卻
    if (st.cool > 0 || st.skipping) {
      const n = Math.max(st.cool, st.skipping ? 1 : 0);
      rr(c, x0 + CARD_W - 104, dy - 16, 84, 32, 16); c.fillStyle = st.hot ? 'rgba(224,82,77,.9)' : 'rgba(91,148,255,.85)'; c.fill();
      text(c, (st.hot ? '燙 ' : '冷卻 ') + n, x0 + CARD_W - 62, dy + 1, '800 17px ' + FONT, '#fff', 'center');
    }
    c.restore();
  };

  // ---------- 主繪製 ----------
  View.prototype.draw = function (T) {
    const c = this.ctx, R = this.R, cfg = this.cfg;
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.filter = 'none';
    const bg = this.img('assets/bg.jpg');
    if (bg) c.drawImage(bg, 0, 0, W, H); else { c.fillStyle = '#1B2333'; c.fillRect(0, 0, W, H); }
    if (!R || !R.turns.length) { this.drawTop(0, 0, null); return; }
    const N = R.turns.length, Tc = clamp(T, 0, N - 1e-6), k = Math.floor(Tc), p = Tc - k, rec = R.turns[k];
    const prevP = k > 0 ? R.turns[k - 1].players : R.seats.map(() => ({ score: 0, fullness: 0, cd: 0, streak: 0, lastColor: null, comboColors: [], comboWild: 0 }));
    const curP = rec.players || prevP, b = rec.players ? ease((p - P_ACT) / 0.3) : 0, late = p >= P_ACT + 0.1 && rec.players;
    const SP = cfg.SEAT_POS, seatX = SP.map(cellX);
    const evOf = (j, type, seat) => (R.turns[j] ? R.turns[j].events.filter(e => e.type === type && (seat === undefined || e.seat === seat)) : []);
    const since = (j) => T - (j + P_ACT);                         // 距離第 j 回合「動作瞬間」過了幾回合

    // 顯示用的玩家狀態
    const st = SP.map((_, s) => {
      const a = prevP[s], z = curP[s], src = late ? z : a;
      let hot = false;
      for (let j = k; j >= Math.max(0, k - 4); j--) if (evOf(j, 'hot_eat', s).length && (j < k || late)) { hot = true; break; }
      return { score: lerp(a.score, z.score, b), fullness: lerp(a.fullness, z.fullness, b), cool: late ? z.cd : a.cd, skipping: rec.actions[s] === null, hot: hot,
        streak: src.streak, lastColor: src.lastColor, comboColors: src.comboColors, comboWild: src.comboWild };
    });
    // 名次（動畫換位用）
    const rankOf = (pl) => { const o = pl.map((_, i) => i).sort((x, y) => pl[y].score - pl[x].score || x - y), r = []; o.forEach((s, i) => { r[s] = i; }); return r; };
    const r0 = rankOf(prevP), r1 = rankOf(curP), rb = ease((p - P_ACT - 0.1) / 0.35);

    // 出餐口標示
    const plaque = (x, y, s, w) => { rr(c, x - w / 2, y - 19, w, 38, 10); c.fillStyle = 'rgba(27,35,51,.88)'; c.fill(); c.strokeStyle = '#E8B53A'; c.lineWidth = 2; c.stroke(); text(c, s, x, y + 1, '700 20px ' + FONT, '#FFE9B0', 'center'); };
    plaque(84, BELT_TOP - 34, '主出餐口 ▶', 138); plaque(cellX(cfg.REFILL_OUTLET), 596, '▼ 補餐口', 120); plaque(W - 62, BELT_TOP - 34, '回收 ▶', 96);

    // 特製訂單聚光燈
    for (let j = Math.max(0, k - 1); j <= k; j++) for (const e of evOf(j, 'special_drop')) {
      const tau = T - j, a = j === k ? clamp(tau / 0.2, 0, 1) : clamp(1 - (tau - 1) / 0.5, 0, 1);
      if (a > 0) { const x = seatX[e.seat], g = c.createLinearGradient(0, 0, 0, BELT_Y + 30); g.addColorStop(0, 'rgba(255,236,160,0)'); g.addColorStop(1, 'rgba(255,236,160,' + 0.38 * a + ')'); c.fillStyle = g; c.beginPath(); c.moveTo(x - 30, 0); c.lineTo(x + 30, 0); c.lineTo(x + 120, BELT_Y + 30); c.lineTo(x - 120, BELT_Y + 30); c.fill(); }
    }
    // 角色
    for (let s = 0; s < SP.length; s++) {
      let bounce = 0, shake = 0;
      for (let j = Math.max(0, k - 1); j <= k; j++) {
        if (evOf(j, 'eat', s).length) { const tau = since(j) - 0.22; if (tau > 0 && tau < 0.5) bounce = Math.sin(tau / 0.5 * Math.PI); }
        for (const e of evOf(j, 'special_steal')) if (e.from === s) { const tau = since(j); if (tau > 0.2 && tau < 1) shake = Math.sin(tau * 50) * 9 * (1 - tau); }
        if (evOf(j, 'invalid_eat', s).length) { const tau = since(j); if (tau > 0 && tau < 0.7) shake = Math.sin(tau * 28) * 12 * (1 - tau / 0.7); }
      }
      const full = st[s].fullness >= 70 || evOf(k, 'invalid_eat', s).length > 0 && p >= P_ACT;
      this.drawChar(s, seatX[s], full, bounce, shake, st[s].skipping);
      if (st[s].hot && (st[s].cool > 0 || st[s].skipping)) {                    // 吃到過燙：頭上冒煙
        for (let i = 0; i < 5; i++) { const ph = (T * 1.6 + i * 0.2) % 1; c.fillStyle = 'rgba(255,255,255,' + 0.55 * (1 - ph) + ')'; c.beginPath(); c.arc(seatX[s] - 50 + i * 25 + Math.sin(ph * 6 + i) * 8, 250 - ph * 90, 10 + ph * 14, 0, 7); c.fill(); }
      }
    }
    // 座位標記
    for (let s = 0; s < SP.length; s++) { c.fillStyle = this.seatMeta(s).color; c.beginPath(); c.moveTo(seatX[s], BELT_Y + 42); c.lineTo(seatX[s] - 13, BELT_Y + 58); c.lineTo(seatX[s] + 13, BELT_Y + 58); c.fill(); }

    // 輸送帶上的盤子
    const belt = this.belt(k), mv = 1 - ease(p / P_MOVE), eaten = {};
    for (const e of rec.events) if (e.type === 'eat') eaten[SP[e.seat]] = e;
    if (k > 0) { const out = this.belt(k - 1)[cfg.BELT_LENGTH - 1]; if (out && mv > 0) this.drawPlate(out, cellX(cfg.BELT_LENGTH - mv), BELT_Y, 1, mv, T); }
    const flying = [];
    for (let i = cfg.BELT_LENGTH - 1; i >= 0; i--) {
      const pl = belt[i]; if (!pl) continue;
      let x = cellX(i), y = BELT_Y, sc = 1, al = 1;
      if (pl.age > 0 || (i === cfg.MAIN_OUTLET && !pl.special)) x = cellX(i - mv);
      else { const d = ease(p / P_MOVE); y = BELT_Y - (1 - outBack(d)) * (pl.special ? 420 : 150); al = clamp(d * 3, 0, 1); }       // 補餐／特製：從上方落下
      if (eaten[i] && rec.players && p >= P_ACT) { flying.push([pl, i, eaten[i]]); continue; }
      this.drawPlate(pl, x, y, sc, al, T);
    }
    for (const f of flying) { const q = clamp((p - P_ACT) / 0.3, 0, 1), e2 = ease(q); this.drawPlate(f[0], cellX(f[1]), lerp(BELT_Y, MOUTH_Y, e2) - Math.sin(q * Math.PI) * 60, lerp(1, 0.25, e2), 1 - Math.pow(q, 4), T); }

    // 計分卡
    for (let s = 0; s < SP.length; s++) this.drawCard(s, seatX[s], st[s], Math.round(lerp(r0[s], r1[s], rb)), T);

    // 特製訂單預告
    for (const e of rec.events) if (e.type === 'special_notice') {
      const x = seatX[e.seat], pop = outBack(clamp(p / 0.25, 0, 1)), yy = 150 + Math.sin(T * 8) * 5;
      c.save(); c.translate(x, yy); c.scale(pop, pop); rr(c, -150, -30, 300, 60, 30); c.fillStyle = rainbow(c, -150, 150); c.fill(); rr(c, -145, -25, 290, 50, 25); c.fillStyle = 'rgba(20,24,40,.92)'; c.fill();
      text(c, '🔔 特製訂單 下一回合送達', 0, 2, '800 21px ' + FONT, '#FFE38A', 'center'); c.restore();
    }
    // 事件跳字
    for (let j = Math.max(0, k - 2); j <= k; j++) {
      const tau = since(j); if (tau < 0 || tau > 1.9 || !R.turns[j].players) continue;
      const a = clamp(tau / 0.12, 0, 1) * clamp((1.9 - tau) / 0.5, 0, 1), rise = ease(tau / 1.9) * 70, row = [0, 0, 0, 0];
      for (const e of R.turns[j].events) {
        if (e.seat === undefined) continue;
        const x = seatX[e.seat]; let y = 236 - rise - row[e.seat] * 52, s = null, col = '#fff', size = 46;
        if (e.type === 'eat') { const pc = cfg.MENU[e.plate].color; s = '+' + e.gain; col = e.fatigue < 1 ? '#B9C0CC' : (COL[pc] || '#fff'); size = 58; if (e.fatigue < 1) { c.globalAlpha = a; text(c, '疲勞 ×' + e.fatigue + '（原 ' + e.base + '）', x, y + 44, '700 20px ' + FONT, '#D5DAE3', 'center', 'rgba(0,0,0,.75)', 5); } }
        else if (e.type === 'combo') { s = '三色連擊 +' + e.bonus; col = rainbow(c, x - 150, x + 150); size = 44; }
        else if (e.type === 'tea') { s = '🍵 喝茶 −' + e.relief; col = '#9BE7B0'; size = 38; }
        else if (e.type === 'invalid_eat') { s = e.reason === 'full' ? '💦 撐不下…' : '💨 撲空'; col = '#FFB4A8'; size = 40; }
        else if (e.type === 'hot_eat') { s = '🔥 好燙！'; col = '#FF8A65'; size = 38; }
        else if (e.type === 'special_steal') { s = '❗截胡 ' + this.seatMeta(e.from).name + ' 的訂單'; col = '#FFE38A'; size = 40; }
        else if (e.type === 'timeout') { s = '⏱ 超時'; col = '#FF8A80'; size = 38; }
        else if (e.type === 'error') { s = '💥 程式出錯'; col = '#FF8A80'; size = 38; }
        else if (e.type === 'bad_action') { s = '❓ 不合法動作'; col = '#FF8A80'; size = 34; }
        else if (e.type === 'bank_exhausted' || e.type === 'init_fail' || e.type === 'fault_limit') { s = '☠ 停擺（整局只能等）'; col = '#FF8A80'; size = 36; }
        if (!s) continue;
        row[e.seat]++;
        c.globalAlpha = a; const pop = e.type === 'eat' || e.type === 'combo' ? 0.7 + 0.3 * outBack(clamp(tau / 0.25, 0, 1)) : 1;
        c.save(); c.translate(x, y); c.scale(pop, pop); text(c, s, 0, 0, '900 ' + size + 'px ' + (e.type === 'eat' ? MONO : FONT), col, 'center', 'rgba(12,16,28,.92)', 9); c.restore();
      }
      c.globalAlpha = 1;
    }
    // 事件字幕（最近一則重點事件）
    let cap = null;
    for (let j = k; j >= Math.max(0, k - 3) && !cap; j--) {
      const tau = T - j; if (j === k && p < 0.1) continue;
      const evs = R.turns[j].events, nm = (s) => this.seatMeta(s).name, late2 = j < k || p >= P_ACT;
      let e;
      if (late2 && (e = evs.find(x => x.type === 'special_steal'))) cap = ['❗ ' + nm(e.seat) + ' 截胡了 ' + nm(e.from) + ' 的特製海鮮丼！', tau - P_ACT];
      else if (late2 && (e = evs.find(x => x.type === 'bank_exhausted' || x.type === 'init_fail' || x.type === 'fault_limit'))) cap = ['☠ ' + nm(e.seat) + ' 的機器人停擺了，剩下的回合只能乾等', tau - P_ACT];
      else if ((e = evs.find(x => x.type === 'special_drop'))) cap = ['🍱 特製海鮮丼送到 ' + nm(e.seat) + ' 面前' + (e.replaced ? '（原本的' + cfg.MENU[e.replaced].name + '被收走）' : ''), tau];
      else if (late2 && (e = evs.find(x => x.type === 'hot_eat'))) cap = ['🔥 ' + nm(e.seat) + ' 硬吃過燙的和牛，要多休息 2 回合', tau - P_ACT];
      else if (late2 && (e = evs.find(x => x.type === 'combo'))) cap = ['✨ ' + nm(e.seat) + ' 湊齊三色，+' + e.bonus + ' 分', tau - P_ACT];
      else if (late2 && (e = evs.find(x => x.type === 'invalid_eat' && x.reason === 'full'))) cap = ['💦 ' + nm(e.seat) + ' 想吃' + cfg.MENU[e.plate].name + '，但是撐不下了', tau - P_ACT];
      else if ((e = evs.find(x => x.type === 'special_notice'))) cap = ['🔔 下一回合：特製訂單送往 ' + nm(e.seat), tau];
    }
    if (cap && cap[1] < 3) {
      const a = clamp(cap[1] / 0.15, 0, 1) * clamp((3 - cap[1]) / 0.6, 0, 1);
      c.globalAlpha = a; c.font = '700 24px ' + FONT; const w = c.measureText(cap[0]).width + 56;
      rr(c, W / 2 - w / 2, 800, w, 42, 21); c.fillStyle = 'rgba(19,25,40,.90)'; c.fill(); text(c, cap[0], W / 2, 822, '700 24px ' + FONT, '#FFF3D6', 'center'); c.globalAlpha = 1;
    }
    this.drawTop(k, p, R);
    if (R.final && T > N) this.drawResult(T - N);
  };

  View.prototype.drawTop = function (k, p, R) {
    const c = this.ctx, g = c.createLinearGradient(0, 0, 0, 96); g.addColorStop(0, 'rgba(14,18,30,.92)'); g.addColorStop(1, 'rgba(14,18,30,0)');
    c.fillStyle = g; c.fillRect(0, 0, W, 96);
    text(c, '迴轉壽司大胃王', 34, 36, '900 34px ' + FONT, '#FFE9B0');
    if (this.title) text(c, this.title, 300, 38, '500 21px ' + FONT, '#C9D3E3');
    if (!R) return;
    const N = this.cfg.MAX_TURNS, bx = W - 640, bw = 420, by = 30, prog = clamp((k + p) / N, 0, 1);
    text(c, '回合', bx - 150, 37, '700 22px ' + FONT, '#C9D3E3');
    text(c, String(Math.min(k + 1, N)).padStart(3, '0') + '/' + N, bx - 96, 37, '800 26px ' + MONO, '#fff');
    rr(c, bx + 30, by, bw, 14, 7); c.fillStyle = 'rgba(255,255,255,.16)'; c.fill();
    rr(c, bx + 30, by, Math.max(14, bw * prog), 14, 7); c.fillStyle = '#E8B53A'; c.fill();
    for (const s of R.specials || []) { const x = bx + 30 + bw * (s.turn / N); c.save(); c.translate(x, by + 7); c.rotate(Math.PI / 4); c.fillStyle = s.turn <= k ? 'rgba(255,255,255,.55)' : rainbow(c, -6, 6); c.fillRect(-5.5, -5.5, 11, 11); c.restore(); }
    text(c, '◆ 特製訂單', W - 34, 37, '500 17px ' + FONT, '#C9D3E3', 'right');
  };

  View.prototype.drawResult = function (tau) {
    const c = this.ctx, R = this.R, a = clamp(tau / 0.8, 0, 1), order = R.final.rank, sc = R.final.scores;
    c.fillStyle = 'rgba(10,14,24,' + 0.78 * a + ')'; c.fillRect(0, 0, W, H);
    c.globalAlpha = a; text(c, '結算', W / 2, 120, '900 76px ' + FONT, '#FFE9B0', 'center'); c.globalAlpha = 1;
    const colW = 380, hs = [470, 390, 330, 280], xs = [W / 2 - colW * 0.5, W / 2 - colW * 1.5, W / 2 + colW * 0.5, W / 2 + colW * 1.5], medal = ['#F5C542', '#C9D1DC', '#D0905A', '#5B6478'];
    order.forEach((s, r) => {
      const t0 = 0.5 + (3 - r) * 0.55, q = outBack(clamp((tau - t0) / 0.7, 0, 1)); if (tau < t0) return;
      const m = this.seatMeta(s), x = xs[r], h = hs[r] * Math.min(q, 1.04), top = H - 60 - h;
      rr(c, x - colW / 2 + 18, top, colW - 36, h + 80, 22); const g = c.createLinearGradient(0, top, 0, H); g.addColorStop(0, m.color); g.addColorStop(1, 'rgba(19,25,40,.95)'); c.fillStyle = g; c.fill();
      const face = m.sprite ? this.img('assets/chars/' + m.sprite + (r === 0 ? '' : '_full') + '_face.webp') : null, fy = top - 110;
      c.save(); c.beginPath(); c.arc(x, fy, 96, 0, 7); c.fillStyle = '#1B2333'; c.fill(); c.clip();
      if (face) c.drawImage(face, x - 96, fy - 96, 192, 192); else if (m.mascot) { c.fillStyle = '#FBEBD3'; c.fillRect(x - 96, fy - 96, 192, 192); c.font = '130px "Segoe UI Emoji","Apple Color Emoji",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(m.mascot[r === 0 ? 0 : 1], x, fy + 8); }
      c.restore(); c.beginPath(); c.arc(x, fy, 96, 0, 7); c.strokeStyle = medal[r]; c.lineWidth = 8; c.stroke();
      if (r === 0) { c.font = '84px "Segoe UI Emoji","Apple Color Emoji",sans-serif'; c.textAlign = 'center'; c.fillText('👑', x, fy - 118 + Math.sin(tau * 4) * 5); }
      c.fillStyle = medal[r]; c.beginPath(); c.arc(x, top + 62, 38, 0, 7); c.fill(); text(c, String(r + 1), x, top + 65, '900 44px ' + MONO, r === 3 ? '#fff' : '#1B2333', 'center');
      text(c, m.name, x, top + 140, '900 44px ' + FONT, '#fff', 'center', 'rgba(0,0,0,.4)', 6);
      text(c, (s + 1) + ' 號位', x, top + 186, '500 22px ' + FONT, 'rgba(255,255,255,.8)', 'center');
      const cnt = Math.round(sc[s] * ease((tau - t0) / 1.2));
      text(c, String(cnt), x, top + 248, '900 68px ' + MONO, '#fff', 'center', 'rgba(0,0,0,.35)', 6);
    });
  };
  window.SushiView = View;
})();
