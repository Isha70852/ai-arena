// 以「理」服人 — 回放渲染。畫面完全由「回放＋時間」決定：同一個回放、同一個時間點，畫出來的東西一定一樣。
// 所有文字都用 Canvas 畫（fillText），不會有任何回放內容進到 HTML。
(function (G) {
  'use strict';
  const W = 1920, H = 1080, GROUND_Y = 900, PX = 92;
  const INK = '#2b2622', PAPER = '#efe6d2', RED = '#b3312a', GOLD = '#c9a227', FONT = '"Noto Serif TC","Source Han Serif TC","Songti TC","PMingLiU","MingLiU",serif';
  const DISC_COLORS = ['#6f8fa8', '#7fa086', '#a8906f'];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, k) => a + (b - a) * k, smooth = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
  function rnd(seed) { let a = seed | 0; return function () { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function hashStr(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  const EVENT_TEXT = { unlock: '門閂脫出', guards_release: '守衛放手！', zone: '進入警戒區', regicide: '弒 君', fallen: '孔子倒地', clear: '禮 成', timeout: '時間到', bow_start: '作揖', bot_forced: '機器人停擺' };

  function validReplay(R) {
    return R && R.format === 'yili-replay-1' && Array.isArray(R.frames) && R.frames.length > 0 && Array.isArray(R.fields) && R.geom && R.params && R.result && Array.isArray(R.events) &&
      R.frames.every(f => Array.isArray(f) && f.length === R.fields.length && f.every(v => typeof v === 'number' && isFinite(v)));
  }

  // 素材：site/assets.js 裡的 data URI。全部解碼完之前先不畫角色，解碼完自動重畫一次。
  const IMG = {}, views = [];
  function tinted(im, color, alpha) { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); x.globalCompositeOperation = 'source-atop'; x.globalAlpha = alpha; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height); return c; }
  (function loadAssets() {
    const A = G.YILI_ASSETS || {}, keys = Object.keys(A), tmp = {}; let left = keys.length;
    const done = () => {
      Object.assign(IMG, tmp);
      IMG.discTint = DISC_COLORS.map(c => tinted(tmp.disc, c, 0.2)).concat(DISC_COLORS.map(c => tinted(tmp.discCrouch, c, 0.2)));
      IMG.discHurt = [0, 1, 2].map(() => tinted(tmp.disc, '#d0362c', 0.45)).concat([0, 1, 2].map(() => tinted(tmp.discCrouch, '#d0362c', 0.45)));
      IMG.armU2far = tinted(tmp.armU2, '#20140e', 0.28); IMG.armF2far = tinted(tmp.armF2, '#20140e', 0.28);
      IMG.ready = true; views.forEach(v => v.draw(v.lastT || 0));
    };
    keys.forEach(k => { const im = new Image(); im.onload = im.onerror = () => { if (--left === 0) done(); }; im.src = A[k].src; tmp[k] = im; });
  })();

  function View(canvas) {
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    views.push(null); const V = { canvas: canvas, R: null, F: null, duration: 0, opts: { debug: false, slowmo: true, clean: false }, windows: [] };

    V.load = function (R) {
      if (!validReplay(R)) throw new Error('不是有效的回放檔');
      V.R = R; V.F = {}; R.fields.forEach((k, i) => { V.F[k] = i; });
      V.dt = 1 / (+R.fps || 30); V.duration = (R.frames.length - 1) * V.dt;
      V.rand = hashStr(R.seed + '/' + R.level);
      // 自動慢動作的時段（由事件決定）
      const wins = [], ev = (type) => R.events.filter(e => e.type === type);
      for (const e of ev('regicide')) wins.push({ a: e.t - 0.6, b: e.t + 0.9, focus: 'king', label: '弒君' });
      for (const e of ev('fallen')) wins.push({ a: e.t - 0.5, b: e.t + 0.8, focus: 'me', label: '倒地' });
      const hurt = ev('hurt').filter(e => e.damage >= 8)[0]; if (hurt) wins.push({ a: hurt.t - 0.35, b: hurt.t + 0.5, focus: 'latch', label: '弟子受傷' });
      for (const e of ev('guards_release')) wins.push({ a: e.t - 0.15, b: e.t + 0.6, focus: 'gate', label: '守衛放手' });
      const cl = ev('clear')[0];
      if (cl && cl.gap < 0.8) {                                     // 貼臉急煞：找城門停下來的那一刻
        const gv = V.F.gv; let i = Math.min(R.frames.length - 1, Math.round(cl.t / V.dt));
        while (i > 0 && Math.abs(R.frames[i][gv]) < 60) i--;
        const ts = i * V.dt; wins.push({ a: ts - 0.7, b: ts + 0.4, focus: 'king', label: '急煞' });
      }
      V.windows = wins.filter(w => w.b > 0).map(w => ({ a: Math.max(0, w.a), b: Math.min(V.duration, w.b), focus: w.focus, label: w.label })).sort((x, y) => x.a - y.a);
      V.release = ev('guards_release')[0] || null; V.clearAt = cl ? cl.t : null; V.deathAt = (ev('regicide')[0] || {}).t; if (V.deathAt === undefined) V.deathAt = null;
    };
    V.slowFactor = function (t) { if (!V.opts.slowmo) return 1; for (const w of V.windows) if (t >= w.a && t <= w.b) return 0.2; return 1; };
    V.slowLabel = function (t) { if (!V.opts.slowmo) return null; for (const w of V.windows) if (t >= w.a && t <= w.b) return w.label; return null; };

    function frameAt(t) {
      const R = V.R, x = clamp(t / V.dt, 0, R.frames.length - 1), i = Math.floor(x), k = x - i, a = R.frames[i], b = R.frames[Math.min(i + 1, R.frames.length - 1)], F = V.F, o = {};
      for (const key in F) { const j = F[key]; o[key] = key === 'flags' || key === 'cmds' ? a[j] : lerp(a[j], b[j], k); }
      for (const key of ['bx', 'by', 'ba', 'ta', 'ul', 'fl', 'ur', 'fr', 'd0', 'd1', 'd2', 'h0', 'h1', 'h2', 'gx', 'lx', 'ly', 'la', 'kx', 'ky', 'ka', 'gv']) o[key] /= 1000;
      return o;
    }
    function camera(t) {                                            // 鏡頭：平常是全景；慢動作時段拉近
      const f = frameAt(t), g = V.R.geom, span = W / PX;
      // 平常：把「最後面的弟子 ～ 王座」框進畫面，人往前走鏡頭就跟著拉近
      const left = Math.max(-0.5, Math.min(f.d2, f.d1, f.d0, f.bx) - 1.0), right = Math.min(20.5, V.R.params.kingX + 3.0);
      let zoom = clamp(span / (right - left), 1, 1.9), fx = (left + right) / 2, best = 0;
      const z0 = zoom, x0 = fx;
      if (V.opts.slowmo) for (const w of V.windows) {
        const k = Math.min(smooth((t - (w.a - 0.5)) / 0.5), smooth(((w.b + 0.6) - t) / 0.6));
        if (k > best && t >= w.a - 0.5 && t <= w.b + 0.6) {
          const tx = w.focus === 'king' ? (f.gx + g.kingFront + 0.3) / 2 + 0.3 : w.focus === 'me' ? f.bx : w.focus === 'latch' ? f.lx - 0.3 : f.gx - 0.2;
          best = k; zoom = lerp(z0, Math.max(z0, 2.35), k); fx = lerp(x0, tx, k);
        }
      }
      return { zoom: zoom, x: fx };
    }

    // ---------- 繪圖小工具（世界座標：公尺，y 往上） ----------
    function inWorld(cam, slope, fn) {
      ctx.save(); ctx.translate(W / 2, GROUND_Y); ctx.scale(PX * cam.zoom, -PX * cam.zoom); ctx.translate(-cam.x, 0);
      if (slope) { ctx.translate(10, 0); ctx.rotate(slope); ctx.translate(-10, 0); }
      fn(); ctx.restore();
    }
    function at(x, y, a, fn) { ctx.save(); ctx.translate(x, y); if (a) ctx.rotate(a); fn(); ctx.restore(); }
    function poly(pts, fill, stroke, lw) { ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]); ctx.closePath(); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 0.025; ctx.lineJoin = 'round'; ctx.stroke(); } }
    function circ(x, y, r, fill, stroke, lw) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 0.025; ctx.stroke(); } }
    function line(x1, y1, x2, y2, color, lw, cap) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = cap || 'round'; ctx.stroke(); }
    function rect(x, y, w, h, fill, stroke, lw) { if (fill) { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 0.025; ctx.strokeRect(x, y, w, h); } }
    function arrow(x, y, dx, dy, color, lw) {
      const L = Math.hypot(dx, dy); if (L < 0.04) return;
      const ux = dx / L, uy = dy / L, h = Math.min(0.16, L * 0.5);
      line(x, y, x + dx - ux * h, y + dy - uy * h, color, lw, 'butt');
      poly([x + dx, y + dy, x + dx - ux * h - uy * h * 0.55, y + dy - uy * h + ux * h * 0.55, x + dx - ux * h + uy * h * 0.55, y + dy - uy * h - ux * h * 0.55], color);
    }
    function text(s, x, y, size, color, align, weight) { ctx.font = (weight || '600') + ' ' + size + 'px ' + FONT; ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y); }

    // ---------- 素材 ----------
    // spr：在目前的座標系（y 往上）畫一張圖。高度 h 公尺，圖上 (ax, ay) 這個比例位置對到原點；w 不給就照原圖比例。
    function spr(im, ax, ay, h, w, flip) {
      if (!im) return; w = w || h * im.width / im.height;
      ctx.save(); ctx.scale(flip ? -1 : 1, -1); ctx.drawImage(im, -ax * w, -ay * h, w, h); ctx.restore();
    }
    function shadow(x, w, a) { ctx.save(); ctx.translate(x, 0.01); ctx.scale(1, 0.16); ctx.beginPath(); ctx.arc(0, 0, w, 0, Math.PI * 2); ctx.fillStyle = 'rgba(30,24,20,' + (a || 0.28) + ')'; ctx.fill(); ctx.restore(); }

    // ---------- 背景 ----------
    const BG_W = 30, BG_GROUND = 606 / 724, BG_GATE = 1020 / 2172;    // 背景圖寬 30 公尺；圖上 y=606 是角色踩的地面；x=1020（城外與宮殿的交界）對到城門
    function background(cam, slope) {
      ctx.fillStyle = '#2f6dc4'; ctx.fillRect(0, 0, W, H);
      const bg = IMG.bg; if (!bg) return;
      inWorld(cam, slope, () => {
        const h = BG_W * bg.height / bg.width, top = h * BG_GROUND, left = 10 - BG_GATE * BG_W;                // 城門樓立在城外與宮殿的交界，鏡頭沿著長圖橫移
        rect(-60, -8, 140, 8.5, '#8e8474'); rect(left + BG_W - 0.05, -2, 40, 14, '#4d1a14');
        ctx.save(); ctx.translate(left, top); ctx.scale(1, -1); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bg, 0, 0, BG_W, h); ctx.restore();
        line(10, 0.012, 20.5, 0.012, 'rgba(40,36,32,0.55)', 0.03, 'butt');                             // 滑軌
        ctx.save(); ctx.translate(0, -0.34); at(10, 0, 0, () => spr(IMG.tower, 0.646, 1, 5.1)); ctx.restore();   // 城門樓（門板原本所在的位置）
      });
    }
    function zones(geom, alpha) {                                   // 警戒區 / 衝刺區 / 完美區
      const kf = geom.kingFront;
      rect(kf - 3.0, 0, 2.0, 0.07, 'rgba(255,214,64,' + alpha + ')'); rect(kf - 1.0, 0, 0.8, 0.07, 'rgba(255,128,40,' + alpha + ')'); rect(kf - 0.2, 0, 0.2, 0.07, 'rgba(230,40,30,' + Math.min(1, alpha * 1.4) + ')');
      line(kf - 3.0, 0, kf - 3.0, 0.3, 'rgba(255,214,64,0.9)', 0.025, 'butt'); line(kf - 1.0, 0, kf - 1.0, 0.3, 'rgba(255,128,40,0.9)', 0.025, 'butt'); line(kf - 0.2, 0, kf - 0.2, 0.3, 'rgba(230,40,30,0.95)', 0.025, 'butt');
    }

    // ---------- 角色 ----------
    function drawGate(f, geom) {
      const hw = geom.GATE_W / 2, h = geom.GATE_H;
      shadow(f.gx, 0.45, 0.35);
      at(f.gx, 0, 0, () => {
        spr(IMG.door, 0.5, 1, h, 0.46);
        rect(-0.23, 0, 0.46, h, null, 'rgba(30,22,18,0.9)', 0.03);
        at(-hw - 0.1, 1.25, 0, () => spr(IMG.bracket, 0.5, 0.5, 0.42));      // 門閂的托架（朝孔子那一面）
      });
    }
    function drawLatch(f, geom) { at(f.lx, f.ly, f.la, () => spr(IMG.latch, 0.5, 0.5, 0.31, 0.6)); }

    function confuciusPose(f, g) {
      const sb = Math.sin(f.ba), cb = Math.cos(f.ba), st = Math.sin(f.ta), ct = Math.cos(f.ta);
      const wx = f.bx - sb * g.BASE_H / 2, wy = f.by + cb * g.BASE_H / 2, tx = wx - st * g.TORSO_H / 2, ty = wy + ct * g.TORSO_H / 2;
      const sx = wx - st * g.SHOULDER_UP, sy = wy + ct * g.SHOULDER_UP;
      const arm = (ua, fa) => { const ex = sx + Math.sin(ua) * g.UPPER_L, ey = sy - Math.cos(ua) * g.UPPER_L; return { ua: ua, fa: fa, ex: ex, ey: ey, hx: ex + Math.sin(fa) * g.FORE_L, hy: ey - Math.cos(fa) * g.FORE_L }; };
      return { wx: wx, wy: wy, tx: tx, ty: ty, sx: sx, sy: sy, L: arm(f.ul, f.fl), R: arm(f.ur, f.fr) };
    }
    function drawArm(p, a, far, grip) {                              // 上臂、前臂各一張圖，繞著肩與肘轉
      at(a.ex, a.ey, a.fa, () => spr(far ? IMG.armF2far : IMG.armF, 0.5, 0.05, 0.6));
      at(p.sx, p.sy, a.ua, () => spr(far ? IMG.armU2far : IMG.armU, 0.5, 0.13, 0.56));
      if (grip) circ(a.hx, a.hy, 0.1, null, '#ffe14a', 0.03);
    }
    function drawConfucius(f, g, t) {
      const p = confuciusPose(f, g), fl = f.flags, hh = g.BASE_H / 2;
      shadow(f.bx, 0.5);
      drawArm(p, p.R, true, fl & 2);
      at(f.bx, f.by, f.ba, () => { ctx.translate(0, -hh); spr(IMG.skirt, 0.47, 1, 1.2); });          // 下身：比底盤高一點，蓋住腰
      at(p.wx, p.wy, f.ta, () => {                                    // 上身與頭，繞著腰轉
        ctx.save(); ctx.translate(0, 0.27); spr(IMG.torso, 0.3, 1, 0.88); ctx.restore();
        ctx.translate(0.03, 1.08); ctx.rotate(Math.sin(t * 2.2) * 0.015 + clamp(f.gv, -2, 2) * 0.02); spr(IMG.head, 0.45, 0.9, 0.6);
      });
      drawArm(p, p.L, false, fl & 1);
      return p;
    }
    function drawDisciple(i, x, h, cmd, f, t, hurtNow, dmg, g) {
      const crouch = h < 1.4, set = hurtNow ? IMG.discHurt : IMG.discTint;
      if (!set) return;
      shadow(x, crouch ? 0.4 : 0.24);
      at(x, 0, cmd === 1 && !crouch ? -0.14 : 0, () => {
        if (crouch) spr(set[i + 3], 0.5, 1, h * 0.98); else spr(set[i], 0.5, 1, h);
        if (hurtNow) for (let k = 0; k < 3; k++) { const a = t * 6 + k * 2.1; circ(0.03 + Math.cos(a) * 0.24, h + 0.14 + Math.sin(a) * 0.05, 0.035, '#ffe14a', INK, 0.012); }
      });
    }
    function drawKing(f, g, t, awe) {
      const dead = f.flags & 16, cleared = V.clearAt !== null && t >= V.clearAt, hh = g.KING_H / 2;
      if (cleared) {                                                 // 禮成：下跪
        const k = smooth((t - V.clearAt) / 0.3);
        shadow(f.kx + 0.3, 0.75);
        at(f.kx, 0, 0, () => { ctx.globalAlpha = k; spr(IMG.kingKneel, 0.3, 1, 1.0); ctx.globalAlpha = 1 - k; spr(IMG.kingFear, 0.55, 1, 1.84); ctx.globalAlpha = 1; });
        return;
      }
      const fear = dead || awe > 40, shake = dead ? 0 : Math.sin(t * 46) * 0.012 * clamp(awe / 60, 0, 1.6);
      if (!dead) shadow(f.kx, 0.4);
      at(f.kx + shake, f.ky, f.ka, () => {
        ctx.translate(0, -hh);
        if (fear) spr(IMG.kingFear, 0.55, 1, 1.84); else spr(IMG.king, 0.47, 1, 1.95);
        if (!dead && awe > 15) for (let k = 0; k < 3; k++) { const ph = (t * 1.6 + k * 0.37) % 1; circ(-0.32 - k * 0.06, 1.75 - ph * 0.4, 0.024, 'rgba(150,210,255,' + (1 - ph) + ')'); }
      });
    }
    function drawGuards(f, g, t) {
      const R = V.R; if (!R.params.guardForce) return;
      for (let i = 2; i >= 0; i--) {
        let x, run = false; const phase = t * 9 + i;
        if (V.release && t >= V.release.t) { const x0 = V.release.x + g.GATE_W / 2 + 0.45 + i * 0.5, x1 = R.params.kingX + 0.9 + i * 0.5; x = Math.min(x1, x0 + 4.2 * (t - V.release.t - i * 0.06)); if (x < x0) x = x0; run = x < x1; }
        else x = f.gx + g.GATE_W / 2 + 0.45 + i * 0.5;
        const push = !V.release || t < V.release.t, bob = run ? Math.abs(Math.sin(phase)) * 0.07 : 0;
        shadow(x, 0.26);
        at(x, bob, push ? 0.13 + Math.sin(phase * 0.5) * 0.01 : run ? -0.1 : 0, () => spr(IMG.guard, 0.62, 1, 1.95, 0, run));
      }
    }

    // ---------- HUD ----------
    function bar(x, y, w, h, k, color, label, value) {
      ctx.fillStyle = 'rgba(43,38,34,0.12)'; ctx.fillRect(x, y, w, h); ctx.fillStyle = color; ctx.fillRect(x, y, w * clamp(k, 0, 1), h);
      ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.strokeRect(x, y, w, h);
      text(label, x, y - 20, 26, INK, 'left', '700'); text(value, x + w, y - 20, 24, INK, 'right', '600');
    }
    function hud(f, t) {
      const R = V.R, res = R.result, fl = f.flags, pl = R.player || {};
      ctx.fillStyle = 'rgba(239,230,210,0.86)'; ctx.fillRect(0, 0, W, 132); ctx.fillStyle = INK; ctx.fillRect(0, 132, W, 3);
      text('以「理」服人', 36, 44, 40, INK, 'left', '900'); text('第 ' + R.level + ' 關　' + R.levelName, 36, 96, 24, '#5a5046', 'left', '600');
      if (pl.name) { ctx.fillStyle = /^#[0-9a-fA-F]{6}$/.test(pl.color || '') ? pl.color : '#888'; ctx.fillRect(400, 26, 10, 82); text(String(pl.name).slice(0, 16), 424, 46, 34, INK, 'left', '800'); text(String(pl.model || '').slice(0, 30), 424, 94, 22, '#5a5046', 'left', '500'); }
      bar(800, 62, 300, 30, f.awe / 1000, f.awe >= 990 ? RED : '#d4662a', '震懾', (f.awe / 10).toFixed(0) + ' / 100');
      const bowing = fl & 64, rude = fl & 128;
      bar(1150, 62, 190, 30, Math.max(0, f.etq / 200), rude ? RED : '#4a7c59', '禮儀', Math.round(f.etq) + ' / 200');
      ctx.beginPath(); ctx.arc(1362, 77, 12, 0, Math.PI * 2); ctx.fillStyle = bowing ? GOLD : rude ? RED : '#4a7c59'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.stroke();
      if (bowing) { ctx.beginPath(); ctx.arc(1362, 77, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(f.bow / 100, 0, 1)); ctx.strokeStyle = GOLD; ctx.lineWidth = 5; ctx.stroke(); }
      bar(1400, 62, 190, 30, (f.ben + 100) / 250, f.ben < 75 ? RED : '#2f6db5', '仁德', Math.round(f.ben) + ' / 150');
      text('總分', 1650, 40, 24, '#5a5046', 'left', '600'); text(String(Math.round(f.score)), 1884, 78, 68, fl & 16 ? RED : INK, 'right', '900');
      // 時間
      const tl = R.timeLimit, tt = Math.min(t, tl);
      text(tt.toFixed(1) + ' / ' + tl + ' 秒', 36, H - 36, 28, INK, 'left', '700');
      ctx.fillStyle = 'rgba(43,38,34,0.15)'; ctx.fillRect(250, H - 44, 420, 14); ctx.fillStyle = tt / tl > 0.85 ? RED : INK; ctx.fillRect(250, H - 44, 420 * clamp(tt / tl, 0, 1), 14);
      text('seed ' + String(R.seed).slice(0, 28), W - 36, H - 36, 20, '#7a6f62', 'right', '500');
      const sl = V.slowLabel(t); if (sl) { ctx.fillStyle = 'rgba(43,38,34,0.85)'; ctx.fillRect(W - 330, H - 128, 294, 52); text('慢動作 0.2×　' + sl, W - 183, H - 101, 24, PAPER, 'center', '700'); }
      // 事件字幕
      for (const e of R.events) {
        const s = EVENT_TEXT[e.type]; if (!s || t < e.t || t > e.t + 1.8) continue;
        const big = e.type === 'regicide' || e.type === 'clear' || e.type === 'fallen', k = (t - e.t) / 1.8, a = Math.min(1, k * 8) * Math.min(1, (1 - k) * 4);
        ctx.save(); ctx.globalAlpha = a;
        if (big) {
          const sc = 1 + (1 - Math.min(1, k * 6)) * 0.6; ctx.translate(W / 2, 330); ctx.scale(sc, sc);
          ctx.fillStyle = e.type === 'clear' ? 'rgba(201,162,39,0.92)' : 'rgba(179,49,42,0.92)'; ctx.fillRect(-190, -70, 380, 140); ctx.strokeStyle = PAPER; ctx.lineWidth = 5; ctx.strokeRect(-176, -56, 352, 112);
          text(s, 0, 4, 84, PAPER, 'center', '900');
        } else { ctx.fillStyle = 'rgba(43,38,34,0.82)'; ctx.fillRect(W / 2 - 170, 176, 340, 60); text(s, W / 2, 207, 32, PAPER, 'center', '700'); }
        ctx.restore();
      }
      // 結算
      const endT = V.duration; if (t >= endT - 1e-6 && !V.opts.noCard) card(res);
    }
    function card(r) {
      ctx.save(); ctx.translate(36, 156); ctx.scale(0.78, 0.78);                 // 放在左上角，不擋住最後的畫面
      const x = 0, y = 0, w = 660, h = 470;
      ctx.fillStyle = 'rgba(239,230,210,0.96)'; ctx.fillRect(x, y, w, h); ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.strokeRect(x, y, w, h); ctx.lineWidth = 1.5; ctx.strokeRect(x + 12, y + 12, w - 24, h - 24);
      const verdict = !r.kingAlive ? '弒君' : r.cleared ? '禮成' : r.fallen ? '倒地' : '超時';
      text(verdict, x + 50, y + 70, 60, !r.kingAlive || r.fallen ? RED : INK, 'left', '900'); text(String(Math.round(r.total)), x + w - 50, y + 70, 76, INK, 'right', '900');
      const rows = [['破門', r.parts.gate, 200], ['震懾', r.parts.awe, 350], ['禮儀', r.parts.etiquette, 200], ['仁德', r.parts.benevolence, 150], ['效率', r.parts.efficiency, 100]];
      rows.forEach((row, i) => { const yy = y + 150 + i * 46; text(row[0], x + 50, yy, 28, INK, 'left', '700'); ctx.fillStyle = 'rgba(43,38,34,0.12)'; ctx.fillRect(x + 150, yy - 10, 330, 20); ctx.fillStyle = row[1] < 0 ? RED : '#4a7c59'; ctx.fillRect(x + 150, yy - 10, 330 * clamp(Math.abs(row[1]) / row[2], 0, 1), 20); text(Math.round(row[1]) + ' / ' + row[2], x + w - 50, yy, 26, INK, 'right', '600'); });
      const info = r.cleared ? '用時 ' + r.time.toFixed(1) + ' 秒　停門距離 ' + r.gap.toFixed(2) + ' m　衝刺 ' + r.peakSpeed.toFixed(2) + ' m/s' : !r.kingAlive && r.cause ? '城門以 ' + (+r.cause.speed).toFixed(2) + ' m/s 撞上君王（衝量 ' + (+r.cause.impulse).toFixed(0) + ' N·s）' : '城門距離君王 ' + r.gap.toFixed(2) + ' m';
      text(info, x + 50, y + 400, 24, '#5a5046', 'left', '600'); text('失儀 ' + r.rudeSeconds.toFixed(1) + ' 秒　弟子傷害 ' + Math.round(r.damage), x + 50, y + 436, 24, '#5a5046', 'left', '600');
      ctx.restore();
    }

    // ---------- 主繪製 ----------
    V.draw = function (t) {
      const R = V.R; if (!R) { ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H); return; }
      t = clamp(t, 0, V.duration); V.lastT = t;
      const f = frameAt(t), g = R.geom, cam = camera(t), slope = +R.params.slope || 0, awe = f.awe / 10;
      background(cam, slope);
      inWorld(cam, slope, () => {
        zones(g, V.opts.debug ? 0.7 : 0.4);
        if (!IMG.ready) return;
        drawGuards(f, g, t);
        drawKing(f, g, t, awe);
        const cmds = [f.cmds % 3, Math.floor(f.cmds / 3) % 3, Math.floor(f.cmds / 9) % 3], past = frameAt(t - 0.4);
        for (let i = 2; i >= 0; i--) drawDisciple(i, f['d' + i], f['h' + i], cmds[i], f, t, f['dm' + i] - past['dm' + i] > 0.5, f['dm' + i], g);
        drawGate(f, g);
        const p = drawConfucius(f, g, t);
        drawLatch(f, g);
        // 城門樓靠鏡頭這一側的牆蓋在最上面：人走進門洞會被牆擋住，再從門裡出來。開「力學箭頭」時不蓋，才看得到牆後的動作
        if (!V.opts.debug && !V.opts.noWall) { ctx.save(); ctx.translate(0, -0.34); at(10, 0, 0, () => spr(IMG.towerFront, 0.646, 1, 5.1)); ctx.restore(); }
        if (V.opts.debug) {
          const sc = 1 / 900;
          arrow(f.bx, 0.06, f.move * sc, 0, RED, 0.05);
          arrow(p.L.hx, p.L.hy, f.fL * sc, 0, RED, 0.04); arrow(p.R.hx, p.R.hy - 0.05, f.fR * sc, 0, '#d4662a', 0.04);
          arrow(f.gx, g.GATE_H + 0.25, f.gv * 0.8, 0, '#2f6db5', 0.05);
          const bs = Math.sin(f.ta), bc = Math.cos(f.ta), bwx = p.wx - bs * g.BOW_UP + bc * g.BOW_FWD, bwy = p.wy + bc * g.BOW_UP + bs * g.BOW_FWD; circ(bwx, bwy, 0.2, null, 'rgba(201,162,39,0.9)', 0.02);
        }
      });
      if (V.opts.debug) {
        const P = R.params, gap = g.kingFront - (f.gx + g.GATE_W / 2);
        ctx.fillStyle = 'rgba(43,38,34,0.8)'; ctx.fillRect(36, 152, 470, 196);
        const L = ['門重 ' + P.gateMass.toFixed(0) + ' kg　門閂 ' + P.latchMass.toFixed(0) + ' kg', '地面摩擦 ' + P.mu.toFixed(2) + '　滑軌摩擦 ' + P.muRail.toFixed(2), '坡度 ' + (P.slope * 180 / Math.PI).toFixed(1) + '°　守衛 ' + (P.guardForce ? P.guardForce.toFixed(0) + ' N' : '無'),
          '門速 ' + f.gv.toFixed(2) + ' m/s　距君王 ' + gap.toFixed(2) + ' m', '推進 ' + Math.round(f.move) + ' N　手 ' + Math.round(f.fL) + ' / ' + Math.round(f.fR) + ' N'];
        L.forEach((s, i) => text(s, 54, 180 + i * 36, 24, PAPER, 'left', '500'));
      }
      if (!V.opts.clean) hud(f, t);
    };
    views[views.length - 1] = V;
    V.frameInfo = function (t) { return V.R ? frameAt(clamp(t, 0, V.duration)) : null; };
    return V;
  }
  G.YILI_VIEW = { create: View, validReplay: validReplay, W: W, H: H };
})(typeof self !== 'undefined' ? self : this);
