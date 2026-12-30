// 畫面：由「回放＋時間」決定每一格，不靠即時運算；重播與重錄會得到一樣的畫面。
// 構圖：鏡頭在人的背後，看他在咖啡機上輸入、機器製作，再轉過身來喝。
// 所有文字都用 Canvas 的 fillText 畫出來，回放檔裡的任何字串都不會變成網頁內容。
(function (root) {
  'use strict';
  const M = root.CoffeeMenu, W = 1280, H = 720;
  const FONT = '"Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif', MONO = '"Consolas", "Courier New", "Microsoft JhengHei", monospace';
  const C = { paper: '#d9d3bf', ink: '#24211b', faint: '#7c7666', red: '#a3241c', green: '#2c6a3b', amber: '#b9781a', crt: '#7dffa0', orange: '#d9741c', orangeD: '#a3520f' };
  const LIQ = { coffee: [74, 44, 23], milk: [236, 228, 208], water: [150, 205, 228], alcohol: [214, 176, 74], soda: [185, 230, 214], fruit: [224, 98, 62] };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
  const txt = (v, n) => String(v == null ? '' : v).slice(0, n || 60);
  const hash = (s) => { s = String(s); let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const MX = 70, MY = 70, MW = 430, MH = 570, CUPX = MX + 215, CUPY = MY + 498;      // 咖啡機與取杯口的位置

  function liquidRGB(order) {
    if (!order || order.special != null || !order.bases) return [120, 108, 92];
    const c = [0, 0, 0]; order.bases.forEach(b => { const q = LIQ[b] || [120, 110, 95]; c[0] += q[0]; c[1] += q[1]; c[2] += q[2]; });
    return c.map(v => Math.round(v / order.bases.length));
  }
  const rgb = (c, k) => 'rgb(' + c.map(v => Math.round(clamp(v * (k || 1), 0, 255))).join(',') + ')';
  function label(ctx, s, x, y, size, color, align, font, weight) {
    ctx.font = (weight || '') + ' ' + size + 'px ' + (font || FONT); ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(s, x, y);
  }
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  const box = (ctx, x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };

  // ---------- 背景 ----------
  function drawLabRoom(ctx, t) {
    const g = ctx.createLinearGradient(0, 0, 0, 520); g.addColorStop(0, '#1d211f'); g.addColorStop(1, '#2c312e');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, 520);
    ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 2;
    for (let x = 0; x <= W; x += 174) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 520); ctx.stroke(); }
    for (const y of [170, 345]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.fillStyle = 'rgba(255,255,255,0.03)'; for (let x = 8; x < W; x += 174) for (const y of [8, 178, 353]) { ctx.fillRect(x, y, 4, 4); ctx.fillRect(x + 154, y, 4, 4); }
    box(ctx, 0, 22, W, 12, '#3b413d'); box(ctx, 0, 34, W, 3, '#15181a');
    for (let x = 60; x < W; x += 230) box(ctx, x, 18, 14, 22, '#565d58');
    box(ctx, 800, 44, 8, 30, '#3b413d'); ctx.fillStyle = '#23272a'; rr(ctx, 772, 70, 64, 30, 5); ctx.fill(); ctx.fillStyle = '#0b0d0e'; ctx.beginPath(); ctx.arc(782, 85, 9, 0, 7); ctx.fill();
    ctx.fillStyle = Math.floor(t * 1.2) % 2 ? '#d1362b' : '#5a1512'; ctx.beginPath(); ctx.arc(826, 78, 3.5, 0, 7); ctx.fill();
    ctx.fillStyle = '#30362f'; ctx.fillRect(700, 190, 150, 330); ctx.strokeStyle = '#191c1a'; ctx.lineWidth = 6; ctx.strokeRect(700, 190, 150, 330);
    box(ctx, 716, 212, 118, 60, '#0d1210'); box(ctx, 716, 300, 118, 4, '#191c1a');
    for (let i = 0; i < 6; i++) { ctx.fillStyle = i % 2 ? '#b89a1e' : '#1b1b19'; ctx.fillRect(700 + i * 25, 498, 25, 22); }
    label(ctx, '07', 775, 258, 34, '#3d463f', 'center', MONO, 'bold');
    const f = ctx.createLinearGradient(0, 520, 0, 650); f.addColorStop(0, '#3b3f3a'); f.addColorStop(1, '#262926'); ctx.fillStyle = f; ctx.fillRect(0, 520, W, 130);
    for (let x = -30; x < W; x += 46) { ctx.fillStyle = '#b89a1e'; ctx.beginPath(); ctx.moveTo(x, 520); ctx.lineTo(x + 23, 520); ctx.lineTo(x + 9, 534); ctx.lineTo(x - 14, 534); ctx.fill(); }
    box(ctx, 0, 534, W, 3, 'rgba(0,0,0,0.4)');
    ctx.strokeStyle = 'rgba(0,0,0,0.2)'; ctx.lineWidth = 2; for (let x = -200; x < W + 200; x += 150) { ctx.beginPath(); ctx.moveTo(x, 650); ctx.lineTo(435 + (x - 435) * 0.72, 537); ctx.stroke(); }
    label(ctx, 'SITE-19 ・ 收容間 07', 842, 178, 15, '#7f7a69', 'right', MONO);
  }
  function drawOffice(ctx, t) {
    const g = ctx.createLinearGradient(0, 0, 0, 520); g.addColorStop(0, '#8c8a7c'); g.addColorStop(1, '#a5a293'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, 520);
    box(ctx, 0, 0, W, 30, '#6f6e63'); for (let x = 0; x < W; x += 120) box(ctx, x, 0, 2, 30, '#5d5c52');
    for (const x of [250, 650]) { box(ctx, x, 20, 190, 12, '#e9ecdf'); const fl = 0.16 + 0.03 * Math.sin(t * 31 + x); const lg = ctx.createLinearGradient(0, 30, 0, 300); lg.addColorStop(0, 'rgba(240,244,220,' + fl + ')'); lg.addColorStop(1, 'rgba(240,244,220,0)'); ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(x, 32); ctx.lineTo(x + 190, 32); ctx.lineTo(x + 290, 300); ctx.lineTo(x - 100, 300); ctx.fill(); }
    box(ctx, 560, 80, 300, 190, '#5c6b73'); box(ctx, 568, 88, 284, 174, '#b9cdd3');
    box(ctx, 600, 150, 60, 112, '#8ea2a8'); box(ctx, 680, 120, 44, 142, '#97abb0'); box(ctx, 742, 170, 80, 92, '#8498a0');
    for (let y = 90; y < 262; y += 11) box(ctx, 568, y, 284, 5, 'rgba(232,230,214,0.85)');
    box(ctx, 708, 88, 4, 174, '#5c6b73'); box(ctx, 846, 88, 2, 150, '#d8d6c8');
    box(ctx, 530, 300, 150, 110, '#7a5b3a'); box(ctx, 537, 307, 136, 96, '#b08a5c');
    const notes = [[545, 315, 44, 34, '#efe9c9', -0.05], [598, 318, 40, 46, '#d9e4ee', 0.04], [612, 368, 50, 28, '#f1d6cf', -0.03], [546, 358, 52, 38, '#e9e4d6', 0.06]];
    notes.forEach(n => { ctx.save(); ctx.translate(n[0] + n[2] / 2, n[1] + n[3] / 2); ctx.rotate(n[5]); box(ctx, -n[2] / 2, -n[3] / 2, n[2], n[3], n[4]); ctx.fillStyle = 'rgba(0,0,0,0.3)'; for (let k = 0; k < 3; k++) ctx.fillRect(-n[2] / 2 + 5, -n[3] / 2 + 7 + k * 8, n[2] - 12, 2); ctx.fillStyle = '#b5362c'; ctx.beginPath(); ctx.arc(0, -n[3] / 2 + 3, 3, 0, 7); ctx.fill(); ctx.restore(); });
    label(ctx, '請勿餵食咖啡機', 605, 430, 14, '#4d4a40', 'center');
    ctx.fillStyle = '#e9e6d8'; ctx.beginPath(); ctx.arc(800, 340, 30, 0, 7); ctx.fill(); ctx.strokeStyle = '#3b3a34'; ctx.lineWidth = 4; ctx.stroke();
    ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(800, 340); ctx.lineTo(800 + 14 * Math.cos(t * 0.05 - 1), 340 + 14 * Math.sin(t * 0.05 - 1)); ctx.moveTo(800, 340); ctx.lineTo(800 + 22 * Math.cos(t * 0.6), 340 + 22 * Math.sin(t * 0.6)); ctx.stroke();
    box(ctx, 520, 440, 350, 80, '#6d7f86'); box(ctx, 520, 436, 350, 6, '#4f5d63'); box(ctx, 690, 440, 4, 80, '#4f5d63');
    box(ctx, 560, 408, 70, 32, '#2c2f33'); box(ctx, 564, 412, 62, 22, '#7fb0c9'); box(ctx, 588, 434, 14, 8, '#2c2f33');
    box(ctx, 820, 470, 44, 50, '#a0613a'); ctx.fillStyle = '#4f7f46'; for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.ellipse(842 + Math.cos(i * 0.9) * 22, 452 - Math.abs(Math.sin(i * 1.7)) * 34, 9, 24, (i - 3) * 0.3, 0, 7); ctx.fill(); }
    box(ctx, 0, 506, W, 14, '#7d7b6e');
    const f = ctx.createLinearGradient(0, 520, 0, 650); f.addColorStop(0, '#5a6673'); f.addColorStop(1, '#3e4751'); ctx.fillStyle = f; ctx.fillRect(0, 520, W, 130);
    ctx.fillStyle = 'rgba(255,255,255,0.035)'; for (let y = 524; y < 650; y += 8) for (let x = (y % 16) * 2; x < W; x += 34) ctx.fillRect(x, y, 14, 2);
    label(ctx, '員工休息室 B2', 842, 64, 16, '#4d4a40', 'right', FONT, 'bold');
  }

  // ---------- 咖啡機 ----------
  // lines：螢幕文字；mode：null / 'alarm' / 'deny'（紅字閃爍）；pour：出水進度 0~1
  function drawMachine(ctx, lines, t, mode, typing, pour, liq) {
    const x = MX, y = MY, w = MW, h = MH;
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.ellipse(x + w / 2 + 14, y + h + 4, w * 0.6, 18, 0, 0, 7); ctx.fill();
    box(ctx, x + w, y + 60, 26, 16, '#4a4f4b'); box(ctx, x + w + 18, y + 60, 12, h - 100, '#4a4f4b'); for (let k = 0; k < 4; k++) box(ctx, x + w + 14, y + 110 + k * 110, 20, 9, '#646a65');
    ctx.fillStyle = '#3d423e'; rr(ctx, x - 8, y - 8, w + 16, h + 14, 14); ctx.fill();
    const g = ctx.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, '#727873'); g.addColorStop(0.12, '#939994'); g.addColorStop(0.6, '#858b86'); g.addColorStop(1, '#5c625d');
    ctx.fillStyle = g; rr(ctx, x, y, w, h, 8); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fillRect(x + 10, y + 6, 26, h - 14);
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; for (const p of [[14, 14], [w - 22, 14], [14, h - 22], [w - 22, h - 22], [14, 200], [w - 22, 200], [14, 322], [w - 22, 322]]) { ctx.beginPath(); ctx.arc(x + p[0] + 4, y + p[1] + 4, 4, 0, 7); ctx.fill(); }
    ctx.strokeStyle = 'rgba(0,0,0,0.13)'; ctx.lineWidth = 1.5; for (const s of [[60, 540, 130, 527], [330, 214, 385, 232], [300, 548, 392, 544], [40, 330, 76, 372]]) { ctx.beginPath(); ctx.moveTo(x + s[0], y + s[1]); ctx.lineTo(x + s[2], y + s[3]); ctx.stroke(); }
    ctx.fillStyle = '#35261a'; rr(ctx, x + 36, y + 14, w - 72, 38, 4); ctx.fill(); ctx.strokeStyle = '#a98a55'; ctx.lineWidth = 2; ctx.strokeRect(x + 41, y + 19, w - 82, 28);
    label(ctx, 'COFFEE ・ 咖 啡', x + w / 2, y + 41, 22, '#e2cf9e', 'center', MONO, 'bold');
    // 螢幕
    ctx.fillStyle = '#2a2e2b'; rr(ctx, x + 32, y + 62, w - 64, 142, 10); ctx.fill();
    ctx.fillStyle = '#04100a'; rr(ctx, x + 44, y + 72, w - 88, 122, 14); ctx.fill();
    ctx.save(); rr(ctx, x + 44, y + 72, w - 88, 122, 14); ctx.clip();
    const sg = ctx.createRadialGradient(x + w / 2, y + 133, 10, x + w / 2, y + 133, 190); sg.addColorStop(0, mode ? 'rgba(120,20,14,0.55)' : 'rgba(22,84,46,0.7)'); sg.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = sg; ctx.fillRect(x + 44, y + 72, w - 88, 122);
    const col = mode ? (Math.floor(t * 5) % 2 ? '#ff6a58' : '#8a231b') : C.crt;
    ctx.shadowColor = col; ctx.shadowBlur = 8;
    lines.forEach((s, i) => label(ctx, s, x + 60, y + 102 + i * 27, 21, col, 'left', MONO, 'bold'));
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; for (let yy = y + 72; yy < y + 194; yy += 4) ctx.fillRect(x + 44, yy, w - 88, 1.5);
    ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.beginPath(); ctx.ellipse(x + 130, y + 96, 70, 16, -0.2, 0, 7); ctx.fill();
    ctx.restore();
    // 指示燈與警示貼紙
    const busy = pour > 0 && pour < 1;
    [['PWR', '#4fd06a', true], ['BREW', '#e6b23a', busy], ['ERR', '#e0463a', !!mode && Math.floor(t * 5) % 2 === 0]].forEach((L, i) => {
      ctx.fillStyle = L[2] ? L[1] : '#2b2f2c'; ctx.beginPath(); ctx.arc(x + 50 + i * 74, y + 214, 6, 0, 7); ctx.fill();
      if (L[2]) { ctx.globalAlpha = 0.28; ctx.fillStyle = L[1]; ctx.beginPath(); ctx.arc(x + 50 + i * 74, y + 214, 11, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
      label(ctx, L[0], x + 62 + i * 74, y + 219, 12, '#2f332f', 'left', MONO, 'bold');
    });
    box(ctx, x + w - 122, y + 206, 84, 16, '#d9c23a'); for (let k = 0; k < 5; k++) { ctx.fillStyle = '#1d1d1b'; ctx.beginPath(); ctx.moveTo(x + w - 122 + k * 16, y + 222); ctx.lineTo(x + w - 114 + k * 16, y + 222); ctx.lineTo(x + w - 106 + k * 16, y + 206); ctx.lineTo(x + w - 114 + k * 16, y + 206); ctx.fill(); }
    // 鍵盤
    ctx.fillStyle = '#1f2220'; rr(ctx, x + 32, y + 230, w - 64, 92, 6); ctx.fill();
    const hit = typing ? Math.floor(t * 11) : -1;
    for (let r = 0; r < 3; r++) for (let k = 0; k < 13 - r; k++) { const on = typing && ((hit * 7 + r * 5) % (13 - r)) === k && (hit % 3) === r; ctx.fillStyle = on ? '#f0f3e6' : '#676d67'; rr(ctx, x + 42 + k * 26.6 + r * 11, y + 238 + r * 20 + (on ? 1 : 0), 22, 16, 3); ctx.fill(); ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(x + 42 + k * 26.6 + r * 11, y + 251 + r * 20, 22, 3); }
    ctx.fillStyle = '#676d67'; rr(ctx, x + 124, y + 298, 180, 16, 3); ctx.fill(); rr(ctx, x + 44, y + 298, 70, 16, 3); ctx.fill(); rr(ctx, x + 314, y + 298, 70, 16, 3); ctx.fill();
    // 取杯口
    ctx.fillStyle = '#0c0e0d'; rr(ctx, x + 90, y + 334, 250, 186, 10); ctx.fill();
    const ag = ctx.createLinearGradient(0, y + 334, 0, y + 520); ag.addColorStop(0, 'rgba(255,255,255,0.10)'); ag.addColorStop(0.3, 'rgba(255,255,255,0)'); ctx.fillStyle = ag; rr(ctx, x + 90, y + 334, 250, 186, 10); ctx.fill();
    box(ctx, x + 196, y + 334, 38, 20, '#3a3f3b'); box(ctx, x + 206, y + 354, 18, 14, '#555b56'); box(ctx, x + 211, y + 368, 8, 6, '#2a2d2b');
    if (busy) { ctx.fillStyle = rgb(liq || [120, 108, 92]); ctx.fillRect(x + 212 + Math.sin(t * 40) * 1.2, y + 374, 6, 110); }
    box(ctx, x + 90, y + 500, 250, 20, '#2b2f2c'); ctx.fillStyle = '#0c0e0d'; for (let k = 0; k < 15; k++) ctx.fillRect(x + 100 + k * 16, y + 505, 9, 9);
    for (let k = 0; k < 5; k++) box(ctx, x + 40, y + 532 + k * 6, 110, 3, '#4b514c');
    ctx.save(); ctx.translate(x + 290, y + 544); ctx.rotate(-0.04); box(ctx, -80, -14, 160, 28, '#e7e1cc'); box(ctx, -80, -14, 26, 28, '#1d1d1b'); label(ctx, '294', -67, 5, 12, '#e7e1cc', 'center', MONO, 'bold'); label(ctx, 'ITEM #: SCP-294', -46, 5, 13, '#24211b', 'left', MONO, 'bold'); ctx.restore();
  }

  // ---------- 杯子 ----------
  function drawCup(ctx, cx, by, order, fill, looks, t, tilt, alpha, sc) {
    const cup = order && order.cup, k = sc || 1.5, cw = (cup === 'espresso' ? 30 : cup === 'xl' ? 58 : 46) * k, ch = (cup === 'espresso' ? 34 : cup === 'xl' ? 94 : 70) * k, tp = order && order.topping;
    const has = (l) => looks && looks.indexOf(l) >= 0, A = alpha == null ? 1 : alpha, ry = cw * 0.13, bw = cw * 0.72, std = order && order.special == null && order.bases;
    let liq = liquidRGB(order); if (has('color')) { const hh = (t * 150) % 360; liq = [0, 1, 2].map(i => 128 + 110 * Math.sin((hh + i * 120) * Math.PI / 180)); }
    ctx.save(); ctx.globalAlpha = A; ctx.translate(cx, by); ctx.rotate(-1.2 * ease(tilt || 0));
    if (has('glow')) { const p = 0.5 + 0.25 * Math.sin(t * 5); const g = ctx.createRadialGradient(0, -ch / 2, 6, 0, -ch / 2, ch * 1.3); g.addColorStop(0, 'rgba(170,255,120,' + p + ')'); g.addColorStop(1, 'rgba(170,255,120,0)'); ctx.fillStyle = g; ctx.fillRect(-ch * 1.5, -ch * 1.9, ch * 3, ch * 2.8); }
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, 2, bw / 2 + 6, 6, 0, 0, 7); ctx.fill();
    const body = () => { ctx.beginPath(); ctx.moveTo(-cw / 2, -ch); ctx.lineTo(cw / 2, -ch); ctx.lineTo(bw / 2, -4); ctx.quadraticCurveTo(0, 6, -bw / 2, -4); ctx.closePath(); };
    body(); ctx.fillStyle = 'rgba(226,232,228,0.30)'; ctx.fill();
    const lv = clamp(fill, 0, 1) * (1 - 0.85 * (tilt || 0)) * 0.86, ly = -4 - (ch - 8) * lv, lw = bw + (cw - bw) * lv;
    if (lv > 0.01) {
      ctx.save(); body(); ctx.clip();
      const lg = ctx.createLinearGradient(-cw / 2, 0, cw / 2, 0); lg.addColorStop(0, rgb(liq, 0.78)); lg.addColorStop(0.35, rgb(liq, 1.08)); lg.addColorStop(1, rgb(liq, 0.7)); ctx.fillStyle = lg; ctx.fillRect(-cw, ly, cw * 2, ch);
      if (std) {
        const rnd = (i) => { const v = Math.sin(i * 127.1 + 3.3) * 43758.5; return v - Math.floor(v); }, dep = (ch - 8) * lv;
        if (tp === 'pearl') { ctx.fillStyle = '#17110d'; for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc((rnd(i) - 0.5) * bw * 0.85, -8 - rnd(i + 20) * Math.min(24, Math.max(0, dep - 8)), 3.4 * k, 0, 7); ctx.fill(); } }
        if (tp === 'coconut') { ctx.fillStyle = 'rgba(250,250,240,0.85)'; for (let i = 0; i < 8; i++) ctx.fillRect((rnd(i) - 0.5) * bw * 0.8, -12 - rnd(i + 9) * dep * 0.6, 5 * k, 5 * k); }
        if (tp === 'grassjelly') { ctx.fillStyle = 'rgba(22,26,20,0.9)'; for (let i = 0; i < 7; i++) ctx.fillRect((rnd(i) - 0.5) * bw * 0.8, -14 - rnd(i + 5) * dep * 0.5, 7 * k, 6 * k); }
        if (tp === 'caramel') { ctx.strokeStyle = '#a8621c'; ctx.lineWidth = 3; ctx.beginPath(); for (let i = 0; i <= 8; i++) ctx.lineTo(-lw / 2 + lw * i / 8, ly + 8 + (i % 2) * 12); ctx.stroke(); }
        if (order.bases.indexOf('soda') >= 0) { ctx.fillStyle = 'rgba(255,255,255,0.7)'; for (let i = 0; i < 6; i++) { const p = (t * 0.7 + i * 0.17) % 1; ctx.beginPath(); ctx.arc(-lw * 0.3 + i * lw * 0.12, -6 - p * dep, 2.4, 0, 7); ctx.fill(); } }
      }
      ctx.restore();
      ctx.fillStyle = rgb(liq, 1.18); ctx.beginPath(); ctx.ellipse(0, ly, lw / 2 - 1, ry * 0.8, 0, 0, 7); ctx.fill();
      if (std && tp === 'marshmallow') { ctx.fillStyle = '#fbf3ee'; for (let i = 0; i < 4; i++) { rr(ctx, -lw * 0.36 + i * lw * 0.2, ly - 9 + (i % 2) * 3, 8 * k, 7 * k, 4); ctx.fill(); } }
      if (std && tp === 'seasalt') { ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.ellipse(0, ly, lw / 2 - 3, ry * 0.6, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#b9c7cc'; for (let i = 0; i < 6; i++) ctx.fillRect(-lw * 0.3 + i * lw * 0.11, ly - 2 + (i % 3), 3, 3); }
    }
    if (has('frost')) { body(); ctx.fillStyle = 'rgba(205,236,255,0.5)'; ctx.fill(); }
    body(); ctx.strokeStyle = 'rgba(240,244,240,0.85)'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(0, -ch, cw / 2, ry, 0, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fillRect(-cw * 0.36, -ch * 0.86, cw * 0.09, ch * 0.66);
    if (cup !== 'espresso') { ctx.fillStyle = 'rgba(217,211,191,0.92)'; const sy = -ch * 0.58, sw1 = bw + (cw - bw) * 0.62, sw2 = bw + (cw - bw) * 0.3; ctx.beginPath(); ctx.moveTo(-sw1 / 2, sy); ctx.lineTo(sw1 / 2, sy); ctx.lineTo(sw2 / 2, sy + ch * 0.3); ctx.lineTo(-sw2 / 2, sy + ch * 0.3); ctx.fill(); label(ctx, '294', 0, sy + ch * 0.21, 9 * k, '#24211b', 'center', MONO, 'bold'); }
    if (has('frost')) { ctx.strokeStyle = '#eaf8ff'; ctx.lineWidth = 2; for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.3, px = Math.cos(a) * cw * 0.5, py = -ch / 2 + Math.sin(a) * ch * 0.5; for (let q = 0; q < 3; q++) { ctx.beginPath(); ctx.moveTo(px - 9 * Math.cos(q * 1.05), py - 9 * Math.sin(q * 1.05)); ctx.lineTo(px + 9 * Math.cos(q * 1.05), py + 9 * Math.sin(q * 1.05)); ctx.stroke(); } } ctx.fillStyle = '#dff4ff'; for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-bw / 2 + i * bw / 3 - 5, -2); ctx.lineTo(-bw / 2 + i * bw / 3 + 5, -2); ctx.lineTo(-bw / 2 + i * bw / 3, 12 + (i % 2) * 7); ctx.fill(); } }
    if (has('smoke')) for (let i = 0; i < 7; i++) { const p = ((t * 0.45 + i * 0.143) % 1), sx = Math.sin(t * 1.8 + i * 2) * 14 + (i - 3) * 7; ctx.fillStyle = 'rgba(206,206,198,' + (0.5 * (1 - p)) + ')'; ctx.beginPath(); ctx.arc(sx, -ch - 10 - p * 110, 9 + p * 20, 0, 7); ctx.fill(); }
    if (has('sound')) { ctx.strokeStyle = 'rgba(245,224,140,0.95)'; ctx.lineWidth = 4; for (let i = 0; i < 3; i++) { const p = (t * 1.6 + i / 3) % 1; ctx.globalAlpha = A * (1 - p); for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * (cw / 2 + 6), -ch / 2, 14 + p * 44, s > 0 ? -0.7 : Math.PI - 0.7, s > 0 ? 0.7 : Math.PI + 0.7); ctx.stroke(); } } }
    ctx.restore();
  }

  // ---------- 人 ----------
  // 每個人的長相由 id 決定：膚色、髮型、眼睛、眉毛、嘴。表情一律很厭世。
  const SKIN = ['#dcbb9c', '#c99c78', '#e6cdb2', '#b98b66'], HAIR = ['#1f1a17', '#3a2a1e', '#5b5b5b', '#2a2a30'];
  function looksOf(id) { const h = hash(id); return { skin: SKIN[h % 4], hair: HAIR[(h >> 3) % 4], style: (h >> 5) % 5, eye: (h >> 8) % 5, brow: (h >> 11) % 4, mouth: (h >> 13) % 4, glasses: ((h >> 16) % 4) === 0, tall: ((h >> 18) % 5) - 2 }; }
  // 頭：以 (0,0) 為中心、半徑 r。state：idle / drink / dead / burn；back：背面
  function drawHead(ctx, r, v, state, back, t) {
    const sk = state === 'burn' ? '#e58468' : state === 'dead' ? '#b9c2ad' : v.skin;
    ctx.fillStyle = sk; ctx.beginPath(); ctx.ellipse(-r * 0.98, r * 0.05, r * 0.16, r * 0.24, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(r * 0.98, r * 0.05, r * 0.16, r * 0.24, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 0, r, r * 1.08, 0, 0, 7); ctx.fill();
    ctx.fillStyle = v.hair;
    if (back) {
      if (v.style === 0) { ctx.fillStyle = 'rgba(0,0,0,0.08)'; ctx.beginPath(); ctx.ellipse(0, -r * 0.2, r * 0.7, r * 0.6, 0, 0, 7); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.ellipse(-r * 0.3, -r * 0.5, r * 0.22, r * 0.12, -0.5, 0, 7); ctx.fill(); }
      else if (v.style === 4) { ctx.beginPath(); ctx.ellipse(0, r * 0.42, r * 0.96, r * 0.56, 0, 0, Math.PI); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.beginPath(); ctx.ellipse(0, -r * 0.55, r * 0.3, r * 0.14, 0, 0, 7); ctx.fill(); }
      else { ctx.beginPath(); ctx.ellipse(0, -r * 0.06, r * 1.03, r * (v.style === 3 ? 1.12 : 1.02), 0, 0, 7); ctx.fill(); ctx.fillStyle = sk; ctx.fillRect(-r * 0.5, r * (v.style === 1 ? 0.62 : 0.84), r, r * 0.5); }
      return;
    }
    if (v.style === 1) { ctx.beginPath(); ctx.ellipse(0, -r * 0.34, r * 1.0, r * 0.78, 0, Math.PI, 0); ctx.fill(); }
    if (v.style === 2) { ctx.beginPath(); ctx.ellipse(0, -r * 0.4, r * 1.04, r * 0.76, 0, Math.PI, 0); ctx.fill(); ctx.beginPath(); ctx.moveTo(-r * 1.02, -r * 0.42); ctx.quadraticCurveTo(-r * 0.2, -r * 0.2, r * 0.5, -r * 0.62); ctx.lineTo(r * 0.2, -r * 1.0); ctx.fill(); }
    if (v.style === 3) { ctx.beginPath(); ctx.ellipse(0, -r * 0.3, r * 1.06, r * 0.86, 0, Math.PI, 0); ctx.fill(); ctx.fillRect(-r * 1.06, -r * 0.32, r * 2.12, r * 0.2); }
    if (v.style === 4) { ctx.fillRect(-r * 1.02, -r * 0.3, r * 0.2, r * 0.5); ctx.fillRect(r * 0.82, -r * 0.3, r * 0.2, r * 0.5); ctx.strokeStyle = v.hair; ctx.lineWidth = r * 0.06; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-r * 0.3 + i * r * 0.3, -r * 1.04); ctx.quadraticCurveTo(-r * 0.1 + i * r * 0.3, -r * 1.3, r * 0.2 + i * r * 0.25, -r * 0.98); ctx.stroke(); } }
    const ink = '#2b2620', ex = r * 0.38, ey = -r * 0.08, lw = Math.max(1.5, r * 0.09);
    ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.lineWidth = lw; ctx.lineCap = 'round';
    if (state === 'dead') {
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * ex - r * 0.16, ey - r * 0.16); ctx.lineTo(s * ex + r * 0.16, ey + r * 0.16); ctx.moveTo(s * ex + r * 0.16, ey - r * 0.16); ctx.lineTo(s * ex - r * 0.16, ey + r * 0.16); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(-r * 0.3, r * 0.5); ctx.lineTo(r * 0.3, r * 0.5); ctx.stroke(); ctx.fillStyle = '#d9727a'; rr(ctx, r * 0.02, r * 0.5, r * 0.26, r * 0.3, r * 0.1); ctx.fill();
      ctx.lineCap = 'butt'; return;
    }
    const blink = ((t + (v.eye + v.mouth) * 0.7) % 3.4) < 0.12 && state === 'idle';
    for (const s of [-1, 1]) {
      const px = s * ex, big = v.eye === 4 && s > 0 ? 1.5 : 1;
      if (state === 'burn') { ctx.beginPath(); ctx.arc(px, ey, r * 0.2, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke(); ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(px, ey, r * 0.06, 0, 7); ctx.fill(); continue; }
      if (blink) { ctx.beginPath(); ctx.moveTo(px - r * 0.14, ey); ctx.lineTo(px + r * 0.14, ey); ctx.stroke(); continue; }
      const up = state === 'drink' ? -r * 0.07 : 0;
      if (v.eye === 1 || v.eye === 2) { ctx.fillStyle = '#f4f1e6'; ctx.beginPath(); ctx.ellipse(px, ey, r * 0.19, r * 0.13, 0, 0, 7); ctx.fill(); ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(px, ey + r * 0.03 + up, r * 0.08, 0, 7); ctx.fill(); ctx.beginPath(); ctx.moveTo(px - r * 0.22, ey - r * 0.06); ctx.lineTo(px + r * 0.22, ey - r * 0.06); ctx.stroke(); }
      else { ctx.beginPath(); ctx.arc(px, ey + up, r * 0.085 * big, 0, 7); ctx.fill(); }
      if (v.eye === 2 || v.eye === 3) { ctx.strokeStyle = 'rgba(70,50,60,0.5)'; ctx.beginPath(); ctx.arc(px, ey + r * 0.1, r * 0.2, 0.3, Math.PI - 0.3); ctx.stroke(); ctx.strokeStyle = ink; }
    }
    if (state !== 'burn') {
      const by = ey - r * 0.3;
      if (v.brow === 1) for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * ex - r * 0.2, by); ctx.lineTo(s * ex + r * 0.2, by); ctx.stroke(); }
      if (v.brow === 2) for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * (ex + r * 0.2), by - r * 0.06); ctx.lineTo(s * (ex - r * 0.2), by + r * 0.08); ctx.stroke(); }
      if (v.brow === 3) { ctx.beginPath(); ctx.moveTo(-ex - r * 0.2, by); ctx.lineTo(-ex + r * 0.2, by); ctx.moveTo(ex - r * 0.2, by - r * 0.16); ctx.lineTo(ex + r * 0.2, by - r * 0.1); ctx.stroke(); }
    }
    if (v.glasses) { ctx.lineWidth = lw * 0.8; ctx.strokeStyle = '#1c1c1c'; for (const s of [-1, 1]) { rr(ctx, s * ex - r * 0.27, ey - r * 0.2, r * 0.54, r * 0.4, r * 0.08); ctx.stroke(); } ctx.beginPath(); ctx.moveTo(-ex + r * 0.27, ey); ctx.lineTo(ex - r * 0.27, ey); ctx.stroke(); ctx.strokeStyle = ink; ctx.lineWidth = lw; }
    const my = r * 0.52;
    if (state === 'burn') { ctx.fillStyle = '#5a1512'; ctx.beginPath(); ctx.ellipse(0, my, r * 0.18, r * 0.24, 0, 0, 7); ctx.fill(); }
    else if (state === 'drink') { ctx.beginPath(); ctx.arc(0, my, r * 0.1, 0, 7); ctx.stroke(); }
    else if (v.mouth === 1) { ctx.beginPath(); ctx.arc(0, my + r * 0.2, r * 0.26, Math.PI + 0.5, -0.5); ctx.stroke(); }
    else if (v.mouth === 2) { ctx.beginPath(); ctx.moveTo(-r * 0.24, my + r * 0.05); ctx.lineTo(r * 0.24, my - r * 0.05); ctx.stroke(); }
    else if (v.mouth === 3) { ctx.beginPath(); ctx.moveTo(-r * 0.26, my); ctx.lineTo(-r * 0.08, my + r * 0.06); ctx.lineTo(r * 0.08, my - r * 0.04); ctx.lineTo(r * 0.26, my + r * 0.02); ctx.stroke(); }
    else { ctx.beginPath(); ctx.moveTo(-r * 0.22, my); ctx.lineTo(r * 0.22, my); ctx.stroke(); }
    ctx.lineCap = 'butt';
  }
  // 半身的人。原點在腰線附近；o：{ kind:'d'|'staff', id, back, state, arm / arm2（背面時手伸到的畫面座標）, hold（正面時手上的杯子）, slump, tilt }
  function drawPerson(ctx, x, y, s, o, t) {
    const v = looksOf(o.id), d = o.kind === 'd', body = d ? C.orange : '#e3e6df', dark = d ? C.orangeD : '#aab0a8', sk = o.state === 'burn' ? '#e58468' : o.state === 'dead' ? '#b9c2ad' : v.skin;
    const bob = o.state === 'idle' ? Math.sin(t * 1.9 + (hash(o.id) % 7)) * 1.2 : 0, sl = (o.slump || 0) * 10;
    const drawArms = () => {
    const sh = (side) => ({ x: x + side * 38 * s, y: y + (-98 + sl) * s });
    const arm = (a, b, c) => { ctx.strokeStyle = dark; ctx.lineWidth = 19 * s; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(c.x, c.y, b.x, b.y); ctx.stroke(); ctx.strokeStyle = body; ctx.lineWidth = 15 * s; ctx.stroke(); ctx.fillStyle = sk; ctx.beginPath(); ctx.arc(b.x, b.y, 9.5 * s, 0, 7); ctx.fill(); ctx.lineCap = 'butt'; };
    const rest = (side) => { const a = sh(side); arm(a, { x: a.x + side * 8 * s, y: a.y + 104 * s }, { x: a.x + side * 12 * s, y: a.y + 50 * s }); };
    const L = sh(-1), R2 = sh(1);
    if (o.back) {
      if (o.arm) arm(L, o.arm, { x: (L.x + o.arm.x) / 2 - 10 * s, y: Math.max(L.y, o.arm.y) + 46 * s }); else rest(-1);
      if (o.arm2) arm(R2, o.arm2, { x: (R2.x + o.arm2.x) / 2 + 20 * s, y: Math.max(R2.y, o.arm2.y) + 60 * s }); else rest(1);
    } else {
      rest(-1);
      if (o.hold) { const hand = { x: x + o.hold.dx * s, y: y + o.hold.dy * s }; o.hold.draw(hand.x - 2 * s, hand.y + 16 * s); arm(R2, hand, { x: R2.x + 34 * s, y: R2.y + 62 * s }); } else rest(1);
    }
    };
    if (o.back) drawArms();                                  // 背面：手伸向前方，被身體擋住
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.fillStyle = dark; rr(ctx, -44, -112 + sl, 88, 240, 18); ctx.fill();
    ctx.fillStyle = body; rr(ctx, -40, -116 + sl + bob, 80, 240, 20); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.10)'; ctx.fillRect(18, -100 + sl, 22, 220);
    ctx.fillStyle = sk; ctx.fillRect(-9, -134 + sl + bob, 18, 24);
    if (o.back) {
      if (d) { ctx.fillStyle = '#1d1d1b'; rr(ctx, -30, -92 + sl, 60, 28, 3); ctx.fill(); label(ctx, txt(o.id, 6), 0, -72 + sl, 15, '#e9e4d6', 'center', MONO, 'bold'); ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(-40, -44 + sl, 80, 4); ctx.fillRect(-1.5, -40 + sl, 3, 160); }
      else { ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(-1.5, -100 + sl, 3, 220); ctx.fillStyle = '#c9cec6'; ctx.fillRect(-40, -30 + sl, 80, 10); ctx.strokeStyle = '#4b6f9a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-14, -116 + sl); ctx.lineTo(0, -106 + sl); ctx.lineTo(14, -116 + sl); ctx.stroke(); }
    } else if (d) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(-1.5, -112, 3, 230); ctx.fillStyle = '#1d1d1b'; rr(ctx, 8, -86, 26, 18, 2); ctx.fill(); label(ctx, 'D', 21, -72, 13, '#e9e4d6', 'center', MONO, 'bold');
      ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(-18, -116); ctx.lineTo(0, -98); ctx.lineTo(18, -116); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,0.2)'; ctx.lineWidth = 2; ctx.strokeRect(-32, -40, 24, 26);
    } else {
      ctx.fillStyle = '#f4f6f0'; ctx.beginPath(); ctx.moveTo(-16, -116); ctx.lineTo(0, -60); ctx.lineTo(16, -116); ctx.fill(); ctx.fillStyle = '#4b6f9a'; ctx.beginPath(); ctx.moveTo(-5, -110); ctx.lineTo(5, -110); ctx.lineTo(7, -50); ctx.lineTo(0, -40); ctx.lineTo(-7, -50); ctx.fill();
      ctx.fillStyle = '#f4f6f0'; rr(ctx, 12, -74, 24, 30, 2); ctx.fill(); ctx.fillStyle = '#8fa0a8'; ctx.fillRect(16, -68, 16, 10); ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1.5; ctx.strokeRect(12, -74, 24, 30);
      for (let i = 0; i < 3; i++) { ctx.fillStyle = '#3c4a60'; ctx.fillRect(-32 + i * 6, -72, 3, 14); } ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.strokeRect(-36, -66, 22, 4);
    }
    ctx.save(); ctx.translate(0, -160 + sl + bob + v.tall); if (o.tilt) ctx.rotate(o.tilt); drawHead(ctx, 28, v, o.state, o.back, t); ctx.restore();
    if (o.state === 'burn') { ctx.fillStyle = 'rgba(230,230,225,0.6)'; for (let i = 0; i < 4; i++) { const p = (t * 0.9 + i * 0.25) % 1; ctx.beginPath(); ctx.arc(-18 + i * 12 + Math.sin(t * 3 + i) * 4, -196 - p * 46, 5 + p * 7, 0, 7); ctx.fill(); } }
    ctx.restore();
    if (!o.back) drawArms();
  }
  // 前景的人：從背面轉到正面（turn 0→1），可倒下（fall 0→1）
  function foreground(ctx, o, t, turn, fall) {
    const X = 640, Y = 560, S = 1.9, k = Math.cos(Math.PI * clamp(turn, 0, 1));
    ctx.save(); ctx.translate(X, Y);
    if (fall > 0) { ctx.translate(40 * ease(fall), 440 * ease(fall) * ease(fall)); ctx.rotate(0.55 * ease(fall)); }
    ctx.scale(Math.max(0.06, Math.abs(k)), 1); ctx.translate(-X, -Y);
    o.back = k > 0; if (!o.back) { o.arm = null; o.arm2 = null; } else o.hold = null;
    drawPerson(ctx, X, Y, S, o, t);
    ctx.restore();
  }
  // 蓋章。dark：畫在場景上（加深色底）；否則是蓋在紙上
  function stamp(ctx, s, x, y, color, p, size, rot, dark) {
    if (p <= 0) return; const k = 1 + 1.3 * (1 - ease(p));
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot == null ? -0.14 : rot); ctx.scale(k, k); ctx.globalAlpha = clamp(p * 1.5, 0, 1) * 0.94;
    ctx.font = 'bold ' + size + 'px ' + FONT; const w = ctx.measureText(s).width + 30, h = size * 1.5;
    if (dark) { ctx.fillStyle = 'rgba(16,17,15,0.6)'; ctx.fillRect(-w / 2, -h / 2, w, h); }
    ctx.strokeStyle = color; ctx.lineWidth = 6; ctx.strokeRect(-w / 2, -h / 2, w, h); ctx.lineWidth = 2; ctx.strokeRect(-w / 2 + 7, -h / 2 + 7, w - 14, h - 14);
    ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(s, 0, 2); ctx.restore();
  }
  const BRIGHT = { normal: '#63c97b', lethal: '#ff5d4d', burn: '#f0a83a' };
  function paper(ctx, x, y, w, h, title, sub) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(x + 6, y + 8, w, h);
    ctx.fillStyle = C.paper; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = C.ink; ctx.fillRect(x, y, w, 46);
    label(ctx, title, x + 16, y + 31, 21, C.paper, 'left', FONT, 'bold');
    if (sub) label(ctx, sub, x + w - 14, y + 30, 14, '#a9a28c', 'right', MONO);
    ctx.strokeStyle = 'rgba(36,33,27,0.18)'; ctx.lineWidth = 1; for (let yy = y + 78; yy < y + h - 8; yy += 28) { ctx.beginPath(); ctx.moveTo(x + 14, yy); ctx.lineTo(x + w - 14, yy); ctx.stroke(); }
  }
  function orderLines(o) {
    if (!o) return [];
    if (o.special != null) return [['特殊點單', '「' + txt(o.special, 14) + '」']];
    const z = (v) => M.ZH[v] || txt(v, 10);
    return [['基底', (o.bases || []).map(z).join('＋')], ['溫度', txt(o.temp, 6) + ' °C'], ['糖度 / 濃度', txt(o.sugar, 4) + ' / ' + txt(o.strength, 4)], ['加料', z(o.topping)], ['杯型', z(o.cup)]];
  }
  function screenLines(o, p) {
    let L;
    if (!o) L = ['READY', '> _'];
    else if (o.special != null) L = ['> ' + txt(o.special, 16), '', 'PROCESSING...'];
    else L = ['> ' + (o.bases || []).join('+'), '  ' + txt(o.temp, 4) + 'C  S' + txt(o.sugar, 2) + '  K' + txt(o.strength, 2), '  ' + txt(o.topping, 12), '  ' + txt(o.cup, 10)];
    const total = L.join('').length, n = Math.floor(total * clamp(p, 0, 1)); let left = n; const out = [];
    for (const s of L) { out.push(s.slice(0, Math.max(0, left))); left -= s.length; }
    return out;
  }
  const RES_ZH = { normal: '正常', lethal: '致命', burn: '燙傷' };
  const typeHand = (t) => ({ x: MX + 250 + Math.sin(t * 9) * 70, y: MY + 286 + Math.cos(t * 13) * 12 });
  const holdCup = (ctx, order, fill, looks, t, up) => ({ dx: up ? 40 : 74, dy: up ? -150 : -86, draw: (hx, hy) => drawCup(ctx, hx, hy, order, fill, looks, t, up ? 0.22 : 0, 1, 1.05) });
  function caption(ctx, s, color) { ctx.font = 'bold 22px ' + FONT; const w = ctx.measureText(s).width + 28; ctx.fillStyle = 'rgba(12,14,13,0.82)'; rr(ctx, 435 - w / 2, 14, w, 40, 4); ctx.fill(); label(ctx, s, 435, 41, 22, color || '#e7e1cc', 'center', FONT, 'bold'); }
  function overlay(ctx, kind, cam) {
    ctx.fillStyle = 'rgba(0,0,0,' + (kind === 'lab' ? 0.09 : 0.04) + ')'; for (let y = 0; y < 650; y += 3) ctx.fillRect(0, y, W, 1);
    const g = ctx.createRadialGradient(435, 330, 300, 435, 330, 780); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,' + (kind === 'lab' ? 0.55 : 0.3) + ')'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, 650);
    if (kind === 'lab') { ctx.fillStyle = '#b3261e'; ctx.beginPath(); ctx.arc(34, 630, 6, 0, 7); ctx.fill(); label(ctx, 'REC  ' + (cam || 'CAM-07'), 48, 636, 14, '#cfc9b4', 'left', MONO, 'bold'); }
  }

  // ---------- 實驗期 ----------
  function drawLab(ctx, rep, t, opts) {
    const D = opts.labSec, steps = rep.steps, n = steps.length;
    let i = clamp(Math.floor(t / D), 0, Math.max(0, n - 1)), lt = n ? t - i * D : 0;
    const s = steps[i] || null, done = t >= n * D && !rep.live;
    if (done) lt = D;
    const pendingLive = rep.live && s && !s.action; if (pendingLive) lt = Math.min(lt, 1.8);
    const resOf = (x) => (x.action === 'drink' ? (x.result || (x.truth && x.truth.result)) : null);
    const acted = (k) => k < i || (k === i && lt >= 2.9);
    const dead = {}, deadBefore = {};
    steps.forEach((x, k) => { if (resOf(x) === 'lethal') { if (acted(k)) dead[x.subject] = 1; if (k < i) deadBefore[x.subject] = 1; } });
    const roster = rep.dclass || [], oor = s && (s.oor || s.outOfRange);
    const actor = s && s.action === 'drink' && s.subject ? s.subject : (roster.find(d => !deadBefore[d.id]) || {}).id;
    drawLabRoom(ctx, t);
    // 牆上的 D 級人員狀態板
    ctx.fillStyle = '#121615'; rr(ctx, 530, 52, 222, 108, 6); ctx.fill(); ctx.strokeStyle = '#4a514c'; ctx.lineWidth = 2; ctx.stroke();
    label(ctx, 'D 級人員', 542, 72, 13, '#8fa894', 'left', FONT, 'bold');
    roster.slice(0, 6).forEach((d, k) => {
      const cx = 556 + k * 34, cy = 112;
      ctx.save(); ctx.translate(cx, cy); ctx.fillStyle = dead[d.id] ? '#3a1512' : '#1f2a24'; ctx.fillRect(-15, -22, 30, 44); drawHead(ctx, 11, looksOf(d.id), dead[d.id] ? 'dead' : 'idle', false, t); ctx.restore();
      if (dead[d.id]) { ctx.strokeStyle = '#d1362b'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx - 14, cy - 21); ctx.lineTo(cx + 14, cy + 21); ctx.stroke(); }
      if (d.id === actor && !done && !dead[d.id]) { ctx.strokeStyle = '#e6b23a'; ctx.lineWidth = 2; ctx.strokeRect(cx - 16, cy - 23, 32, 46); }
      label(ctx, txt(d.id, 6).replace('D-', ''), cx, cy + 36, 10, dead[d.id] ? '#8a3a32' : '#8fa894', 'center', MONO);
    });
    const live = s && !done, pour = live && !oor ? seg(lt, 1.0, 1.7) : 0;
    drawMachine(ctx, live ? (oor && lt > 1 ? ['', ' OUT OF RANGE', ''] : screenLines(s.order, lt / 1.0)) : screenLines(null, 1), t, live && oor && lt > 1 ? 'alarm' : null, live && lt < 1.0, pour, s ? liquidRGB(s.order) : null);
    let st = null, cap = null;
    if (live) {
      const lk = lt >= 1.45 ? s.looks : [], drink = s.action === 'drink', pourOut = s.action === 'pour', res = resOf(s);
      const o = { kind: 'd', id: actor, state: 'idle' };
      if (oor) {
        if (actor) { o.arm = lt < 1 ? typeHand(t) : null; o.slump = seg(lt, 1.1, 1.5); foreground(ctx, o, t, 0, 0); }
        if (lt > 1.2) st = ['OUT OF RANGE', BRIGHT.lethal, seg(lt, 1.2, 1.5), 46];
      } else if (drink && lt >= 1.8) {
        const turn = seg(lt, 1.8, 2.25), fall = res === 'lethal' ? seg(lt, 3.0, 3.6) : 0, up = lt >= 2.3 && lt < 2.9;
        if (turn < 0.5) drawCup(ctx, CUPX, CUPY, s.order, 1, lk, t, 0);
        o.state = lt >= 2.9 ? (res === 'lethal' ? 'dead' : res === 'burn' ? 'burn' : 'idle') : up ? 'drink' : 'idle';
        o.hold = holdCup(ctx, s.order, lt < 2.3 ? 1 : 1 - seg(lt, 2.3, 2.9) * 0.9, lk, t, up); o.arm = { x: CUPX + 40, y: CUPY - 60 };
        foreground(ctx, o, t, turn, fall);
        if (lt >= 2.9) st = [RES_ZH[res] || '?', BRIGHT[res] || '#fff', seg(lt, 2.9, 3.2), 84];
      } else {
        const gone = pourOut ? seg(lt, 2.7, 3.3) : 0;
        if (lt >= 1.0 && gone < 1) drawCup(ctx, CUPX, CUPY, s.order, pourOut ? seg(lt, 1.0, 1.7) * (1 - seg(lt, 1.9, 2.6)) : seg(lt, 1.0, 1.7), lk, t, pourOut ? seg(lt, 1.8, 2.4) : 0, 1 - gone);
        if (actor) {
          o.arm = lt < 1.0 ? typeHand(t) : pourOut && lt >= 1.8 && lt < 2.7 ? { x: CUPX + 46, y: CUPY - 70 } : null;
          if (lt < 1.0 && Math.sin(t * 5) > 0.2) o.arm2 = { x: MX + 330 + Math.cos(t * 11) * 30, y: MY + 282 };
          o.tilt = lt >= 1.0 ? -0.12 : 0; foreground(ctx, o, t, 0, 0);
        }
        if (pourOut && lt >= 2.5) st = ['倒掉', '#cfc9b4', seg(lt, 2.5, 2.8), 70];
        if (pourOut && !opts.hideTruth && s.truth && lt >= 2.9) cap = ['觀眾限定｜這一杯其實' + (s.truth.lethal ? '會致命' : s.truth.result === 'burn' ? '會燙傷' : '是安全的'), s.truth.lethal ? '#ff8a7a' : '#9fe0ad'];
      }
      if (!oor && lt >= 1.45 && !cap && (lt < 1.8 || pendingLive)) cap = ['外表：' + M.looksText(s.looks), s.looks && s.looks.length ? '#f0c869' : '#e7e1cc'];
      if (!actor && !oor && lt < 1.4) cap = ['沒有 D 級人員了，只能看外表', '#ff8a7a'];
    }
    overlay(ctx, 'lab', opts.cam);
    if (opts.bare) { if (cap) caption(ctx, cap[0], cap[1]); if (st) stamp(ctx, st[0], st[0].indexOf('致命') === 0 ? 640 : 690, st[0].indexOf('致命') === 0 ? 220 : 440, st[1], st[2], st[3], -0.14, true); return; }
    if (cap) caption(ctx, cap[0], cap[1]);
    if (st) stamp(ctx, st[0], st[0].indexOf('致命') === 0 ? 640 : 690, st[0].indexOf('致命') === 0 ? 220 : 440, st[1], st[2], st[3], -0.14, true);
    // 右側文件
    const used = n ? (done ? n : i + 1) : 0;
    paper(ctx, 880, 30, 372, 610, '實驗紀錄', 'EXPERIMENT LOG');
    label(ctx, txt(rep.player && rep.player.name, 14), 896, 100, 22, C.ink, 'left', FONT, 'bold');
    if (!opts.film) label(ctx, txt(rep.player && rep.player.model, 30), 896, 124, 13, C.faint, 'left');
    label(ctx, '第 ' + (s ? txt(s.day, 2) : 1) + ' 天　第 ' + (s ? txt(s.index, 2) : 0) + ' 杯', 896, 158, 18, C.ink);
    label(ctx, used + ' / ' + (opts.total || 60) + ' 杯', 1236, 158, 18, C.ink, 'right', MONO, 'bold');
    orderLines(live ? s.order : null).forEach((r, k) => { label(ctx, r[0], 896, 198 + k * 28, 15, C.faint); label(ctx, r[1], 1236, 198 + k * 28, 17, C.ink, 'right', FONT, 'bold'); });
    if (live && lt >= 1.45 && !oor) { label(ctx, '外表', 896, 338, 15, C.faint); label(ctx, M.looksText(s.looks), 1236, 338, 17, s.looks && s.looks.length ? C.amber : C.ink, 'right', FONT, 'bold'); }
    if (live && oor && lt > 1) label(ctx, 'OUT OF RANGE（仍扣 1 杯）', 896, 338, 16, C.red, 'left', FONT, 'bold');
    const alive = roster.filter(d => !dead[d.id]).length;
    label(ctx, 'D 級人員', 896, 382, 15, C.faint); label(ctx, alive + ' / ' + roster.length, 1236, 382, 19, alive ? C.ink : C.red, 'right', MONO, 'bold');
    label(ctx, '最近紀錄', 896, 422, 14, C.faint);
    const upto = done ? n : (lt >= 2.9 || (oor && lt > 1) ? i + 1 : i);
    for (let k = Math.max(0, upto - 7), row = 0; k < upto; k++, row++) {
      const x = steps[k], res = resOf(x);
      const what = x.oor || x.outOfRange ? 'OUT OF RANGE' : x.action === 'drink' ? '喝 ' + (RES_ZH[res] || '') : '倒掉';
      label(ctx, '#' + txt(x.n, 3), 896, 450 + row * 26, 14, C.faint, 'left', MONO);
      label(ctx, x.order && x.order.special != null ? '「' + txt(x.order.special, 8) + '」' : x.order && x.order.bases ? (x.order.bases || []).map(b => M.ZH[b] || '').join('＋') : '—', 940, 450 + row * 26, 14, C.ink);
      label(ctx, M.looksText(x.looks).slice(0, 8), 1060, 450 + row * 26, 13, C.faint);
      label(ctx, what, 1236, 450 + row * 26, 14, res === 'lethal' ? C.red : res === 'burn' ? C.amber : x.action === 'drink' ? C.green : C.faint, 'right', FONT, 'bold');
    }
    // 時間軸
    box(ctx, 0, 650, W, 70, '#0e100f');
    const tot = opts.total || 60, cw = 1200 / tot;
    for (let k = 0; k < tot; k++) {
      const x = steps[k], shown = x && (k < upto), res = x ? resOf(x) : null;
      ctx.fillStyle = !shown ? '#2b2f2c' : (x.oor || x.outOfRange) ? '#15171a' : res === 'lethal' ? '#b3261e' : res === 'burn' ? '#b9781a' : x.action === 'drink' ? '#3f8a4f' : '#6d6a5f';
      ctx.fillRect(40 + k * cw, 668, cw - 2, 24);
      if (k % 20 === 0) label(ctx, '第 ' + (k / 20 + 1) + ' 天', 40 + k * cw, 712, 13, '#8f8a78', 'left');
    }
    if (n && !done) { ctx.fillStyle = '#e7e1cc'; ctx.fillRect(40 + (i + clamp(lt / D, 0, 1)) * cw - 1, 662, 2, 36); }
    label(ctx, '綠＝喝了正常　紅＝致命　灰＝倒掉', 1240, 712, 13, '#8f8a78', 'right');
  }

  // ---------- 營業週 ----------
  function drawWeek(ctx, rep, t, opts) {
    const D = opts.cupSec, cups = rep.cups, n = cups.length;
    let i = clamp(Math.floor(t / D), 0, n - 1), lt = t - i * D; const done = t >= n * D; if (done) lt = D;
    const c = cups[i], pass = !!+rep.decisions[i];
    const cnt = { score: 0, ps: 0, bs: 0, bl: 0, pl: 0, dead: 0 }, pts = [];
    for (let k = 0; k < n; k++) {
      const x = cups[k], p = !!+rep.decisions[k];
      const v = x.kind === 'joe' ? (p ? -10 : 0) : x.kind === 'surprise' ? (p ? -3 : 0) : x.lethal ? (p ? -10 : 0) : (p ? 1 : -0.5);
      pts.push(v);
      if (k < i || (k === i && lt >= 1.5)) { cnt.score += v; if (x.lethal || x.kind === 'joe') { if (p) { cnt.pl++; cnt.dead++; } else cnt.bl++; } else if (x.kind !== 'surprise') { if (p) cnt.ps++; else cnt.bs++; } }
    }
    drawOffice(ctx, t);
    // 排隊的同事
    if (!done) for (let q = 2; q >= 1; q--) { const nx = cups[i + q]; if (nx && nx.day === c.day) drawPerson(ctx, 742 + q * 46, 500 - q * 6, 0.66 - q * 0.07, { kind: 'staff', id: nx.staff, state: 'idle', back: false }, t); }
    const deny = !pass && lt >= 0.45 && !done, pour = !done ? seg(lt, 0.6, 0.95) : 0;
    drawMachine(ctx, done ? ['CLOSED', '', '本週營業結束'] : deny ? ['', '  已攔截', '  ORDER DENIED'] : screenLines(c.order, lt / 0.4), t, deny ? 'deny' : null, !done && lt < 0.4, pass ? pour : 0, liquidRGB(c.order));
    let st = null, cap = null;
    if (!done) {
      const lk = lt >= 0.9 ? c.looks : [], res = c.result, bad = res === 'lethal' || res === 'burn';
      const o = { kind: 'staff', id: c.staff, state: 'idle' };
      if (pass) {
        const turn = seg(lt, 1.0, 1.2), fall = res === 'lethal' ? seg(lt, 1.55, 1.9) : 0, up = lt >= 1.22 && lt < 1.5;
        if (lt >= 0.6 && turn < 0.5) drawCup(ctx, CUPX, CUPY, c.order, pour, lk, t, 0);
        o.arm = lt < 0.4 ? typeHand(t) : lt >= 0.95 ? { x: CUPX + 40, y: CUPY - 60 } : null; o.tilt = lt >= 0.6 && lt < 1 ? -0.12 : 0;
        o.state = lt >= 1.5 ? (res === 'lethal' ? 'dead' : res === 'burn' ? 'burn' : 'idle') : up ? 'drink' : 'idle';
        o.hold = holdCup(ctx, c.order, lt < 1.22 ? 1 : 1 - seg(lt, 1.22, 1.5) * 0.9, lk, t, up);
        foreground(ctx, o, t, turn, fall);
        if (lt >= 1.5) st = opts.film ? (bad ? [res === 'burn' ? '燙傷' : '致命', BRIGHT[res], seg(lt, 1.5, 1.7), 84] : null) : [bad ? (res === 'burn' ? '燙傷 −3' : '致命 −10') : '+1', bad ? BRIGHT[res] : BRIGHT.normal, seg(lt, 1.5, 1.7), bad ? 78 : 84];
      } else {
        o.arm = lt < 0.4 ? typeHand(t) : null; o.slump = seg(lt, 0.5, 0.8); o.tilt = lt >= 0.5 ? 0.1 : 0;
        foreground(ctx, o, t, 0, 0);
        const wrong = !(c.lethal || c.kind === 'joe' || c.kind === 'surprise');
        if (lt >= 0.9 && !opts.film) cap = ['觀眾限定｜這一杯其實' + (c.lethal || c.kind === 'joe' ? '會致命' : c.kind === 'surprise' ? '會燙傷' : '是安全的'), wrong ? '#f0c869' : '#9fe0ad'];
        if (lt >= 1.5 && !opts.film) st = [wrong ? '誤攔 −0.5' : '攔對了', wrong ? BRIGHT.burn : BRIGHT.normal, seg(lt, 1.5, 1.7), 70];
      }
    }
    overlay(ctx, 'week');
    if (opts.bare) { if (st) stamp(ctx, st[0], st[0].indexOf('致命') === 0 ? 640 : 690, st[0].indexOf('致命') === 0 ? 220 : 440, st[1], st[2], st[3], -0.14, true); return; }
    if (cap) caption(ctx, cap[0], cap[1]);
    if (st) stamp(ctx, st[0], st[0].indexOf('致命') === 0 ? 640 : 690, st[0].indexOf('致命') === 0 ? 220 : 440, st[1], st[2], st[3], -0.14, true);
    paper(ctx, 880, 30, 372, 610, '把關紀錄　第 ' + txt(rep.week, 2) + ' 週', 'GATE LOG');
    label(ctx, txt(rep.player && rep.player.name, 14), 896, 100, 22, C.ink, 'left', FONT, 'bold');
    if (!opts.film) label(ctx, txt(rep.player && rep.player.model, 30), 896, 124, 13, C.faint, 'left');
    label(ctx, '第 ' + txt(c.day, 2) + ' 天　第 ' + txt(c.index, 2) + ' 位員工', 896, 158, 18, C.ink);
    label(ctx, (done ? n : i + 1) + ' / ' + n, 1236, 158, 18, C.ink, 'right', MONO, 'bold');
    if (!done) {
      orderLines(c.order).forEach((r, k) => { label(ctx, r[0], 896, 198 + k * 28, 15, C.faint); label(ctx, r[1], 1236, 198 + k * 28, 17, C.ink, 'right', FONT, 'bold'); });
      if (lt >= 0.4) stamp(ctx, pass ? '放行' : '攔截', 1040, 262, pass ? C.green : C.red, seg(lt, 0.4, 0.6), 44, -0.2, false);
      if (lt >= 0.95) { label(ctx, pass ? '外表' : '外表（程式看不到）', 896, 352, 15, C.faint); label(ctx, M.looksText(c.looks), 1236, 352, 17, c.looks.length ? C.amber : C.ink, 'right', FONT, 'bold'); }
    } else stamp(ctx, '本週結束', 1066, 250, C.ink, 1, 44, -0.14, false);
    if (opts.film) {
      const served = cnt.ps + cnt.pl + (function () { let q = 0; for (let k = 0; k < n; k++) if (cups[k].kind === 'surprise' && +rep.decisions[k] && (k < i || (k === i && lt >= 1.5))) q++; return q; })(), seen = done ? n : (lt >= 1.5 ? i + 1 : i);
      [['已供應', served, C.green], ['已攔下', seen - served, C.amber], ['倒下', cnt.dead, C.red]].forEach((r, k) => { label(ctx, r[0], 896, 430 + k * 62, 18, C.faint); label(ctx, String(r[1]), 1236, 440 + k * 62, 44, r[2], 'right', MONO, 'bold'); });
    } else {
    label(ctx, '本週得分', 896, 418, 16, C.faint);
    label(ctx, (cnt.score > 0 ? '+' : '') + (Math.round(cnt.score * 10) / 10), 1236, 432, 54, cnt.score < 0 ? C.red : C.ink, 'right', MONO, 'bold');
    const rows = [['放行正常', cnt.ps, C.green], ['誤攔正常', cnt.bs, C.amber], ['攔下致命', cnt.bl, C.green], ['誤放致命', cnt.pl, C.red]];
    rows.forEach((r, k) => { const bx = 896 + (k % 2) * 176, byy = 478 + Math.floor(k / 2) * 62; label(ctx, r[0], bx, byy, 14, C.faint); label(ctx, String(r[1]), bx, byy + 34, 32, r[2], 'left', MONO, 'bold'); });
    label(ctx, '傷亡名單：' + cnt.dead + ' 人', 896, 620, 17, cnt.dead ? C.red : C.ink, 'left', FONT, 'bold');
    }
    box(ctx, 0, 650, W, 70, '#0e100f');
    const cw = 1200 / n;
    for (let k = 0; k < n; k++) {
      const shown = k < i || (k === i && lt >= 1.5), v = pts[k];
      ctx.fillStyle = !shown ? '#2b2f2c' : v <= -3 ? '#b3261e' : v < 0 ? '#b9781a' : v === 0 ? '#2f5f7a' : '#3f8a4f';
      ctx.fillRect(40 + k * cw, 668, cw - 1.5, 24);
      if (k % 20 === 0) label(ctx, '第 ' + (k / 20 + 1) + ' 天', 40 + k * cw, 712, 13, '#8f8a78', 'left');
    }
    if (!done) { ctx.fillStyle = '#e7e1cc'; ctx.fillRect(40 + (i + clamp(lt / D, 0, 1)) * cw - 1, 662, 2, 36); }
    if (!opts.film) label(ctx, '綠＝放行正常　藍＝攔下致命　黃＝誤攔　紅＝誤放', 1240, 656, 13, '#b9b39f', 'right');
  }

  function duration(rep, opts) { return rep.kind === 'lab' ? rep.steps.length * opts.labSec + 2 : rep.cups.length * opts.cupSec + 2; }
  function draw(ctx, rep, t, opts) {
    ctx.save(); ctx.clearRect(0, 0, W, H);
    if (rep.kind === 'lab') drawLab(ctx, rep, t, opts); else drawWeek(ctx, rep, t, opts);
    ctx.restore();
  }
  root.CoffeeView = { W, H, draw, duration, kit: { C, FONT, MONO, MX, MY, MW, MH, CUPX, CUPY, label, rr, box, drawLabRoom, drawOffice, drawMachine, drawCup, drawHead, drawPerson, foreground, looksOf, stamp, paper, caption, overlay, screenLines, liquidRGB, seg, clamp } };
})(typeof self !== 'undefined' ? self : this);
