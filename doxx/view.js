// 肉搜大作戰 — 畫面繪製。畫面完全由「展開後的回放 X ＋ 時間 T（回合，可帶小數）＋ 顯示選項」決定，
// 不靠即時運算：同一組輸入永遠畫出同一張圖，重播與重錄會得到一樣的畫面。
// 版面 layout：live（現場滿版＋兩側浮動資訊）、clean（只有現場）、panel（左地圖右面板）。鏡頭 cam：-1 全景，0..5 跟著某位玩家放大。
// 沒有任何素材時用色塊、圓形、文字繪製；site/assets/ 有對應檔名的圖就自動換上。所有文字只經過 Canvas fillText。
(function (G) {
  'use strict';
  const W = 1920, HGT = 1080, CS = 62.5, MS = 1000;        // 場景以「一格 62.5、整張地圖 1000」為基準繪製，再整體縮放到鏡頭
  const LM_COLORS = ['#4f78b3', '#d2554d', '#2f9a63', '#e08a2e', '#4c9a52'];
  const LM_IMG = ['landmark-0-office', 'landmark-1-hospital', 'landmark-2-store', 'landmark-3-nightmarket', 'landmark-4-park'];
  const INK = '#2b2826', CARD = 'rgba(43,40,38,0.88)', CARD2 = 'rgba(66,61,57,0.92)', CREAM = '#f6efdc', DIM = '#c2b59c', GOLD = '#f2b632', CURB = '#b9a58c';
  const FONT = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",system-ui,sans-serif';
  const images = {};
  let bgCache = null, lastGeo = { ox: 50, oy: 40, u: 1 };
  function setAssets(list) {
    (list || []).forEach(name => {
      if (typeof name !== 'string' || !/^[a-z0-9-]+\.(svg|png|webp|jpg)$/.test(name)) return;
      const im = new Image(); im.onload = () => { images[name.replace(/\.\w+$/, '')] = im; bgCache = null; if (G.DOXX_VIEW.onAsset) G.DOXX_VIEW.onAsset(); }; im.src = 'assets/' + name;
    });
  }
  const img = (k) => images[k] || null;
  const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const ease = (t) => t * t * (3 - 2 * t);
  function mix(c1, c2, t) { const p = (c, i) => parseInt(c.substr(1 + i * 2, 2), 16); return 'rgb(' + [0, 1, 2].map(i => Math.round(lerp(p(c1, i), p(c2, i), t))).join(',') + ')'; }
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function text(c, s, x, y, size, color, align, weight) { c.font = (weight || 500) + ' ' + size + 'px ' + FONT; c.fillStyle = color; c.textAlign = align || 'left'; c.textBaseline = 'middle'; c.fillText(String(s), x, y); }
  function outText(c, s, x, y, size, fill, stroke, lw) { c.font = '900 ' + size + 'px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineWidth = lw || 7; c.strokeStyle = stroke || INK; c.strokeText(s, x, y); c.fillStyle = fill; c.fillText(s, x, y); }
  function fit(c, s, maxW, size, weight) { s = String(s); c.font = (weight || 500) + ' ' + size + 'px ' + FONT; if (c.measureText(s).width <= maxW) return s; while (s.length > 1 && c.measureText(s + '…').width > maxW) s = s.slice(0, -1); return s + '…'; }
  const rnd = (n) => { let t = (n + 0x6D2B79F5) | 0; t = Math.imul(t ^ (t >>> 15), 1 | t); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  function avatar(c, key, x, y, r, color, label) {
    c.beginPath(); c.arc(x, y, r + 3.5, 0, 7); c.fillStyle = color; c.fill();
    const av = img('avatar-' + key);
    if (av) { c.save(); c.beginPath(); c.arc(x, y, r, 0, 7); c.clip(); c.drawImage(av, x - r, y - r, r * 2, r * 2); c.restore(); }
    else { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = color; c.fill(); c.lineWidth = 2; c.strokeStyle = 'rgba(255,255,255,0.85)'; c.stroke(); text(c, label, x, y + 1, r * 0.85, '#fff', 'center', 800); }
  }

  // 同一格有多個實體時排成一圈
  function slots(list) {
    const by = {}, out = new Array(list.length);
    list.forEach((e, i) => { if (!e) return; const k = e.x + ',' + e.y; (by[k] = by[k] || []).push(i); });
    for (const k in by) { const a = by[k], n = a.length, r = n === 1 ? 0 : n <= 4 ? 0.2 : 0.28; a.forEach((i, j) => { const ang = (j / n) * Math.PI * 2 - Math.PI / 2; out[i] = [Math.cos(ang) * r, Math.sin(ang) * r]; }); }
    return out;
  }
  // 街道底圖：一格一個街區，預先拼成一大張（含地圖外圍的延伸街區）
  const PADC = 16;
  function background(N) {
    const tile = img('bg-tile'); if (!tile) return null;
    if (bgCache && bgCache.N === N) return bgCache.cv;
    const n = N + PADC * 2, px = 48, cv = document.createElement('canvas'); cv.width = cv.height = n * px;
    const g = cv.getContext('2d'); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) g.drawImage(tile, x * px, y * px, px, px);
    bgCache = { N: N, cv: cv }; return cv;
  }

  function render(c, X, T, o) {
    o = o || {};
    const N = X.config.MAP, nF = X.frames.length - 1;
    T = clamp(T, 0, nF);
    const k = Math.floor(T), k1 = Math.min(k + 1, nF), fr = k1 === k ? 0 : T - k, e = ease(fr);
    const A = X.frames[k], B = X.frames[k1], data = o.view === 'data', hs = o.human >= 0 ? o.human : -1;
    const layout = o.layout === 'panel' || o.layout === 'clean' ? o.layout : 'live', TPD = X.config.TURNS_PER_DAY;
    const tidF = T % TPD, night = T >= nF && !o.live ? 0 : clamp(smooth(28.6, 30.2, tidF) - smooth(35.2, 36, tidF), 0, 1);
    const cx = (x) => (x + 0.5) * CS, cy = (y) => (y + 0.5) * CS;
    const colors = o.colors || [], names = X.seats.map(s => s.name), col = (i) => colors[i] || '#cccccc', akey = (i) => (o.avatars ? o.avatars[i] : '');
    const PA = A.players, PB = B.players, NA = A.npcs, NB = B.npcs, nP = PA.length, entA = PA.concat(NA), entB = PB.concat(NB);
    const sa = slots(entA.map(q => (data && !q.on ? null : q))), sb = slots(entB.map(q => (data && !q.on ? null : q)));
    function pos(i) {
      const a = entA[i], b = entB[i], oa = sa[i] || sb[i] || [0, 0], ob = sb[i] || sa[i] || [0, 0];
      if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 1) return fr < 0.5 ? { x: cx(a.x + oa[0]), y: cy(a.y + oa[1]), alpha: 1 - fr * 2 } : { x: cx(b.x + ob[0]), y: cy(b.y + ob[1]), alpha: fr * 2 - 1 };   // 搬家：不滑過去，直接換位置
      return { x: cx(lerp(a.x + oa[0], b.x + ob[0], e)), y: cy(lerp(a.y + oa[1], b.y + ob[1], e)), alpha: 1 };
    }

    // ---- 鏡頭 ----
    const vp = layout === 'panel' ? { x: 40, y: 40, w: 1000, h: 1000 } : { x: 0, y: 0, w: W, h: HGT };
    let u, ox, oy; const cam = o.cam >= 0 && o.cam < nP ? o.cam : -1;
    if (cam >= 0) { const a = PA[cam], b = PB[cam], jump = Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 1, fx = jump ? (fr < 0.5 ? cx(a.x) : cx(b.x)) : cx(lerp(a.x, b.x, e)), fy = jump ? (fr < 0.5 ? cy(a.y) : cy(b.y)) : cy(lerp(a.y, b.y, e)); u = layout === 'panel' ? 1.9 : 2.1; ox = vp.x + vp.w / 2 - fx * u; oy = vp.y + vp.h / 2 - fy * u; }
    else { u = Math.min(vp.w, vp.h) / MS; ox = vp.x + (vp.w - MS * u) / 2; oy = vp.y + (vp.h - MS * u) / 2; }
    lastGeo = { ox: ox, oy: oy, u: u };

    c.fillStyle = '#2b2826'; c.fillRect(0, 0, W, HGT);
    c.save();
    if (layout === 'panel') { rr(c, vp.x, vp.y, vp.w, vp.h, 20); c.clip(); } else { c.beginPath(); c.rect(0, 0, W, HGT); c.clip(); }
    c.translate(ox, oy); c.scale(u, u);

    // ---- 地面 ----
    const bg = img('bg-tile');
    if (bg) {                                                   // 只畫鏡頭看得到的街區，放大時也清楚
      const x0 = Math.max(-PADC, Math.floor((vp.x - ox) / u / CS)), x1 = Math.min(N + PADC, Math.ceil((vp.x + vp.w - ox) / u / CS)), y0 = Math.max(-PADC, Math.floor((vp.y - oy) / u / CS)), y1 = Math.min(N + PADC, Math.ceil((vp.y + vp.h - oy) / u / CS));
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) c.drawImage(bg, x * CS, y * CS, CS + 0.5, CS + 0.5);
    }
    else {
      c.fillStyle = '#57534f'; c.fillRect(-PADC * CS, -PADC * CS, (N + PADC * 2) * CS, (N + PADC * 2) * CS);
      for (let y = -PADC; y < N + PADC; y++) for (let x = -PADC; x < N + PADC; x++) { rr(c, x * CS + 5, y * CS + 5, CS - 10, CS - 10, 9); c.fillStyle = (x + y) % 2 ? '#b3a093' : '#ad998c'; c.fill(); }
    }
    // 場外壓暗，場內用路面黃線框起來
    c.fillStyle = 'rgba(24,20,18,0.55)';
    c.fillRect(-PADC * CS, -PADC * CS, (N + PADC * 2) * CS, PADC * CS); c.fillRect(-PADC * CS, MS, (N + PADC * 2) * CS, PADC * CS); c.fillRect(-PADC * CS, 0, PADC * CS, MS); c.fillRect(MS, 0, PADC * CS, MS);
    c.fillStyle = 'rgba(255,240,205,0.2)'; c.fillRect(0, 0, MS, MS);
    c.save(); c.lineWidth = 4; c.strokeStyle = GOLD; c.setLineDash([18, 12]); c.strokeRect(0, 0, MS, MS); c.restore();

    // ---- 地標 ----
    X.landmarks.forEach((l, i) => {
      const x = cx(l.x), y = cy(l.y), im = img(LM_IMG[i]);
      if (im) { const w = CS * 1.62, h = w * im.height / im.width; c.save(); c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = 14; c.shadowOffsetY = 5; c.drawImage(im, x - w / 2, y - h / 2 - 6, w, h); c.restore(); }
      else { const s = CS * 0.92; rr(c, x - s / 2, y - s / 2, s, s, 12); c.fillStyle = LM_COLORS[i]; c.fill(); c.lineWidth = 3; c.strokeStyle = 'rgba(255,255,255,0.8)'; c.stroke(); }
      c.font = '800 15px ' + FONT; const tw = c.measureText(l.name).width + 16, ty = im ? y + CS * 0.64 : y;
      rr(c, x - tw / 2, ty - 12, tw, 24, 7); c.fillStyle = LM_COLORS[i]; c.fill(); c.lineWidth = 2; c.strokeStyle = INK; c.stroke(); text(c, l.name, x, ty + 1, 15, '#fff', 'center', 800);
    });

    // ---- 住宅 ----
    const lit = {};
    if (!data) { PB.forEach(p => { if (p.x === X.houses[p.homeId].x && p.y === X.houses[p.homeId].y) lit[p.homeId] = 1; }); NB.forEach(n => { if (n.x === X.houses[n.homeId].x && n.y === X.houses[n.homeId].y) lit[n.homeId] = 1; }); }
    const hImg = img('house');
    X.houses.forEach(h => {
      const x = cx(h.x), y = cy(h.y), s = CS * 0.36;
      if (hImg) { const w = CS * 1.14, hh = w * hImg.height / hImg.width; c.save(); c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = 10; c.shadowOffsetY = 4; c.drawImage(hImg, x - w / 2, y - hh / 2 - 3, w, hh); c.restore(); if (night > 0.4 && lit[h.id]) { c.save(); c.globalAlpha = 0.55 * night; c.fillStyle = '#ffd76a'; c.beginPath(); c.arc(x, y + 4, CS * 0.2, 0, 7); c.fill(); c.restore(); } }
      else {
        c.fillStyle = mix('#b9a98c', '#4a5470', night); c.fillRect(x - s, y - s * 0.35, s * 2, s * 1.3);
        c.beginPath(); c.moveTo(x - s * 1.25, y - s * 0.3); c.lineTo(x, y - s * 1.25); c.lineTo(x + s * 1.25, y - s * 0.3); c.closePath(); c.fillStyle = mix('#9c5b46', '#39415c', night); c.fill();
        c.fillStyle = night > 0.4 && lit[h.id] ? '#ffd76a' : mix('#8d8068', '#2d3550', night); c.fillRect(x - s * 0.3, y + s * 0.1, s * 0.6, s * 0.55);
      }
      rr(c, x + CS * 0.2, y - CS * 0.48, 24, 16, 5); c.fillStyle = 'rgba(43,40,38,0.82)'; c.fill(); text(c, h.id, x + CS * 0.2 + 12, y - CS * 0.48 + 9, 11.5, CREAM, 'center', 700);
    });
    if (night > 0.02) { c.fillStyle = 'rgba(14,18,48,' + (0.5 * night) + ')'; c.fillRect(-PADC * CS, -PADC * CS, (N + PADC * 2) * CS, (N + PADC * 2) * CS); }

    // ---- 家的標記（上帝視角全部；真人模式只標自己）與任務標記 ----
    const homeIc = img('icon-home');
    PA.forEach((p, i) => {
      if (data && i !== hs) return;
      const ring = (hid, dash) => { const h = X.houses[hid]; c.save(); c.lineWidth = 5; c.strokeStyle = col(i); if (dash) c.setLineDash([8, 7]); rr(c, cx(h.x) - CS * 0.47, cy(h.y) - CS * 0.47, CS * 0.94, CS * 0.94, 12); c.stroke(); c.restore(); };
      ring(p.homeId, false); if (p.nextHomeId !== null) ring(p.nextHomeId, true);
      const h = X.houses[p.homeId], tx = cx(h.x) - CS * 0.5, ty = cy(h.y) + CS * 0.24;
      rr(c, tx, ty, homeIc ? 46 : 30, 20, 6); c.fillStyle = col(i); c.fill(); c.lineWidth = 1.5; c.strokeStyle = INK; c.stroke();
      if (homeIc) c.drawImage(homeIc, tx + 2, ty + 1, 18, 18);
      text(c, 'p' + i, tx + (homeIc ? 32 : 15), ty + 11, 13, '#fff', 'center', 800);
    });
    PA.forEach((p, i) => {
      if (data && i !== hs) return;
      p.tasks.forEach(tk => { const l = X.landmarks[tk.landmarkId], x = cx(l.x) - CS * 0.42 + i * 12, y = cy(l.y) - CS * 0.62; c.beginPath(); c.arc(x, y, 6, 0, 7); c.fillStyle = tk.done ? col(i) : 'rgba(43,40,38,0.75)'; c.fill(); c.lineWidth = 2.5; c.strokeStyle = col(i); c.stroke(); });
    });

    // ---- AI 大腦圖層 ----
    if (o.brain >= 0 && !data && A.debug && A.debug[o.brain]) {
      const sh = A.debug[o.brain].suspectedHomes || {};
      Object.keys(sh).forEach(pid => {
        const ti = +pid.slice(1), g = sh[pid], h = X.houses[g.houseId]; if (!h || !(ti >= 0 && ti < nP)) return;
        const right = PA[ti].homeId === g.houseId, x = cx(h.x), y = cy(h.y), s = CS * (0.62 + 0.25 * g.confidence);
        c.save(); c.globalAlpha = 0.2 + 0.5 * g.confidence; c.fillStyle = col(ti); rr(c, x - s, y - s, s * 2, s * 2, 14); c.fill();
        c.globalAlpha = 1; c.lineWidth = 3; c.strokeStyle = col(ti); if (!right) c.setLineDash([6, 6]); c.stroke(); c.restore();
        rr(c, x - 46, y - s - 27, 92, 25, 7); c.fillStyle = CARD; c.fill();
        text(c, 'p' + ti + ' ' + Math.round(g.confidence * 100) + '%' + (right ? ' ✓' : ''), x, y - s - 14, 15, CREAM, 'center', 700);
      });
    }

    // ---- 軌跡（上帝視角） ----
    if (!data) for (let i = 0; i < nP; i++) {
      c.save(); c.strokeStyle = col(i); c.lineWidth = 7; c.lineCap = 'round'; c.lineJoin = 'round';
      const pts = []; for (let j = Math.max(0, k - 5); j <= k; j++) pts.push(X.frames[j].players[i]);
      const cur = pos(i);
      for (let j = 0; j < pts.length; j++) {
        const a = pts[j], b = j + 1 < pts.length ? pts[j + 1] : null, bx = b ? cx(b.x) : cur.x, by = b ? cy(b.y) : cur.y;
        if (b && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 1) continue;
        c.globalAlpha = 0.12 + 0.4 * ((j + 1) / pts.length); c.beginPath(); c.moveTo(cx(a.x), cy(a.y)); c.lineTo(bx, by); c.stroke();
      }
      c.restore();
    }
    // ---- NPC ----
    const greyDot = (p) => { c.beginPath(); c.arc(p.x, p.y, 11, 0, 7); c.fillStyle = '#e9e4d8'; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke(); c.beginPath(); c.arc(p.x, p.y, 4, 0, 7); c.fillStyle = '#6f6a64'; c.fill(); };
    for (let i = 0; i < NA.length; i++) {
      const a = NA[i], b = NB[i], on = fr < 0.5 ? a.on : b.on; if (data && !on) continue;
      const p = pos(nP + i); c.save(); c.globalAlpha = p.alpha;
      if (data) greyDot(p);
      else if (on) { c.beginPath(); c.arc(p.x, p.y, 9, 0, 7); c.fillStyle = 'rgba(233,228,216,0.9)'; c.fill(); c.lineWidth = 2.5; c.strokeStyle = 'rgba(43,40,38,0.85)'; c.stroke(); }
      else { c.beginPath(); c.arc(p.x, p.y, 9, 0, 7); c.lineWidth = 2.5; c.setLineDash([3, 3]); c.strokeStyle = 'rgba(233,228,216,0.9)'; c.stroke(); const ic = img('icon-nosignal'); if (ic) c.drawImage(ic, p.x + 3, p.y - 22, 20, 20); }
      c.restore();
    }
    // ---- 玩家 ----
    for (let i = 0; i < nP; i++) {
      const a = PA[i], b = PB[i], on = fr < 0.5 ? a.on : b.on; if (data && !on && i !== hs) continue;
      const p = pos(i); c.save();
      if (data && i !== hs) { c.globalAlpha = p.alpha; greyDot(p); c.restore(); continue; }
      const R = cam >= 0 ? 24 : 29; c.globalAlpha = p.alpha * (on ? 1 : 0.5);
      c.beginPath(); c.arc(p.x, p.y, R + 6.5, 0, 7); c.fillStyle = INK; c.fill();
      avatar(c, akey(i), p.x, p.y, R, col(i), 'p' + i);
      rr(c, p.x - 15, p.y + R - 3, 30, 17, 6); c.fillStyle = col(i); c.fill(); c.lineWidth = 1.5; c.strokeStyle = INK; c.stroke(); text(c, 'p' + i, p.x, p.y + R + 6, 12.5, '#fff', 'center', 800);
      c.globalAlpha = p.alpha;
      if (!on) { const ic = img('icon-airplane'); if (ic) c.drawImage(ic, p.x + R - 10, p.y - R - 16, 28, 28); else { c.fillStyle = '#fff'; c.strokeStyle = INK; c.lineWidth = 2; c.beginPath(); c.moveTo(p.x + 12, p.y - 14); c.lineTo(p.x + 36, p.y - 26); c.lineTo(p.x + 26, p.y - 4); c.lineTo(p.x + 23, p.y - 13); c.closePath(); c.fill(); c.stroke(); } }
      if (fr < 0.5 ? a.immune : b.immune) { const ic = img('icon-shield'); if (ic) c.drawImage(ic, p.x - R - 16, p.y - R - 16, 28, 28); else { c.beginPath(); c.arc(p.x, p.y, R + 11, 0, 7); c.lineWidth = 3; c.setLineDash([5, 5]); c.strokeStyle = '#7fd3ff'; c.stroke(); } }
      if (i === hs) { c.beginPath(); c.arc(p.x, p.y, R + 12, 0, 7); c.lineWidth = 3.5; c.strokeStyle = '#fff'; c.setLineDash([]); c.stroke(); }
      c.restore();
    }
    // ---- 圖釘（真人模式） ----
    const pinIc = img('icon-checkin');
    (o.pins || []).forEach(pin => {
      c.save(); c.lineWidth = 4.5; c.strokeStyle = pin.color; if (pin.unsure) c.setLineDash([6, 5]);
      c.beginPath(); c.arc(cx(pin.x), cy(pin.y), 20, 0, 7); c.stroke(); c.restore();
      if (pinIc) c.drawImage(pinIc, cx(pin.x) + 8, cy(pin.y) - 40, 22, 22);
      outText(c, pin.label, cx(pin.x) - 14, cy(pin.y) - 26, 16, pin.color, INK, 4);
    });
    if (o.cursor) { c.save(); c.lineWidth = 3; c.strokeStyle = '#fff'; c.setLineDash([4, 4]); c.strokeRect(o.cursor.x * CS + 2, o.cursor.y * CS + 2, CS - 4, CS - 4); c.restore(); }

    // ---- 特效：打卡與肉搜（發生在 A→B 這一回合） ----
    if (k1 !== k) B.events.forEach((ev, n) => {
      if (ev.type === 'CHECKIN') {
        const l = X.landmarks[ev.landmarkId], i = +ev.playerId.slice(1), q = clamp((fr - 0.45) / 0.55, 0, 1); if (q <= 0) return;
        c.save(); c.globalAlpha = 1 - q; c.lineWidth = 7; c.strokeStyle = col(i); c.beginPath(); c.arc(cx(l.x), cy(l.y), CS * (0.4 + q * 0.9), 0, 7); c.stroke(); c.restore();
        c.save(); c.globalAlpha = 1 - q * q; const by = cy(l.y) - CS * 1.0 - q * 14; rr(c, cx(l.x) - 70, by, 140, 32, 9); c.fillStyle = col(i); c.fill(); c.lineWidth = 2.5; c.strokeStyle = INK; c.stroke();
        if (pinIc) c.drawImage(pinIc, cx(l.x) - 66, by + 4, 24, 24);
        text(c, fit(c, names[i], 66, 16, 800) + ' 打卡', cx(l.x) + (pinIc ? 12 : 0), by + 17, 16, '#fff', 'center', 800); c.restore();
      } else if (ev.type === 'DOX_SUCCESS' || ev.type === 'DOX_FAIL') {
        const ai = +ev.attackerId.slice(1), ti = +ev.targetId.slice(1), act = B.acts && B.acts[ai], hid = ev.houseId !== undefined ? ev.houseId : act && act.report ? act.report.houseId : null;
        if (hid === null || (data && ev.type === 'DOX_FAIL')) return;
        const h = X.houses[hid], from = pos(ai), okk = ev.type === 'DOX_SUCCESS', q = clamp((fr - 0.2) / 0.8, 0, 1); if (q <= 0) return;
        const tx = cx(h.x), ty = cy(h.y), beam = clamp(q / 0.3, 0, 1);
        if (!data) { c.save(); c.globalAlpha = (1 - q) * 0.9 + 0.1; c.lineWidth = 8 - 4 * q; c.strokeStyle = okk ? '#ffd24a' : '#ff5a5a'; c.shadowColor = c.strokeStyle; c.shadowBlur = 18; c.beginPath(); c.moveTo(from.x, from.y); c.lineTo(lerp(from.x, tx, beam), lerp(from.y, ty, beam)); c.stroke(); c.restore(); }
        if (q > 0.3) {
          const z = (q - 0.3) / 0.7;
          c.save(); c.globalAlpha = 1 - z * z * 0.8;
          if (okk) {
            for (let j = 0; j < 14; j++) { const ang = rnd(k * 97 + n * 13 + j) * 6.283, d = (30 + rnd(k * 31 + j) * 80) * z, px = tx + Math.cos(ang) * d, py = ty + Math.sin(ang) * d - 30 * Math.sin(z * 3.14); c.beginPath(); c.arc(px, py, 7.5, 0, 7); c.fillStyle = '#ffd24a'; c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#8a5a00'; c.stroke(); }
            outText(c, 'DOXXED!', tx, ty - CS * 0.95, 36 + 10 * Math.sin(z * 3.14), '#ffd24a', INK, 8);
            outText(c, fit(c, names[ti], 130, 19, 900) + '  −' + ev.amount, tx, ty - CS * 0.95 + 36, 19, '#fff', INK, 5);
          } else {
            c.lineWidth = 9; c.strokeStyle = '#ff5a5a'; c.lineCap = 'round'; const s = CS * 0.34; c.beginPath(); c.moveTo(tx - s, ty - s); c.lineTo(tx + s, ty + s); c.moveTo(tx + s, ty - s); c.lineTo(tx - s, ty + s); c.stroke();
            outText(c, '猜錯 −150', tx, ty - CS * 0.85, 30, '#ff8a80', INK, 7);
          }
          c.restore();
        }
      }
    });
    c.restore();
    if (layout === 'panel') { c.save(); rr(c, vp.x, vp.y, vp.w, vp.h, 20); c.lineWidth = 5; c.strokeStyle = CURB; c.stroke(); c.restore(); }

    // ============================ 資訊層 ============================
    const S = fr < 0.5 ? A : B, shownTurn = o.live ? Math.min(k, X.config.DAYS * TPD - 1) : Math.min(nF - 1, k), day = Math.min(X.config.DAYS, Math.floor(shownTurn / TPD) + 1), tid = shownTurn % TPD, done = T >= nF && !o.live, isN = tid >= X.config.DAY_TURNS;
    const rank = S.players.map((p) => 1 + S.players.filter(q => q.score > p.score).length);
    const card = (x, y, w, h, bar) => { rr(c, x, y, w, h, 14); c.fillStyle = CARD; c.fill(); c.lineWidth = 2.5; c.strokeStyle = CURB; c.stroke(); if (bar) { c.save(); rr(c, x, y, w, h, 14); c.clip(); c.fillStyle = bar; c.fillRect(x, y, 11, h); c.restore(); } };
    function header(x, y, w) {
      card(x, y, w, 124);
      text(c, fit(c, o.title || '肉搜大作戰', w - 150, 18, 700), x + 20, y + 24, 18, DIM, 'left', 700);
      for (let d = 0; d < X.config.DAYS; d++) { c.beginPath(); c.arc(x + w - 22 - (X.config.DAYS - 1 - d) * 22, y + 24, 7, 0, 7); c.fillStyle = d + 1 < day || done ? DIM : d + 1 === day ? GOLD : 'rgba(255,255,255,0.14)'; c.fill(); }
      text(c, done ? '比賽結束' : '第 ' + day + ' 天', x + 20, y + 68, 44, CREAM, 'left', 900);
      if (!done) { text(c, isN ? '夜晚' : '白天', x + w - 20, y + 58, 24, isN ? '#a9bcff' : GOLD, 'right', 800); text(c, String(tid).padStart(2, '0') + ' / ' + TPD, x + w - 20, y + 84, 17, DIM, 'right', 600); }
      const bx = x + 20, by = y + 102, bw = w - 40; rr(c, bx, by, bw, 10, 5); c.fillStyle = 'rgba(255,255,255,0.13)'; c.fill();
      c.save(); rr(c, bx, by, bw, 10, 5); c.clip(); c.fillStyle = 'rgba(120,140,220,0.45)'; c.fillRect(bx + bw * X.config.DAY_TURNS / TPD, by, bw, 10); c.fillStyle = isN ? '#a9bcff' : GOLD; c.fillRect(bx, by, bw * clamp(done ? 1 : tidF / TPD, 0, 1), 10); c.restore();
    }
    function pcard(x, y, w, h, i) {
      const p = S.players[i], big = h >= 100, R = big ? 32 : 26;
      card(x, y, w, h, col(i)); if (i === hs) { rr(c, x, y, w, h, 14); c.lineWidth = 3; c.strokeStyle = '#fff'; c.stroke(); }
      avatar(c, akey(i), x + 26 + R, y + h / 2, R, col(i), 'p' + i);
      const tx = x + 26 + R * 2 + 16, y1 = y + (big ? 32 : 25), y2 = y + h - (big ? 30 : 22);
      text(c, 'p' + i, tx, y1, 15, DIM, 'left', 700);
      text(c, fit(c, names[i], w - (tx - x) - 150, big ? 25 : 23, 800), tx + 28, y1, big ? 25 : 23, CREAM, 'left', 800);
      text(c, p.score, x + w - 18, y1 + 2, big ? 36 : 32, p.score < 0 ? '#ff8a80' : CREAM, 'right', 900);
      text(c, '#' + rank[i], x + w - 18, y2 + 1, 16, rank[i] === 1 ? GOLD : DIM, 'right', 800);
      let xx = tx; const maxX = x + w - 60;
      const chip = (s, bgc, fg) => { c.font = '700 14px ' + FONT; const cw = c.measureText(s).width + 14; if (xx + cw > maxX) return; rr(c, xx, y2 - 11, cw, 22, 6); c.fillStyle = bgc; c.fill(); text(c, s, xx + 7, y2 + 1, 14, fg || '#fff', 'left', 700); xx += cw + 6; };
      if (!data || i === hs) {
        for (let b = 0; b < X.config.BATTERY_MAX; b++) { rr(c, xx + b * 12, y2 - 9, 9, 18, 3); c.fillStyle = b < p.battery ? '#8fd16a' : 'rgba(255,255,255,0.16)'; c.fill(); } xx += X.config.BATTERY_MAX * 12 + 8;
        p.tasks.forEach(tk => chip(X.landmarks[tk.landmarkId].name + (tk.done ? ' ✓' : ''), tk.done ? LM_COLORS[tk.landmarkId] : 'rgba(255,255,255,0.14)', tk.done ? '#fff' : DIM));
        if (!p.on) chip('飛航', '#3f7fd0');
        if (isN && !done) chip('睡 ' + p.sleep + '/' + X.config.SLEEP_REQ, p.sleep >= X.config.SLEEP_REQ ? '#4c7a45' : '#8a6a2c');
        if (p.cooldown > 0) chip('冷卻 ' + p.cooldown, '#a0453c');
      }
      if (p.immune) chip('免疫', '#8a56b0');
      const flt = (S.faults || []).find(f => f.seat === i); if (flt && !data) chip(flt.type === 'timeout' ? '逾時' : '錯誤', '#c0392b');
    }
    function feed(x, y, w, lines) {
      const list = [];
      for (let j = Math.min(nF, fr >= 0.5 ? k1 : k); j >= 1 && list.length < lines; j--) { const evs = X.frames[j].events; for (let n = evs.length - 1; n >= 0 && list.length < lines; n--) list.push(evs[n]); }
      card(x, y, w, 50 + lines * 34); text(c, '公開動態', x + 20, y + 26, 18, DIM, 'left', 700);
      list.forEach((ev, r) => {
        const yy = y + 62 + r * 34; c.save(); c.globalAlpha = 1 - r * (0.7 / lines);
        const who = ev.playerId || ev.attackerId, i = +who.slice(1); c.beginPath(); c.arc(x + 28, yy, 8, 0, 7); c.fillStyle = col(i); c.fill(); c.lineWidth = 2; c.strokeStyle = CREAM; c.stroke();
        let s;
        if (ev.type === 'CHECKIN') s = names[i] + ' 在' + X.landmarks[ev.landmarkId].name + '打卡';
        else if (ev.type === 'DOX_SUCCESS') s = names[i] + ' 肉搜 ' + names[+ev.targetId.slice(1)] + ' +' + ev.amount;
        else if (ev.type === 'DOX_FAIL') s = names[i] + ' 猜錯 ' + names[+ev.targetId.slice(1)] + ' −150';
        else s = names[i] + ' 沒睡滿 −120';
        text(c, fit(c, s, w - 110, 18, 700), x + 46, yy + 1, 18, ev.type === 'DOX_SUCCESS' ? GOLD : ev.type === 'DOX_FAIL' ? '#ff8a80' : ev.type === 'NO_SLEEP' ? '#cdb4ff' : CREAM, 'left', 700);
        text(c, 't' + ev.turn, x + w - 16, yy + 1, 13, DIM, 'right', 600);
        c.restore();
      });
    }
    function note(x, y, w) {
      if (o.brain >= 0 && !data) { const d = A.debug && A.debug[o.brain]; card(x, y, w, 48, col(o.brain)); text(c, fit(c, 'AI 大腦｜' + names[o.brain] + '：' + (d && d.note ? d.note : '（沒有備註）'), w - 44, 17, 600), x + 24, y + 25, 17, CREAM, 'left', 600); }
      else if (data) { card(x, y, w, 48); text(c, fit(c, '大數據視角：所有人都是一樣的點', w - 40, 17, 600), x + 20, y + 25, 17, DIM, 'left', 600); }
    }
    if (layout === 'panel') {
      const PX = 1070, PW = 820; header(PX, 40, PW);
      for (let i = 0; i < nP; i++) pcard(PX, 176 + i * 88, PW, 80, i);
      feed(PX, 176 + nP * 88 + 4, PW, 6); note(PX, HGT - 76, PW);
    } else if (layout === 'live') {
      const LW = 384; header(18, 18, LW);
      for (let i = 0; i < nP; i++) pcard(18, 154 + i * 112, LW, 104, i);
      feed(W - LW - 18, 18, LW, 9); note(W - LW - 18, HGT - 66, LW); if (cam >= 0) { card(W - LW - 18, 390, LW, 48, col(cam)); text(c, fit(c, '鏡頭跟著 p' + cam + ' ' + names[cam], LW - 44, 17, 700), W - LW + 6, 415, 17, CREAM, 'left', 700); }
    } else {
      c.font = '900 26px ' + FONT; const s = done ? '比賽結束' : '第 ' + day + ' 天　' + (isN ? '夜晚' : '白天') + ' ' + String(tid).padStart(2, '0') + ' / ' + TPD, w = c.measureText(s).width + 44;
      card(W / 2 - w / 2, 16, w, 50); text(c, s, W / 2, 42, 26, isN && !done ? '#a9bcff' : CREAM, 'center', 900);
    }
  }
  // 畫面座標 → 格子（給真人模式點選用）；依最近一次繪製時的鏡頭換算
  function cellAt(px, py, N) { const x = Math.floor((px - lastGeo.ox) / lastGeo.u / CS), y = Math.floor((py - lastGeo.oy) / lastGeo.u / CS); return x >= 0 && y >= 0 && x < N && y < N ? { x: x, y: y } : null; }
  G.DOXX_VIEW = { W: W, H: HGT, render: render, setAssets: setAssets, cellAt: cellAt, LM_COLORS: LM_COLORS, onAsset: null };
})(typeof self !== 'undefined' ? self : this);
