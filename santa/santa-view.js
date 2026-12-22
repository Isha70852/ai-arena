// 聖誕送禮 — 重播繪圖器（viewer/index.html 與投稿頁 site/index.html 共用）
// 固定 1920×1080 畫布，可直接錄影。用法：
//   const view = SantaView.mount(canvas, { assets: 'assets/' });
//   view.load(replayJson);   view.toggle();   view.seek(120);   view.setSpeed(2);
// 手動模式（投稿頁的「自己玩」）用的是即時模式：
//   view.load(replaySoFar, { live: true, from: 上一步的時間 })  只播到目前為止，播完呼叫 opts.onIdle
//   view.setInteractive(true)  之後滑鼠移到房子／基地上會顯示 opts.describe(target) 的說明，點下去呼叫 opts.onPick(target, shiftKey)
(function (root) {
  'use strict';
  const W = 1920, H = 1080;
  const MAP = { x: 54, y: 54, size: 972 };
  const PANEL = { x: 1086, w: 780 };
  const COL = {
    night0: '#101D3C', night1: '#0A1228', panel: '#16264D', panelEdge: '#2B4078', track: '#22335F',
    text: '#FFF4DC', dim: '#A9B6D6', faint: '#5C6E9C',
    rich: '#F5C451', mid: '#A7D3F2', poor: '#E09A62', need: '#86E0A0',
    bad: '#F0564A', sleigh: '#E2584A', gold: '#F5C451', staminaLow: '#FF9F43', load: '#A7D3F2', carrot: '#FF9F43',
  };
  const ZONE_NAME = { rich: '豪宅區', mid: '中產區', poor: '偏遠區' };
  const FONT = '"Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
  const SPEEDS = [2, 4, 8, 16, 32];           // 遊戲分鐘／秒；預設 8 → 全場約 60 秒
  const SPRITE_W = { rich: 64, mid: 52, poor: 46 };
  const tri = (p) => { const m = ((p % 200) + 200) % 200; return m > 100 ? 200 - m : m; };
  const isNeed = (h) => h.behavior >= 3 && h.giftsFromParents <= 1;
  const isSpoiled = (h) => h.income >= 70 && h.behavior <= 0 && h.giftsFromParents >= 5;
  const clockText = (tt) => { const m = Math.floor(22 * 60 + tt) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };

  function mount(cv, opts = {}) {
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const base = opts.assets || 'assets/';
    const IMG = {}, GRAY = {};
    for (const n of ['sleigh', 'house_rich', 'house_mid', 'house_poor', 'depot', 'gift', 'blizzard']) {
      const img = new Image();
      img.onload = () => {
        IMG[n] = img;
        if (n.startsWith('house_')) {       // 預先做一張灰階版，給「錯過了」的房子用
          const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
          const x = c.getContext('2d'); x.filter = 'grayscale(1) brightness(0.7)'; x.drawImage(img, 0, 0); GRAY[n] = c;
        }
        staticLayer = null;
      };
      img.src = base + n + '.png';
    }

    let R = null, t = 0, playing = false, speedIdx = 2, showHelp = opts.help !== false, lastTs = 0, staticLayer = null;
    let live = false, interactive = false, hover = null, idleSent = true;
    const px = (u) => MAP.x + u / 100 * MAP.size, py = (u) => MAP.y + u / 100 * MAP.size;

    // ---------- 基本繪圖 ----------
    const rr = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
    function text(s, x, y, size, color, align = 'left', weight = 500) {
      g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillText(s, x, y);
    }
    function card(x, y, w, h) {
      rr(g, x, y, w, h, 20); g.fillStyle = COL.panel; g.fill(); g.lineWidth = 2; g.strokeStyle = COL.panelEdge; g.stroke();
    }
    function bar(x, y, w, h, v, color) {
      rr(g, x, y, w, h, h / 2); g.fillStyle = COL.track; g.fill();
      if (v > 0) { rr(g, x, y, Math.max(h, w * Math.min(1, v)), h, h / 2); g.fillStyle = color; g.fill(); }
    }
    function carrot(x, y, s) {
      g.save(); g.translate(x, y); g.rotate(0.6);
      g.fillStyle = '#5DBB63'; g.beginPath(); g.ellipse(0, -s * 0.9, s * 0.28, s * 0.5, 0, 0, 7); g.fill();
      g.fillStyle = COL.carrot; g.beginPath(); g.moveTo(-s * 0.42, -s * 0.5); g.quadraticCurveTo(0, -s * 0.8, s * 0.42, -s * 0.5); g.lineTo(0, s); g.closePath(); g.fill();
      g.restore();
    }
    function heart(x, y, s, color) {
      g.fillStyle = color; g.beginPath(); g.moveTo(x, y + s * 0.9);
      g.bezierCurveTo(x - s * 1.5, y - s * 0.2, x - s * 0.7, y - s * 1.2, x, y - s * 0.35);
      g.bezierCurveTo(x + s * 0.7, y - s * 1.2, x + s * 1.5, y - s * 0.2, x, y + s * 0.9); g.fill();
    }

    // ---------- 不會動的底圖（夜空、雪地、區域環）畫一次存起來 ----------
    function buildStatic() {
      const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
      const sky = x.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, COL.night0); sky.addColorStop(1, COL.night1);
      x.fillStyle = sky; x.fillRect(0, 0, W, H);
      let s = 20261224; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
      for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(255,244,220,${0.05 + rnd() * 0.22})`; x.beginPath(); x.arc(rnd() * W, rnd() * H, 0.8 + rnd() * 2.2, 0, 7); x.fill(); }
      // 雪地
      x.save(); rr(x, MAP.x - 14, MAP.y - 14, MAP.size + 28, MAP.size + 28, 28); x.fillStyle = '#0C1630'; x.fill(); x.lineWidth = 3; x.strokeStyle = COL.panelEdge; x.stroke();
      rr(x, MAP.x, MAP.y, MAP.size, MAP.size, 18); x.clip();
      const cx = MAP.x + MAP.size / 2, cy = MAP.y + MAP.size / 2, u = MAP.size / 100;
      x.fillStyle = '#1A2B55'; x.fillRect(MAP.x, MAP.y, MAP.size, MAP.size);
      for (const [r, col] of [[50, '#22356A'], [40, '#273C78'], [25, '#30478A'], [10, '#3A5399']]) { x.fillStyle = col; x.beginPath(); x.arc(cx, cy, r * u, 0, 7); x.fill(); }
      for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(214,232,255,${0.04 + rnd() * 0.10})`; x.beginPath(); x.arc(MAP.x + rnd() * MAP.size, MAP.y + rnd() * MAP.size, 1 + rnd() * 2.5, 0, 7); x.fill(); }
      x.setLineDash([4, 12]); x.lineWidth = 2.5; x.lineCap = 'round';
      for (const [r, col] of [[25, COL.rich], [40, COL.mid], [50, COL.poor]]) { x.strokeStyle = col + '55'; x.beginPath(); x.arc(cx, cy, r * u, 0, 7); x.stroke(); }
      x.setLineDash([]); x.textAlign = 'center'; x.font = `700 19px ${FONT}`;
      for (const [r, z] of [[21.5, 'rich'], [36.5, 'mid'], [47, 'poor']]) { x.fillStyle = COL[z] + '99'; x.fillText(ZONE_NAME[z], cx, cy - r * u); }
      x.restore();
      return c;
    }

    // ---------- 取樣 ----------
    function headingAt(i) {
      const F = R.frames;
      for (let j = i; j < Math.min(F.length - 1, i + 6); j++) { const dx = F[j + 1][1] - F[i][1]; if (Math.abs(dx) > 0.05) return dx; }
      return R._dir || 1;
    }
    function frameAt(tt) {
      const F = R.frames; let lo = 0, hi = F.length - 1;
      if (tt <= F[0][0]) return { f: F[0], dir: 1 };
      if (tt >= F[hi][0]) return { f: F[hi], dir: R._dir || 1 };
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (F[m][0] <= tt) lo = m; else hi = m; }
      const a = F[lo], b = F[hi], k = b[0] > a[0] ? (tt - a[0]) / (b[0] - a[0]) : 0;
      return { f: a.map((v, i) => (i <= 3 ? v + (b[i] - v) * k : a[i])), dir: headingAt(lo), moving: Math.hypot(b[1] - a[1], b[2] - a[2]) > 0.01 };
    }

    // ---------- 地圖上的東西 ----------
    function drawBlizzards(tt) {
      g.save(); rr(g, MAP.x, MAP.y, MAP.size, MAP.size, 18); g.clip();
      for (const b of R.blizzards) {
        const x = px(tri(b.x0 + b.vx0 * tt)), y = py(tri(b.y0 + b.vy0 * tt)), r = b.radius / 100 * MAP.size;
        g.save(); g.translate(x, y);
        if (IMG.blizzard) { g.rotate(-tt * 0.06); g.globalAlpha = 0.72; g.drawImage(IMG.blizzard, -r * 1.12, -r * 1.12, r * 2.24, r * 2.24); }
        else { g.fillStyle = 'rgba(214,232,255,0.2)'; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); }
        g.restore();
        g.save(); g.setLineDash([3, 11]); g.lineCap = 'round'; g.lineWidth = 2.5; g.strokeStyle = 'rgba(232,242,255,0.55)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); g.restore();
      }
      g.restore();
    }
    function drawDepot() {
      const x = px(50), y = py(50);
      if (IMG.depot) { const w = 104, h = w * IMG.depot.height / IMG.depot.width; g.drawImage(IMG.depot, x - w / 2, y - h / 2 - 4, w, h); }
      else { g.fillStyle = COL.sleigh; g.beginPath(); g.arc(x, y, 18, 0, 7); g.fill(); }
      g.lineWidth = 5; g.strokeStyle = '#0C1630'; g.font = `700 17px ${FONT}`; g.textAlign = 'center'; g.strokeText('北極基地', x, y + 44); g.fillStyle = COL.text; g.fillText('北極基地', x, y + 44);
    }
    function drawHouses(tt) {
      for (const h of R.sorted) {
        const x = px(h.x), y = py(h.y), key = 'house_' + h.zone, img = IMG[key];
        const w = SPRITE_W[h.zone], hh = img ? w * img.height / img.width : w * 0.7;
        const delivered = h.deliveredAt !== null && h.deliveredAt <= tt, woken = h.wokenAt !== null && h.wokenAt <= tt;
        const missed = !delivered && !woken && tt > h.sleepEnd, notYet = tt < h.sleepStart && !delivered;
        g.save();
        if (isNeed(h)) {                    // 需要的好小孩：地上的綠色光圈（送到後變成愛心）
          g.globalAlpha = missed ? 0.3 : 1;
          g.fillStyle = COL.need + '30'; g.strokeStyle = COL.need; g.lineWidth = 2.5;
          g.beginPath(); g.ellipse(x, y + hh * 0.32, w * 0.62, w * 0.26, 0, 0, 7); g.fill(); g.stroke();
        }
        if (delivered) {
          const age = tt - h.deliveredAt;
          if (age < 6) { g.globalAlpha = 0.5 * (1 - age / 6); g.fillStyle = COL.gold; g.beginPath(); g.arc(x, y, w * 0.5 + age * 6, 0, 7); g.fill(); }
        }
        g.globalAlpha = missed ? 0.45 : notYet ? 0.5 : 1;
        if (img) g.drawImage(missed && GRAY[key] ? GRAY[key] : img, x - w / 2, y - hh / 2, w, hh);
        else { g.fillStyle = COL[h.zone]; g.fillRect(x - w / 4, y - w / 4, w / 2, w / 2); }
        g.globalAlpha = 1;
        if (delivered) {
          if (IMG.gift) g.drawImage(IMG.gift, x - 13, y - hh / 2 - 20, 26, 25);
          if (isNeed(h)) heart(x + 17, y - hh / 2 - 8, 7, COL.need);
        } else if (woken) {
          g.strokeStyle = COL.bad; g.lineWidth = 4; g.beginPath(); g.arc(x, y, w * 0.5, 0, 7); g.stroke();
          g.fillStyle = COL.bad; g.beginPath(); g.arc(x, y - hh / 2 - 12, 13, 0, 7); g.fill(); text('!', x, y - hh / 2 - 4, 22, '#fff', 'center', 900);
        } else if (h.hasCarrots && !missed) carrot(x + w * 0.42, y + hh * 0.2, 9);
        g.restore();
      }
    }
    function drawSleigh(tt) {
      const F = R.frames;
      g.save(); g.lineCap = 'round'; g.setLineDash([2, 10]); g.lineWidth = 4;   // 軌跡：最近 45 分鐘的金色點點
      let prev = null;
      for (const f of F) {
        if (f[0] > tt) break;
        if (f[0] >= tt - 45 && prev) { g.strokeStyle = `rgba(245,196,81,${0.85 * (1 - (tt - f[0]) / 45)})`; g.beginPath(); g.moveTo(px(prev[1]), py(prev[2])); g.lineTo(px(f[1]), py(f[2])); g.stroke(); }
        prev = f;
      }
      g.restore();
      const s = frameAt(tt), f = s.f; R._dir = s.dir;
      const x = px(f[1]), y = py(f[2]), bob = s.moving ? Math.sin(tt * 1.8) * 3 : 0;
      g.save(); g.translate(x, y);
      g.fillStyle = 'rgba(5,10,25,0.35)'; g.beginPath(); g.ellipse(0, 26, 34, 8, 0, 0, 7); g.fill();
      if (IMG.sleigh) { const w = 92, h = w * IMG.sleigh.height / IMG.sleigh.width; g.scale(s.dir < 0 ? -1 : 1, 1); g.drawImage(IMG.sleigh, -w / 2, -h / 2 - 6 + bob, w, h); }
      else { g.fillStyle = COL.sleigh; g.beginPath(); g.arc(0, 0, 12, 0, 7); g.fill(); }
      g.restore();
      return f;
    }
    function drawToasts(tt) {
      for (const e of R.feed) {
        const age = tt - e.t; if (age < 0 || age > 8) continue;
        let x, y, s, c;
        if (e.houseId !== undefined) { const h = R.byId[e.houseId]; x = px(h.x); y = py(h.y) - 44 - age * 4; }
        else { const f = frameAt(e.t).f; x = px(f[1]); y = py(f[2]) - 48 - age * 4; }
        if (e.type === 'delivered') { s = '+' + e.kpi; c = COL[R.byId[e.houseId].zone]; }
        else if (e.type === 'woken') { s = '−300 吵醒了！'; c = COL.bad; }
        else if (e.type === 'exhausted') { s = '馴鹿累壞了'; c = COL.staminaLow; }
        else if (e.type === 'reloaded') { s = '補貨完成'; c = COL.load; }
        else continue;
        g.save(); g.globalAlpha = 1 - age / 8; g.lineJoin = 'round'; g.lineWidth = 7; g.strokeStyle = '#0C1630'; g.font = `900 27px ${FONT}`; g.textAlign = 'center';
        g.strokeText(s, x, y); g.fillStyle = c; g.fillText(s, x, y); g.restore();
      }
    }

    // ---------- 手動模式：滑鼠指到的目標 ----------
    function pick(e) {
      const b = cv.getBoundingClientRect(), X = (e.clientX - b.left) / b.width * W, Y = (e.clientY - b.top) / b.height * H;
      if (X < MAP.x || X > MAP.x + MAP.size || Y < MAP.y || Y > MAP.y + MAP.size) return null;
      let best = null, bd = 1e9;
      for (const h of R.houses) { const d = Math.hypot(px(h.x) - X, py(h.y) - Y); if (d < bd) { bd = d; best = h; } }
      if (Math.hypot(px(50) - X, py(50) - Y) < 46 && !(best && bd < 16)) return { depot: true, x: 50, y: 50 };
      if (best && bd < SPRITE_W[best.zone] * 0.6) return { house: best, x: best.x, y: best.y };
      return { x: Math.round((X - MAP.x) / MAP.size * 1000) / 10, y: Math.round((Y - MAP.y) / MAP.size * 1000) / 10 };
    }
    function drawHover(f) {
      if (!interactive || !hover || playing) return;
      const lines = opts.describe ? opts.describe(hover) : null;
      if (!lines || !lines.length) return;
      const x = px(hover.x), y = py(hover.y);
      g.save();
      g.setLineDash([10, 8]); g.lineWidth = 3; g.strokeStyle = 'rgba(255,244,220,0.8)'; g.beginPath(); g.moveTo(px(f[1]), py(f[2])); g.lineTo(x, y); g.stroke();
      g.setLineDash([]); g.lineWidth = 3.5; g.strokeStyle = COL.text; g.beginPath(); g.arc(x, y, hover.house ? SPRITE_W[hover.house.zone] * 0.62 : hover.depot ? 58 : 9, 0, 7); g.stroke();
      const size = 21, lh = 31, pad = 16;
      g.font = `700 ${size}px ${FONT}`;
      const w = Math.max(...lines.map(l => g.measureText(l.text).width)) + pad * 2, h = lines.length * lh + pad * 1.6;
      let bx = x + 46, by = y - h / 2;
      if (bx + w > MAP.x + MAP.size + 40) bx = x - 46 - w;
      by = Math.max(MAP.y + 6, Math.min(MAP.y + MAP.size - h - 6, by));
      g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 24; rr(g, bx, by, w, h, 16); g.fillStyle = '#0C1630F2'; g.fill(); g.shadowBlur = 0; g.lineWidth = 2; g.strokeStyle = COL.gold; g.stroke();
      lines.forEach((l, i) => text(l.text, bx + pad, by + pad + size + i * lh - 3, size, l.color || COL.text, 'left', i === 0 || l.bold ? 800 : 500));
      g.restore();
    }

    // ---------- 右側資訊面板 ----------
    const timelineBox = () => ({ x: PANEL.x + 8, y: 1000, w: PANEL.w - 16, h: 18 });
    function drawPanel(tt, f) {
      const X = PANEL.x, Wp = PANEL.w;
      const upTo = (type) => R.counts[type].filter(v => v <= tt).length;
      const got = (list) => list.filter(h => h.deliveredAt !== null && h.deliveredAt <= tt).length;

      text('聖誕送禮', X, 92, 30, COL.gold, 'left', 900);
      text('地圖 ' + R.meta.seed, X + Wp, 92, 20, COL.faint, 'right');
      text(R.meta.bot || 'Bot', X, 150, 50, COL.text, 'left', 900);

      card(X, 174, Wp, 150);
      text(clockText(tt), X + 32, 286, 100, COL.text, 'left', 900);
      text('聖誕夜 22:00 → 06:00', X + Wp - 32, 226, 20, COL.dim, 'right');
      bar(X + Wp - 352, 250, 320, 14, tt / 480, COL.text);
      text(tt >= 480 ? '天亮了' : Math.max(0, 480 - tt).toFixed(0) + ' 分鐘後天亮', X + Wp - 32, 298, 20, COL.dim, 'right');

      card(X, 340, Wp, 136);
      text('業績', X + 32, 386, 22, COL.dim, 'left', 700);
      text(Math.max(0, Math.round(f[5])).toLocaleString('en-US'), X + 32, 452, 66, COL.gold, 'left', 900);
      text('體力', X + 392, 394, 20, COL.dim); bar(X + 452, 378, 240, 20, f[3] / 100, f[3] < 25 ? COL.staminaLow : COL.need);
      text(Math.round(f[3]), X + Wp - 28, 395, 20, COL.text, 'right', 700);
      text('載重', X + 392, 444, 20, COL.dim); bar(X + 452, 428, 240, 20, f[4] / R.config.MAX_LOAD, COL.load);
      text(Math.round(f[4]) + 'kg', X + Wp - 28, 445, 20, COL.text, 'right', 700);

      const woke = upTo('woken'), exh = upTo('exhausted'), sp = got(R.spoiled);
      const tiles = [
        ['已送達', got(R.houses) + ' 戶', COL.text],
        ['需要的好小孩', got(R.needy) + ' / ' + R.needy.length, COL.need],
        ['富裕壞小孩', sp + ' / ' + R.spoiled.length, COL.rich],
        ['吵醒小孩', woke + ' 次', woke ? COL.bad : COL.text],
        ['馴鹿累壞', exh + ' 次', exh ? COL.staminaLow : COL.text],
        ['回基地補貨', upTo('reloaded') + ' 次', COL.text],
      ];
      const tw = (Wp - 32) / 3;
      tiles.forEach(([k, v, c], i) => {
        const tx = X + (i % 3) * (tw + 16), ty = 492 + Math.floor(i / 3) * 110;
        card(tx, ty, tw, 96); text(k, tx + 20, ty + 34, 19, COL.dim); text(v, tx + 20, ty + 78, 36, c, 'left', 900);
      });

      card(X, 714, Wp, 122);
      ['rich', 'mid', 'poor'].forEach((z, i) => {
        const all = R.zone[z], n = got(all), y = 752 + i * 33;
        text(ZONE_NAME[z], X + 28, y + 6, 20, COL[z], 'left', 700); bar(X + 120, y - 10, 540, 18, n / all.length, COL[z]);
        text(n + ' / ' + all.length, X + Wp - 28, y + 6, 20, COL.text, 'right', 700);
      });

      card(X, 852, Wp, 128);
      const recent = R.feed.filter(e => e.t <= tt).slice(-3).reverse();
      if (!recent.length) text('雪橇出發了……', X + 28, 892, 21, COL.dim);
      recent.forEach((e, i) => {
        const y = 890 + i * 36, h = e.houseId !== undefined ? R.byId[e.houseId] : null;
        let s = '', c = COL.text;
        if (e.type === 'delivered') { s = `送達${ZONE_NAME[h.zone]}　+${e.kpi}${isNeed(h) ? '　♥ 需要的好小孩' : isSpoiled(h) ? '　已有很多禮物的壞小孩' : ''}${e.carrot ? '　吃胡蘿蔔 +' + Math.round(e.carrot) : ''}`; c = COL[h.zone]; }
        else if (e.type === 'woken') { s = '太晚到，把小孩吵醒了　−300'; c = COL.bad; }
        else if (e.type === 'exhausted') { s = '馴鹿體力耗盡，只能慢慢飛'; c = COL.staminaLow; }
        else if (e.type === 'reloaded') { s = '回北極基地補貨完成'; c = COL.load; }
        g.globalAlpha = 1 - i * 0.28; text(clockText(e.t), X + 28, y, 19, COL.dim); text(s, X + 96, y, 21, c, 'left', i ? 500 : 700); g.globalAlpha = 1;
      });

      const TL = timelineBox();
      rr(g, TL.x, TL.y, TL.w, TL.h, 9); g.fillStyle = COL.track; g.fill();
      for (const e of R.feed) {
        const c = e.type === 'delivered' ? COL[R.byId[e.houseId].zone] : e.type === 'woken' ? COL.bad : e.type === 'exhausted' ? COL.staminaLow : null;
        if (c) { g.fillStyle = c; g.fillRect(TL.x + e.t / 480 * TL.w - 1.5, TL.y + 3, 3, TL.h - 6); }
      }
      g.fillStyle = COL.text; g.beginPath(); g.arc(TL.x + tt / 480 * TL.w, TL.y + TL.h / 2, 12, 0, 7); g.fill();
    }
    function drawLegend() {
      if (!showHelp) return;
      const y = 1050; let x = MAP.x;
      g.save(); g.fillStyle = COL.need + '30'; g.strokeStyle = COL.need; g.lineWidth = 2; g.beginPath(); g.ellipse(x + 14, y - 5, 14, 7, 0, 0, 7); g.fill(); g.stroke();
      text('需要的好小孩', x + 36, y, 17, COL.dim); x += 160;
      carrot(x + 6, y - 6, 8); text('屋頂有胡蘿蔔', x + 20, y, 17, COL.dim); x += 140;
      text('半透明＝還沒睡　灰色＝天亮前已醒', x, y, 17, COL.dim);
      text(live ? `點房子送禮 · 點基地補貨 · Shift＋點空地 飛到那裡 · 1–5 速度（${SPEEDS[speedIdx]}×）` : `空白鍵 播放/暫停 · ←→ 跳 10 分 · 1–5 速度（${SPEEDS[speedIdx]}×）· R 重播 · H 隱藏`, W - 54, y, 17, COL.faint, 'right');
      g.restore();
    }
    function drawEndCard() {
      const m = R.metrics, cx = MAP.x + MAP.size / 2, w = 620, h = 250, x = cx - w / 2, y = MAP.y + MAP.size / 2 - h / 2;
      g.save(); g.fillStyle = 'rgba(8,14,32,0.55)'; rr(g, MAP.x, MAP.y, MAP.size, MAP.size, 18); g.fill();
      g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 40; rr(g, x, y, w, h, 28); g.fillStyle = COL.panel; g.fill(); g.shadowBlur = 0; g.lineWidth = 3; g.strokeStyle = COL.gold; g.stroke();
      text(R.meta.dq ? '失格（' + R.meta.dq + '）' : '天亮了，聖誕夜結束', cx, y + 58, 30, R.meta.dq ? COL.bad : COL.dim, 'center', 700);
      text((R.meta.dq ? 0 : m.rawKPI).toLocaleString('en-US'), cx, y + 150, 92, COL.gold, 'center', 900);
      text(`送達 ${m.deliveredCount} 戶　需要的好小孩 ${m.needyGoodKids.delivered}/${m.needyGoodKids.total}　吵醒 ${m.woken}　馴鹿累壞 ${m.exhaustEvents}`, cx, y + 208, 23, COL.text, 'center');
      g.restore();
    }

    function frame(ts) {
      const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0; lastTs = ts;
      if (!staticLayer) staticLayer = buildStatic();
      g.drawImage(staticLayer, 0, 0);
      if (R) {
        if (playing) { t += dt * SPEEDS[speedIdx]; if (t >= R.end) { t = R.end; playing = false; } }
        if (live && !playing && !idleSent) { idleSent = true; if (opts.onIdle) opts.onIdle(); }
        drawDepot(); drawHouses(t); drawBlizzards(t);
        const f = drawSleigh(t); drawToasts(t); drawPanel(t, f); drawLegend(); drawHover(f);
        if (live ? (R.meta.over && !playing) : t >= 480) drawEndCard();
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    function load(json, o = {}) {
      if (!json || !/^santa-replay/.test(json.format || '')) throw new Error('這不是聖誕送禮的重播檔');
      R = json; live = !!o.live; hover = null; idleSent = !live;
      R.end = live ? R.frames[R.frames.length - 1][0] : 480;
      t = live ? Math.min(R.end, o.from || 0) : 0; playing = true;
      R.byId = {}; for (const h of R.houses) R.byId[h.id] = h;
      R.sorted = R.houses.slice().sort((a, b) => a.y - b.y);
      R.needy = R.houses.filter(isNeed); R.spoiled = R.houses.filter(isSpoiled);
      R.zone = {}; for (const z of ['rich', 'mid', 'poor']) R.zone[z] = R.houses.filter(h => h.zone === z);
      R.feed = R.events.filter(e => ['delivered', 'woken', 'exhausted', 'reloaded'].includes(e.type));
      R.counts = {}; for (const k of ['woken', 'exhausted', 'reloaded']) R.counts[k] = R.events.filter(e => e.type === k).map(e => e.t);
    }

    cv.addEventListener('mousemove', (e) => { if (R && interactive) { hover = pick(e); cv.style.cursor = hover && (hover.house || hover.depot) ? 'pointer' : 'default'; } });
    cv.addEventListener('mouseleave', () => { hover = null; });
    cv.addEventListener('click', (e) => {
      if (!R) return;
      if (live) {
        if (playing) { t = R.end; return; }                 // 動畫播放中再點一下：直接跳到結果
        const target = interactive ? pick(e) : null;
        if (target && opts.onPick) opts.onPick(target, e.shiftKey);
        return;
      }
      const b = cv.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * W, y = (e.clientY - b.top) / b.height * H, TL = timelineBox();
      if (y >= TL.y - 14 && y <= TL.y + TL.h + 14 && x >= TL.x && x <= TL.x + TL.w) t = (x - TL.x) / TL.w * 480;
    });
    const api = {
      load, get loaded() { return !!R; },
      get time() { return t; }, get playing() { return playing; }, get speedIndex() { return speedIdx; }, get replay() { return R; }, get live() { return live; },
      play() { if (R && !live) { if (t >= 480) t = 0; playing = true; } }, pause() { if (!live) playing = false; },
      setHelp(v) { showHelp = !!v; },
      // 逐步：跳到下一個／上一個事件（送達、吵醒、力竭、補貨）
      step(dir) {
        if (!R || live) return; playing = false;
        const ts = [0, ...R.feed.map(e => e.t), 480];
        if (dir > 0) { const n = ts.find(v => v > t + 1e-6); t = n === undefined ? 480 : n; }
        else { const prev = ts.filter(v => v < t - 1e-6); t = prev.length ? prev[prev.length - 1] : 0; }
      },
      setInteractive(v) { interactive = !!v; if (!v) { hover = null; cv.style.cursor = 'default'; } },
      get busy() { return !!R && live && playing; },
      toggle() { if (!R || live) return; if (t >= 480) t = 0; playing = !playing; },
      restart() { if (R && !live) { t = 0; playing = true; } },
      seek(v) { if (R && !live) t = Math.max(0, Math.min(480, v)); }, skip(d) { api.seek(t + d); },
      setSpeed(i) { speedIdx = Math.max(0, Math.min(SPEEDS.length - 1, i)); },
      toggleHelp() { showHelp = !showHelp; },
      // 鍵盤操作：空白鍵、←→、1–5、H、R
      key(e) {
        if (!R || /^(TEXTAREA|INPUT)$/.test((e.target || {}).tagName || '')) return;
        if (e.code === 'Space') { api.toggle(); e.preventDefault(); }
        else if (e.code === 'ArrowRight') api.skip(10); else if (e.code === 'ArrowLeft') api.skip(-10);
        else if (e.key >= '1' && e.key <= '5') api.setSpeed(+e.key - 1);
        else if (e.key === 'h' || e.key === 'H') api.toggleHelp(); else if (e.key === 'r' || e.key === 'R') api.restart();
      },
    };
    return api;
  }

  root.SantaView = { mount, W, H };
})(typeof globalThis !== 'undefined' ? globalThis : this);
