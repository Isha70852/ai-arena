// 以「理」服人 — 裁判引擎（物理＋規則＋計分＋回放）。Node 與瀏覽器共用同一份，不依賴任何套件。
// 物理：自寫的 2D 剛體（方塊碰撞、旋轉關節、關節馬達、摩擦），固定步長 1/60 秒、每步再切 4 小步。
// 所有隨機都來自種子；同關卡、同種子、同機器人 → 結果完全相同。
(function (G) {
  'use strict';

  // ============================ 規則參數（全部集中在這裡） ============================
  const CONFIG = {
    DT: 1 / 60, SUBSTEPS: 4, ITERS: 10, GRAVITY: 9.81,
    WORLD_W: 20, START_X: 4, GATE_X: 10,
    TIME_LIMIT: [0, 25, 30, 30],                 // 各關時限（秒），索引 = 關卡
    // --- 孔子 ---
    BASE_W: 0.6, BASE_H: 0.9, BASE_M: 70,
    TORSO_W: 0.4, TORSO_H: 1.1, TORSO_M: 50,
    ARM_W: 0.12, UPPER_L: 0.45, FORE_L: 0.45, ARM_SEG_M: 5,
    SHOULDER_UP: 0.85,                           // 肩膀在腰上方多高（沿軀幹）
    BOW_FWD: 0.40, BOW_UP: 0.80,                 // 作揖點：軀幹前方 0.40、腰上方 0.80
    MOVE_MAX: 3000, MOVE_SLEW: 2500, WAIST_MAX: 1500, SHOULDER_VEL: 6, ELBOW_VEL: 8,
    SHOULDER_TORQUE: 400, ELBOW_TORQUE: 300,     // 手臂馬達最大力矩（N·m）
    WAIST_LIMIT: Math.PI / 4, SHOULDER_MIN: -0.6, SHOULDER_MAX: 3.0, ELBOW_MIN: 0, ELBOW_MAX: 2.6,
    WAIST_DAMP: 40,
    STAB_KP: 8000, STAB_KD: 900, STAB_MAX: 250, TIP_MARGIN: 0.9,   // 底盤自動平衡：最多提供 250 N·m 的扶正力矩
    ROLL_FRICTION: 0.03,                         // 底盤直立時的滾動阻力係數
    GRIP_RANGE: 0.12, GRIP_MAX: 1200, GRIP_SETTLE: 0.15, GRIP_COOLDOWN: 0.3,
    FALL_ANGLE: 1.0,                             // 底盤傾斜超過 1 rad 視為倒地
    // --- 弟子 ---
    DISC_W: 0.4, DISC_H: 1.65, DISC_CROUCH_H: 1.1, DISC_M: 60, DISC_FORCE: 500, DISC_SPEED: 3,
    FOLLOW_GAP: [1.2, 1.7, 2.2], BRACE_FORCE: 300, BRACE_HEIGHT: 0.5, LIFT_FORCE: 400, LIFT_HOLD: 0.5, LIFT_REACH: 0.7,
    HURT_IMPULSE: 20, HURT_SCALE: 0.4, CRUSH_DAMAGE: 50, CRUSH_RANGE: 1.2,
    // --- 城門、門閂、守衛 ---
    GATE_W: 0.3, GATE_H: 3.5, LATCH_W: 0.5, LATCH_H: 0.24, LATCH_Y: 1.25, LATCH_UNLOCK: 0.35,
    // --- 君王 ---
    KING_W: 0.5, KING_H: 1.7, KING_M: 65, KING_X: [13.5, 16],
    KILL_IMPULSE: 15, KILL_SHIFT: 0.3, KILL_TILT: 0.35,
    AFTERMATH: 1.5,                              // 弒君或倒地後多模擬幾秒（給回放看）
    // --- 震懾與通關 ---
    ZONE: 3.0, FULL_GAP: 0.2, CHARGE_ZONE: 1.0, V_FULL: 2.0,   // 氣勢 = 城門在君王前 1 公尺內出現過的最高速度
    BOW_HAND_TOL: 0.2, BOW_ELBOW_MIN: 1.2, BOW_UPRIGHT: 10 * Math.PI / 180, BOW_STILL: 0.1, BOW_GATE_STILL: 0.05, BOW_HOLD: 1.0,
    TILT_LIMIT: 15 * Math.PI / 180,
    // --- 計分 ---
    PTS_UNLOCK: 50, PTS_ZONE: 50, PTS_CLEAR: 100,
    PTS_AWE_NEAR: 210, PTS_AWE_MOMENTUM: 140,
    PTS_ETIQUETTE: 200, ETIQUETTE_LOSS_PER_SEC: 40, ETIQUETTE_TOUCH_EXTRA: 60, ETIQUETTE_MIN: -200,   // 失儀每秒 -40；其中身體碰門的秒數再加扣 60（合計每秒 -100）；最低 -200
    PTS_BENEVOLENCE: 150, BENEVOLENCE_MIN: -100,
    PTS_EFFICIENCY: 100,
    UNCLEARED_AWE: 0.5,                          // 沒通關時，震懾分只算一半，禮儀、仁德、效率不給（仁德的扣分照扣）
    // --- 執行限制 ---
    INIT_LIMIT_MS: 1000, HARD_LIMIT_MS: 100, TIME_BANK_MS: 3000, MAX_FAULTS: 5,
    REPLAY_EVERY: 2,                             // 回放每 2 步存一格（30 fps）
  };
  const LEVELS = { 1: '初試啼聲：木門與門閂', 2: '列國守軍：動態對抗', 3: '周遊列國：未知的坡' };
  const CMDS = ['FOLLOW', 'BRACE', 'LIFT'];

  // ============================ 種子亂數 ============================
  function hashSeed(str) {
    str = String(str); let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  }
  function mulberry32(a) {
    return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // 每一局的隱藏參數（機器人看不到，回放裡會公開）
  function makeParams(level, seed, cfg) {
    const r = mulberry32(hashSeed('yili/' + level + '/' + seed)), U = (a, b) => a + (b - a) * r();
    const p = { level: level, mu: U(0.5, 0.9), kingX: U(cfg.KING_X[0], cfg.KING_X[1]), muRail: U(0.14, 0.24), slope: 0, guardForce: 0, guardDist: 0 };
    if (level === 1) { p.gateMass = U(150, 300); p.latchMass = U(30, 60); }
    else if (level === 2) { p.gateMass = U(200, 400); p.latchMass = U(40, 80); p.guardForce = U(400, 900); p.guardDist = U(0.3, 1.0); }
    else {
      p.gateMass = U(250, 500); p.latchMass = U(40, 80);
      const mag = U(2, 6) * Math.PI / 180; p.slope = r() < 0.5 ? mag : -mag;       // 正 = 往君王方向是上坡
      const g = r() < 0.6; const f = U(300, 800), d = U(0.3, 1.0); if (g) { p.guardForce = f; p.guardDist = d; }
    }
    // 保證推得動：(1) 孔子的抓地力加上三名弟子全力幫推，至少是所需推力的 1.33 倍；
    // (2) 站直、手在 1 m 高、弟子幫推時，不被掀翻所能出的力至少是所需推力的 1.4 倍
    const Gv = cfg.GRAVITY, cs = Math.cos(p.slope), sn = Math.sin(p.slope), cm = cfg.BASE_M + cfg.TORSO_M + 4 * cfg.ARM_SEG_M;
    const avail = p.mu * cm * Gv * cs - cm * Gv * sn + 3 * cfg.BRACE_FORCE;
    const tipCap = (cfg.STAB_MAX + cm * Gv * cs * cfg.BASE_W / 2 + 3 * cfg.BRACE_FORCE * cfg.BRACE_HEIGHT) / 1.0;
    for (let i = 0; i < 40; i++) {
      const need = p.gateMass * Gv * (p.muRail * cs + sn) + p.guardForce;
      if (need <= 0.75 * avail && need <= cfg.TIP_MARGIN * tipCap) break;
      p.gateMass *= 0.93; p.guardForce *= 0.93;
    }
    return p;
  }

  // ============================ 物理：剛體 ============================
  const CAT = { GROUND: 1, BASE: 2, TORSO: 4, ARM: 8, GATE: 16, LATCH: 32, KING: 64, DISC: 128 };
  const MASK = {};
  MASK[CAT.GROUND] = CAT.BASE | CAT.TORSO | CAT.ARM | CAT.LATCH | CAT.KING;
  MASK[CAT.BASE] = CAT.GROUND | CAT.GATE | CAT.KING;
  MASK[CAT.TORSO] = CAT.GROUND | CAT.GATE | CAT.KING;
  MASK[CAT.ARM] = CAT.GROUND | CAT.GATE | CAT.KING;
  MASK[CAT.GATE] = CAT.BASE | CAT.TORSO | CAT.ARM | CAT.LATCH | CAT.KING | CAT.DISC;
  MASK[CAT.LATCH] = CAT.GROUND | CAT.GATE | CAT.KING | CAT.DISC;
  MASK[CAT.KING] = CAT.GROUND | CAT.BASE | CAT.TORSO | CAT.ARM | CAT.GATE | CAT.LATCH | CAT.DISC;
  MASK[CAT.DISC] = CAT.GATE | CAT.LATCH | CAT.KING;

  function makeBody(W, o) {
    const b = { id: W.bodies.length, name: o.name, cat: o.cat, x: o.x, y: o.y, a: o.a || 0, vx: 0, vy: 0, w: 0, hw: o.w / 2, hh: o.h / 2,
      m: o.m || 0, imx: 0, imy: 0, iI: 0, fx: 0, fy: 0, tq: 0, fric: o.fric === undefined ? 0.5 : o.fric, grip: null };
    if (o.m) { b.imx = b.imy = 1 / o.m; b.I = o.m * (o.w * o.w + o.h * o.h) / 12; b.iI = 1 / b.I; }
    W.bodies.push(b); return b;
  }
  function makeWorld(gx, gy, cfg) { return { bodies: [], joints: [], pairs: [], contacts: [], cache: new Map(), gx: gx, gy: gy, iters: cfg.ITERS, unary: [] }; }
  function buildPairs(W) {
    W.pairs = [];
    for (let i = 0; i < W.bodies.length; i++) for (let j = i + 1; j < W.bodies.length; j++) {
      const A = W.bodies[i], B = W.bodies[j];
      if ((MASK[A.cat] & B.cat) && (A.imx || A.imy || A.iI || B.imx || B.imy || B.iI)) W.pairs.push([A, B]);
    }
  }

  // 方塊對方塊：分離軸找最淺的面，再把對面那條邊裁進來，最多兩個接觸點。法線由 A 指向 B。
  const cp1 = [0, 0, 0, 0], cp2 = [0, 0, 0, 0], inc = [0, 0, 0, 0];
  function incidentEdge(h_x, h_y, px, py, c, s, nx, ny) {
    const lx = -(c * nx + s * ny), ly = -(-s * nx + c * ny);          // 法線轉到該方塊的座標系再取反
    let ax, ay, bx, by;
    if (Math.abs(lx) > Math.abs(ly)) { if (lx > 0) { ax = h_x; ay = -h_y; bx = h_x; by = h_y; } else { ax = -h_x; ay = h_y; bx = -h_x; by = -h_y; } }
    else if (ly > 0) { ax = h_x; ay = h_y; bx = -h_x; by = h_y; } else { ax = -h_x; ay = -h_y; bx = h_x; by = -h_y; }
    inc[0] = px + c * ax - s * ay; inc[1] = py + s * ax + c * ay; inc[2] = px + c * bx - s * by; inc[3] = py + s * bx + c * by;
  }
  function clip(out, v, nx, ny, off) {
    const d0 = nx * v[0] + ny * v[1] - off, d1 = nx * v[2] + ny * v[3] - off; let n = 0;
    if (d0 <= 0) { out[n * 2] = v[0]; out[n * 2 + 1] = v[1]; n++; }
    if (d1 <= 0) { out[n * 2] = v[2]; out[n * 2 + 1] = v[3]; n++; }
    if (d0 * d1 < 0) { const t = d0 / (d0 - d1); out[n * 2] = v[0] + t * (v[2] - v[0]); out[n * 2 + 1] = v[1] + t * (v[3] - v[1]); n++; }
    return n;
  }
  function collide(A, B, out) {
    const cA = Math.cos(A.a), sA = Math.sin(A.a), cB = Math.cos(B.a), sB = Math.sin(B.a);
    const dx = B.x - A.x, dy = B.y - A.y;
    const dAx = cA * dx + sA * dy, dAy = -sA * dx + cA * dy, dBx = cB * dx + sB * dy, dBy = -sB * dx + cB * dy;
    const c11 = Math.abs(cA * cB + sA * sB), c12 = Math.abs(-cA * sB + sA * cB), c21 = Math.abs(-sA * cB + cA * sB), c22 = Math.abs(sA * sB + cA * cB);
    const fAx = Math.abs(dAx) - A.hw - (c11 * B.hw + c12 * B.hh), fAy = Math.abs(dAy) - A.hh - (c21 * B.hw + c22 * B.hh);
    if (fAx > 0 || fAy > 0) return 0;
    const fBx = Math.abs(dBx) - (c11 * A.hw + c21 * A.hh) - B.hw, fBy = Math.abs(dBy) - (c12 * A.hw + c22 * A.hh) - B.hh;
    if (fBx > 0 || fBy > 0) return 0;
    let axis = 0, sep = fAx, nx = dAx > 0 ? cA : -cA, ny = dAx > 0 ? sA : -sA;
    if (fAy > 0.95 * sep + 0.01 * A.hh) { axis = 1; sep = fAy; nx = dAy > 0 ? -sA : sA; ny = dAy > 0 ? cA : -cA; }
    if (fBx > 0.95 * sep + 0.01 * B.hw) { axis = 2; sep = fBx; nx = dBx > 0 ? cB : -cB; ny = dBx > 0 ? sB : -sB; }
    if (fBy > 0.95 * sep + 0.01 * B.hh) { axis = 3; sep = fBy; nx = dBy > 0 ? -sB : sB; ny = dBy > 0 ? cB : -cB; }
    let fnx, fny, front, snx, sny, negS, posS;
    if (axis === 0) { fnx = nx; fny = ny; front = A.x * fnx + A.y * fny + A.hw; snx = -sA; sny = cA; const s = A.x * snx + A.y * sny; negS = -s + A.hh; posS = s + A.hh; incidentEdge(B.hw, B.hh, B.x, B.y, cB, sB, fnx, fny); }
    else if (axis === 1) { fnx = nx; fny = ny; front = A.x * fnx + A.y * fny + A.hh; snx = cA; sny = sA; const s = A.x * snx + A.y * sny; negS = -s + A.hw; posS = s + A.hw; incidentEdge(B.hw, B.hh, B.x, B.y, cB, sB, fnx, fny); }
    else if (axis === 2) { fnx = -nx; fny = -ny; front = B.x * fnx + B.y * fny + B.hw; snx = -sB; sny = cB; const s = B.x * snx + B.y * sny; negS = -s + B.hh; posS = s + B.hh; incidentEdge(A.hw, A.hh, A.x, A.y, cA, sA, fnx, fny); }
    else { fnx = -nx; fny = -ny; front = B.x * fnx + B.y * fny + B.hh; snx = cB; sny = sB; const s = B.x * snx + B.y * sny; negS = -s + B.hw; posS = s + B.hw; incidentEdge(A.hw, A.hh, A.x, A.y, cA, sA, fnx, fny); }
    if (clip(cp1, inc, -snx, -sny, negS) < 2) return 0;
    if (clip(cp2, cp1, snx, sny, posS) < 2) return 0;
    let n = 0;
    for (let i = 0; i < 2; i++) {
      const s = fnx * cp2[i * 2] + fny * cp2[i * 2 + 1] - front;
      if (s <= 0) out.push({ A: A, B: B, nx: nx, ny: ny, px: cp2[i * 2] - s * fnx, py: cp2[i * 2 + 1] - s * fny, sep: s, key: (A.id * 64 + B.id) * 8 + axis * 2 + i, pn: 0, pt: 0, mu: A.fric * B.fric }), n++;
    }
    return n;
  }
  const extX = (b) => Math.abs(Math.cos(b.a)) * b.hw + Math.abs(Math.sin(b.a)) * b.hh;
  const extY = (b) => Math.abs(Math.sin(b.a)) * b.hw + Math.abs(Math.cos(b.a)) * b.hh;

  function makeJoint(W, A, B, lax, lay, lbx, lby, o) {
    o = o || {};
    const j = { A: A, B: B, lax: lax, lay: lay, lbx: lbx, lby: lby, lo: o.lo, hi: o.hi, limited: o.lo !== undefined, motor: !!o.motor, speed: 0, maxT: o.maxT || 0,
      px: 0, py: 0, mImp: 0, lImp: 0, on: true, force: 0 };
    W.joints.push(j); return j;
  }

  function stepWorld(W, h) {
    const Bs = W.bodies, inv = 1 / h, BETA = 0.2, SLOP = 0.005;
    for (let i = 0; i < Bs.length; i++) {
      const b = Bs[i];
      if (b.imx) b.vx += h * (W.gx + b.fx * b.imx);
      if (b.imy) b.vy += h * (W.gy + b.fy * b.imy);
      if (b.iI) b.w += h * b.tq * b.iI;
    }
    // 碰撞偵測
    const cs = [], old = W.cache, cache = new Map();
    for (let i = 0; i < W.pairs.length; i++) {
      const A = W.pairs[i][0], B = W.pairs[i][1];
      if (A.grip === B || B.grip === A || A.off || B.off) continue;
      if (Math.abs(A.x - B.x) > extX(A) + extX(B) || Math.abs(A.y - B.y) > extY(A) + extY(B)) continue;
      collide(A, B, cs);
    }
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i], A = c.A, B = c.B, o = old.get(c.key);
      c.r1x = c.px - A.x; c.r1y = c.py - A.y; c.r2x = c.px - B.x; c.r2y = c.py - B.y;
      const rn1 = c.r1x * c.ny - c.r1y * c.nx, rn2 = c.r2x * c.ny - c.r2y * c.nx;
      const kn = (A.imx + B.imx) * c.nx * c.nx + (A.imy + B.imy) * c.ny * c.ny + A.iI * rn1 * rn1 + B.iI * rn2 * rn2;
      c.mn = kn > 0 ? 1 / kn : 0;
      const tx = c.ny, ty = -c.nx, rt1 = c.r1x * ty - c.r1y * tx, rt2 = c.r2x * ty - c.r2y * tx;
      const kt = (A.imx + B.imx) * tx * tx + (A.imy + B.imy) * ty * ty + A.iI * rt1 * rt1 + B.iI * rt2 * rt2;
      c.mt = kt > 0 ? 1 / kt : 0;
      c.bias = -BETA * inv * Math.min(0, c.sep + SLOP);
      if (c.bias > 3) c.bias = 3;                                       // 推開重疊的速度上限，避免彈飛
      if (o) {
        c.pn = o[0]; c.pt = o[1];
        const Px = c.pn * c.nx + c.pt * tx, Py = c.pn * c.ny + c.pt * ty;
        A.vx -= A.imx * Px; A.vy -= A.imy * Py; A.w -= A.iI * (c.r1x * Py - c.r1y * Px);
        B.vx += B.imx * Px; B.vy += B.imy * Py; B.w += B.iI * (c.r2x * Py - c.r2y * Px);
      }
      cache.set(c.key, null);
    }
    // 關節準備
    for (let i = 0; i < W.joints.length; i++) {
      const j = W.joints[i]; if (!j.on) continue;
      const A = j.A, B = j.B, cA = Math.cos(A.a), sA = Math.sin(A.a), cB = Math.cos(B.a), sB = Math.sin(B.a);
      j.r1x = cA * j.lax - sA * j.lay; j.r1y = sA * j.lax + cA * j.lay; j.r2x = cB * j.lbx - sB * j.lby; j.r2y = sB * j.lbx + cB * j.lby;
      const k11 = A.imx + B.imx + A.iI * j.r1y * j.r1y + B.iI * j.r2y * j.r2y, k22 = A.imy + B.imy + A.iI * j.r1x * j.r1x + B.iI * j.r2x * j.r2x;
      const k12 = -A.iI * j.r1x * j.r1y - B.iI * j.r2x * j.r2y, det = k11 * k22 - k12 * k12, id = det !== 0 ? 1 / det : 0;
      j.m11 = k22 * id; j.m12 = -k12 * id; j.m22 = k11 * id;
      j.bx = -BETA * inv * (B.x + j.r2x - A.x - j.r1x); j.by = -BETA * inv * (B.y + j.r2y - A.y - j.r1y);
      const ia = A.iI + B.iI; j.ma = ia > 0 ? 1 / ia : 0;
      j.lim = 0;
      if (j.limited) { const ang = B.a - A.a; if (ang <= j.lo) { j.lim = -1; j.lb = BETA * inv * (j.lo - ang); } else if (ang >= j.hi) { j.lim = 1; j.lb = -BETA * inv * (ang - j.hi); } }
      if (!j.lim) j.lImp = 0;
      if (!j.motor) j.mImp = 0;
      const ai = j.mImp + j.lImp;
      A.vx -= A.imx * j.px; A.vy -= A.imy * j.py; A.w -= A.iI * (j.r1x * j.py - j.r1y * j.px) + A.iI * ai;
      B.vx += B.imx * j.px; B.vy += B.imy * j.py; B.w += B.iI * (j.r2x * j.py - j.r2y * j.px) + B.iI * ai;
    }
    for (let i = 0; i < W.unary.length; i++) W.unary[i].acc = 0;
    // 反覆求解
    for (let it = 0; it < W.iters; it++) {
      for (let i = 0; i < W.joints.length; i++) {
        const j = W.joints[i]; if (!j.on) continue;
        const A = j.A, B = j.B;
        if (j.motor && j.ma) {
          const max = j.maxT * h; let d = (j.speed - (B.w - A.w)) * j.ma; const o = j.mImp; j.mImp = Math.max(-max, Math.min(max, o + d)); d = j.mImp - o;
          A.w -= A.iI * d; B.w += B.iI * d;
        }
        if (j.lim && j.ma) {
          let d = (j.lb - (B.w - A.w)) * j.ma; const o = j.lImp; j.lImp = j.lim < 0 ? Math.max(0, o + d) : Math.min(0, o + d); d = j.lImp - o;
          A.w -= A.iI * d; B.w += B.iI * d;
        }
        const dvx = B.vx - B.w * j.r2y - A.vx + A.w * j.r1y, dvy = B.vy + B.w * j.r2x - A.vy - A.w * j.r1x;
        const ex = j.bx - dvx, ey = j.by - dvy, Px = j.m11 * ex + j.m12 * ey, Py = j.m12 * ex + j.m22 * ey;
        A.vx -= A.imx * Px; A.vy -= A.imy * Py; A.w -= A.iI * (j.r1x * Py - j.r1y * Px);
        B.vx += B.imx * Px; B.vy += B.imy * Py; B.w += B.iI * (j.r2x * Py - j.r2y * Px);
        j.px += Px; j.py += Py;
      }
      for (let i = 0; i < W.unary.length; i++) W.unary[i].solve(h);
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i], A = c.A, B = c.B, nx = c.nx, ny = c.ny;
        let dvx = B.vx - B.w * c.r2y - A.vx + A.w * c.r1y, dvy = B.vy + B.w * c.r2x - A.vy - A.w * c.r1x;
        let d = c.mn * (-(dvx * nx + dvy * ny) + c.bias); const o = c.pn; c.pn = Math.max(o + d, 0); d = c.pn - o;
        let Px = d * nx, Py = d * ny;
        A.vx -= A.imx * Px; A.vy -= A.imy * Py; A.w -= A.iI * (c.r1x * Py - c.r1y * Px);
        B.vx += B.imx * Px; B.vy += B.imy * Py; B.w += B.iI * (c.r2x * Py - c.r2y * Px);
        const tx = ny, ty = -nx;
        dvx = B.vx - B.w * c.r2y - A.vx + A.w * c.r1y; dvy = B.vy + B.w * c.r2x - A.vy - A.w * c.r1x;
        d = -c.mt * (dvx * tx + dvy * ty); const max = c.mu * c.pn, ot = c.pt; c.pt = Math.max(-max, Math.min(max, ot + d)); d = c.pt - ot;
        Px = d * tx; Py = d * ty;
        A.vx -= A.imx * Px; A.vy -= A.imy * Py; A.w -= A.iI * (c.r1x * Py - c.r1y * Px);
        B.vx += B.imx * Px; B.vy += B.imy * Py; B.w += B.iI * (c.r2x * Py - c.r2y * Px);
      }
    }
    for (let i = 0; i < cs.length; i++) cache.set(cs[i].key, [cs[i].pn, cs[i].pt]);
    for (let i = 0; i < W.joints.length; i++) { const j = W.joints[i]; if (j.on) j.force = Math.sqrt(j.px * j.px + j.py * j.py) * inv; }
    W.cache = cache; W.contacts = cs;
    for (let i = 0; i < Bs.length; i++) { const b = Bs[i]; b.x += h * b.vx; b.y += h * b.vy; b.a += h * b.w; b.fx = b.fy = b.tq = 0; }
  }

  // ============================ 遊戲 ============================
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const num = (v) => (typeof v === 'number' && isFinite(v) ? v : NaN);
  const ZERO_ACTION = () => ({ moveForce: 0, waistTorque: 0, leftShoulder: 0, leftElbow: 0, rightShoulder: 0, rightElbow: 0, gripLeft: false, gripRight: false, discipleCmd: ['FOLLOW', 'FOLLOW', 'FOLLOW'] });

  function newGame(level, seed, cfgOverride) {
    const cfg = cfgOverride ? Object.assign({}, CONFIG, cfgOverride) : CONFIG;
    level = +level; if (!(level >= 1 && level <= 3)) throw new Error('關卡只能是 1、2、3');
    const P = makeParams(level, seed, cfg), Gv = cfg.GRAVITY;
    const W = makeWorld(-Gv * Math.sin(P.slope), -Gv * Math.cos(P.slope), cfg);
    const g = { cfg: cfg, level: level, seed: String(seed), P: P, W: W, t: 0, frame: 0, timeLimit: cfg.TIME_LIMIT[level], done: false, events: [], frames: [] };
    const ground = makeBody(W, { name: 'ground', cat: CAT.GROUND, x: cfg.WORLD_W / 2, y: -1, w: cfg.WORLD_W + 20, h: 2, fric: 1 });
    const bx = cfg.START_X;
    g.base = makeBody(W, { name: 'base', cat: CAT.BASE, x: bx, y: cfg.BASE_H / 2, w: cfg.BASE_W, h: cfg.BASE_H, m: cfg.BASE_M, fric: cfg.ROLL_FRICTION });
    g.torso = makeBody(W, { name: 'torso', cat: CAT.TORSO, x: bx, y: cfg.BASE_H + cfg.TORSO_H / 2, w: cfg.TORSO_W, h: cfg.TORSO_H, m: cfg.TORSO_M, fric: 0.6 });
    const shY = cfg.BASE_H + cfg.SHOULDER_UP, shL = cfg.SHOULDER_UP - cfg.TORSO_H / 2;
    g.arms = [];
    for (let s = 0; s < 2; s++) {
      const up = makeBody(W, { name: 'upper' + s, cat: CAT.ARM, x: bx, y: shY - cfg.UPPER_L / 2, w: cfg.ARM_W, h: cfg.UPPER_L, m: cfg.ARM_SEG_M, fric: 0.8 });
      const fo = makeBody(W, { name: 'fore' + s, cat: CAT.ARM, x: bx, y: shY - cfg.UPPER_L - cfg.FORE_L / 2, w: cfg.ARM_W, h: cfg.FORE_L, m: cfg.ARM_SEG_M, fric: 0.8 });
      g.arms.push({ upper: up, fore: fo, grip: null, gripJoint: null, cool: 0, force: 0 });
    }
    g.discs = [];
    for (let i = 0; i < 3; i++) {
      const d = makeBody(W, { name: 'disc' + i, cat: CAT.DISC, x: bx - cfg.FOLLOW_GAP[i], y: cfg.DISC_H / 2, w: cfg.DISC_W, h: cfg.DISC_H, m: cfg.DISC_M, fric: 0.4 });
      d.imy = 0; d.iI = 0; g.discs.push({ body: d, cmd: 'FOLLOW', damage: 0, bracing: false, lifting: false, hit: 0 });
    }
    g.gate = makeBody(W, { name: 'gate', cat: CAT.GATE, x: cfg.GATE_X, y: cfg.GATE_H / 2, w: cfg.GATE_W, h: cfg.GATE_H, m: P.gateMass, fric: 0.5 });
    g.gate.imy = 0; g.gate.iI = 0; g.gateIm = g.gate.imx; g.gate.imx = 0;                      // 門閂沒抬起來之前門不會動
    g.latchRestY = cfg.LATCH_Y;
    g.latch = makeBody(W, { name: 'latch', cat: CAT.LATCH, x: cfg.GATE_X - cfg.GATE_W / 2 - cfg.LATCH_W / 2, y: cfg.LATCH_Y, w: cfg.LATCH_W, h: cfg.LATCH_H, m: P.latchMass, fric: 0.6 });
    g.latchIm = g.latch.imx; g.latchII = g.latch.iI; g.latch.imx = 0; g.latch.iI = 0;
    g.king = makeBody(W, { name: 'king', cat: CAT.KING, x: P.kingX, y: cfg.KING_H / 2, w: cfg.KING_W, h: cfg.KING_H, m: cfg.KING_M, fric: 0.8 });
    g.kingFront = P.kingX - cfg.KING_W / 2;
    makeBody(W, { name: 'wallL', cat: CAT.GROUND, x: -1, y: 3, w: 2, h: 10, fric: 0.3 });
    makeBody(W, { name: 'wallR', cat: CAT.GROUND, x: cfg.WORLD_W + 1, y: 3, w: 2, h: 10, fric: 0.3 });
    g.ground = ground;
    buildPairs(W);
    // 牆也要擋住城門與弟子（地面類別不和它們碰撞，另外補上）
    for (const wall of W.bodies.filter(b => b.name === 'wallL' || b.name === 'wallR')) for (const b of [g.gate].concat(g.discs.map(d => d.body))) W.pairs.push([wall, b]);
    W.pairs = W.pairs.filter(p => !(p[0] === ground && (p[1] === g.gate)));
    // 關節
    g.waist = makeJoint(W, g.base, g.torso, 0, cfg.BASE_H / 2, 0, -cfg.TORSO_H / 2, { lo: -cfg.WAIST_LIMIT, hi: cfg.WAIST_LIMIT });
    for (const arm of g.arms) {
      arm.shoulder = makeJoint(W, g.torso, arm.upper, 0, shL, 0, cfg.UPPER_L / 2, { lo: cfg.SHOULDER_MIN, hi: cfg.SHOULDER_MAX, motor: true, maxT: cfg.SHOULDER_TORQUE });
      arm.elbow = makeJoint(W, arm.upper, arm.fore, 0, -cfg.UPPER_L / 2, 0, cfg.FORE_L / 2, { lo: cfg.ELBOW_MIN, hi: cfg.ELBOW_MAX, motor: true, maxT: cfg.ELBOW_TORQUE });
    }
    // 單邊約束：滑軌摩擦、門框擋塊、門閂托架
    const gate = g.gate, latch = g.latch, gN = Gv * Math.cos(P.slope);
    W.unary.push({ acc: 0, solve(h) { if (!gate.imx) return; const m = 1 / gate.imx, max = P.muRail * m * gN * h; let d = -gate.vx * m; const o = this.acc; this.acc = clamp(o + d, -max, max); gate.vx += (this.acc - o) * gate.imx; } });
    W.unary.push({ acc: 0, solve() { if (!gate.imx || gate.x > cfg.GATE_X + 1e-4) return; const m = 1 / gate.imx, o = this.acc; this.acc = Math.max(0, o - gate.vx * m); gate.vx += (this.acc - o) * gate.imx; } });
    W.unary.push({ acc: 0, solve() { if (g.unlocked || latch.y > g.latchRestY + 1e-4) return; const m = 1 / latch.imy, o = this.acc; this.acc = Math.max(0, o - latch.vy * m); latch.vy += (this.acc - o) * latch.imy; } });
    Object.assign(g, { unlocked: false, inZone: false, guardsHolding: P.guardForce > 0, guardsReleasedAt: null, kingAlive: true, kingCause: null, fallen: false, cleared: false, endAt: null,
      tiltSec: 0, touchSec: 0, rudeSec: 0, bowHeld: 0, vPeak: 0, baseN: (cfg.BASE_M + cfg.TORSO_M + 4 * cfg.ARM_SEG_M) * gN, act: ZERO_ACTION(), badActions: 0, clearTime: null, bow: {}, kingImp: 0, peakHand: 0, moveApplied: 0 });
    recordFrame(g);
    return g;
  }

  // 機器人拿得到的公開資訊（不含門重、摩擦、守衛）
  function publicInfo(g) {
    const c = g.cfg;
    return { level: g.level, levelName: LEVELS[g.level], timeLimit: g.timeLimit, dt: c.DT, slope: g.P.slope, worldWidth: c.WORLD_W,
      gate: { x: c.GATE_X, backX: c.GATE_X - c.GATE_W / 2, frontX: c.GATE_X + c.GATE_W / 2, height: c.GATE_H },
      latch: { x: g.latch.x, y: g.latchRestY, width: c.LATCH_W, height: c.LATCH_H, unlockLift: c.LATCH_UNLOCK },
      king: { x: g.P.kingX, frontX: g.kingFront }, config: publicConfig(c) };
  }
  function publicConfig(c) { const o = {}; for (const k in c) o[k] = Array.isArray(c[k]) ? c[k].slice() : c[k]; return o; }

  const armHand = (g, arm) => { const f = arm.fore, hl = g.cfg.FORE_L / 2; return [f.x + Math.sin(f.a) * hl, f.y - Math.cos(f.a) * hl]; };
  function handVel(g, arm) { const f = arm.fore, hl = g.cfg.FORE_L / 2, rx = Math.sin(f.a) * hl, ry = -Math.cos(f.a) * hl; return [f.vx - f.w * ry, f.vy + f.w * rx]; }
  function bowPoint(g) { const t = g.torso, c = g.cfg, lx = c.BOW_FWD, ly = c.BOW_UP - c.TORSO_H / 2, cs = Math.cos(t.a), sn = Math.sin(t.a); return [t.x + cs * lx - sn * ly, t.y + sn * lx + cs * ly]; }
  const r3 = (v) => Math.round(v * 1000) / 1000;

  function gapOf(g) { return g.kingFront - (g.gate.x + g.cfg.GATE_W / 2); }
  const etqOf = (g) => Math.max(g.cfg.ETIQUETTE_MIN, g.cfg.PTS_ETIQUETTE - g.cfg.ETIQUETTE_LOSS_PER_SEC * g.rudeSec - g.cfg.ETIQUETTE_TOUCH_EXTRA * g.touchSec);
  function aweOf(g) {
    const c = g.cfg, near = clamp((c.ZONE - gapOf(g)) / (c.ZONE - c.FULL_GAP), 0, 1), mom = clamp(g.vPeak / c.V_FULL, 0, 1);
    return { near: near, momentum: mom, points: near * (c.PTS_AWE_NEAR + c.PTS_AWE_MOMENTUM * mom) };
  }

  // 機器人每一步看到的狀態。角度一律「往前（朝君王）為正」，單位 rad。
  function observe(g) {
    const c = g.cfg, b = g.base, t = g.torso, bp = bowPoint(g), awe = aweOf(g);
    const sh = [t.x - Math.sin(t.a) * (c.SHOULDER_UP - c.TORSO_H / 2), t.y + Math.cos(t.a) * (c.SHOULDER_UP - c.TORSO_H / 2)];
    const hand = (arm) => { const p = armHand(g, arm), v = handVel(g, arm); return { x: r3(p[0]), y: r3(p[1]), vx: r3(v[0]), vy: r3(v[1]), gripping: arm.grip ? arm.grip.name : null, force: Math.round(arm.force) }; };
    return {
      time: r3(g.t), timeLeft: r3(g.timeLimit - g.t),
      confucius: {
        x: r3(b.x), y: r3(b.y), vx: r3(b.vx), vy: r3(b.vy), tilt: r3(-b.a), tiltVel: r3(-b.w),
        torsoLean: r3(-t.a), torsoLeanVel: r3(-t.w), waist: r3(-(t.a - b.a)), waistVel: r3(-(t.w - b.w)),
        leftShoulder: r3(g.arms[0].upper.a - t.a), leftElbow: r3(g.arms[0].fore.a - g.arms[0].upper.a),
        rightShoulder: r3(g.arms[1].upper.a - t.a), rightElbow: r3(g.arms[1].fore.a - g.arms[1].upper.a),
        shoulder: { x: r3(sh[0]), y: r3(sh[1]) }, bowPoint: { x: r3(bp[0]), y: r3(bp[1]) },
        hands: { left: hand(g.arms[0]), right: hand(g.arms[1]) }, fallen: g.fallen, drive: Math.round(g.moveApplied),
      },
      disciples: g.discs.map((d, i) => ({ id: i, x: r3(d.body.x), vx: r3(d.body.vx), height: r3(d.body.hh * 2), cmd: d.cmd, bracing: d.bracing, lifting: d.lifting, damage: r3(d.damage) })),
      gate: { x: r3(g.gate.x), backX: r3(g.gate.x - c.GATE_W / 2), frontX: r3(g.gate.x + c.GATE_W / 2), vx: r3(g.gate.vx), travel: r3(g.gate.x - c.GATE_X), unlocked: g.unlocked, inZone: g.inZone },
      latch: { x: r3(g.latch.x), y: r3(g.latch.y), vx: r3(g.latch.vx), vy: r3(g.latch.vy), angle: r3(g.latch.a), lift: r3(g.latch.y - g.latchRestY), free: g.unlocked },
      king: { x: r3(g.king.x), frontX: r3(g.kingFront), gap: r3(gapOf(g)), awe: r3(100 * awe.points / (c.PTS_AWE_NEAR + c.PTS_AWE_MOMENTUM)), alive: g.kingAlive },
      bow: Object.assign({ held: r3(g.bowHeld), need: c.BOW_HOLD }, g.bow),
      score: { rudeSeconds: r3(g.rudeSec), tiltSeconds: r3(g.tiltSec), touchSeconds: r3(g.touchSec), tilting: !!g.tiltBad, bodyTouching: !!g.bodyTouch, damage: r3(g.discs.reduce((s, d) => s + d.damage, 0)), peakSpeed: r3(g.vPeak) },
    };
  }

  function sanitize(g, a) {
    const c = g.cfg, out = ZERO_ACTION(); let bad = false;
    if (!a || typeof a !== 'object') { g.badActions++; return out; }
    const f = (k, lim) => { if (a[k] === undefined) return 0; const v = num(a[k]); if (v !== v) { bad = true; return 0; } return clamp(v, -lim, lim); };
    out.moveForce = f('moveForce', c.MOVE_MAX); out.waistTorque = f('waistTorque', c.WAIST_MAX);
    out.leftShoulder = f('leftShoulder', c.SHOULDER_VEL); out.leftElbow = f('leftElbow', c.ELBOW_VEL);
    out.rightShoulder = f('rightShoulder', c.SHOULDER_VEL); out.rightElbow = f('rightElbow', c.ELBOW_VEL);
    out.gripLeft = a.gripLeft === true; out.gripRight = a.gripRight === true;
    const dc = a.discipleCmd;
    if (typeof dc === 'string') { if (CMDS.indexOf(dc) >= 0) out.discipleCmd = [dc, dc, dc]; else bad = true; }
    else if (Array.isArray(dc)) for (let i = 0; i < 3; i++) { if (CMDS.indexOf(dc[i]) >= 0) out.discipleCmd[i] = dc[i]; else if (dc[i] !== undefined) bad = true; }
    else if (dc !== undefined) bad = true;
    if (bad) g.badActions++;
    return out;
  }

  function ev(g, type, o) { g.events.push(Object.assign({ t: r3(g.t), type: type }, o || {})); }

  function pointBoxDist(b, px, py) {                       // 回傳 [距離, 方塊內最近點的本地座標 x, y]
    const cs = Math.cos(b.a), sn = Math.sin(b.a), dx = px - b.x, dy = py - b.y, lx = cs * dx + sn * dy, ly = -sn * dx + cs * dy;
    const qx = clamp(lx, -b.hw, b.hw), qy = clamp(ly, -b.hh, b.hh);
    return [Math.hypot(lx - qx, ly - qy), qx, qy, lx, ly];
  }
  function updateGrip(g, arm, want) {
    const c = g.cfg, W = g.W;
    if (arm.cool > 0) arm.cool -= c.DT;
    if (arm.grip) arm.gripAge += c.DT;
    if (arm.grip && (!want || (arm.gripJoint.force > c.GRIP_MAX && arm.gripAge > c.GRIP_SETTLE))) {   // 剛抓上的瞬間不判定扯開
      if (want) { arm.cool = c.GRIP_COOLDOWN; ev(g, 'grip_break', { hand: g.arms.indexOf(arm) }); }
      W.joints.splice(W.joints.indexOf(arm.gripJoint), 1); arm.grip = null; arm.gripJoint = null; arm.upper.grip = arm.fore.grip = null;
    }
    if (want && !arm.grip && arm.cool <= 0) {
      const p = armHand(g, arm);
      for (const target of [g.latch, g.gate]) {
        const d = pointBoxDist(target, p[0], p[1]);
        if (d[0] <= c.GRIP_RANGE) {
          arm.grip = target; arm.gripAge = 0; arm.upper.grip = arm.fore.grip = target;
          arm.gripJoint = makeJoint(W, arm.fore, target, 0, -c.FORE_L / 2, d[3], d[4]);   // 抓在手當下的位置，不把手硬拉到表面
          break;
        }
      }
    }
  }

  // 推進一步（1/60 秒）。action 是機器人回傳的東西，會先檢查與截斷。
  function stepGame(g, action) {
    if (g.done) return;
    const c = g.cfg, W = g.W, P = g.P, h = c.DT / c.SUBSTEPS, base = g.base, torso = g.torso, gate = g.gate, latch = g.latch, king = g.king;
    const a = g.act = sanitize(g, action);
    const upright = Math.abs(base.a) < 0.5 && !g.fallen;
    base.fric = upright ? c.ROLL_FRICTION : P.mu;
    updateGrip(g, g.arms[0], a.gripLeft); updateGrip(g, g.arms[1], a.gripRight);
    g.arms[0].shoulder.speed = a.leftShoulder; g.arms[0].elbow.speed = a.leftElbow; g.arms[1].shoulder.speed = a.rightShoulder; g.arms[1].elbow.speed = a.rightElbow;
    // 弟子：決定目標位置與姿勢
    const gateBack = gate.x - c.GATE_W / 2;
    g.discs.forEach((d, i) => {
      d.cmd = a.discipleCmd[i];
      const b = d.body; let tx, th = c.DISC_H;
      if (d.cmd === 'BRACE') tx = base.x - c.BASE_W / 2 - c.DISC_W / 2 - 0.15 * i;
      else if (d.cmd === 'LIFT') { tx = latch.x - 0.04 * (i - 1); th = c.DISC_CROUCH_H; }
      else tx = base.x - c.FOLLOW_GAP[i];
      tx = clamp(tx, 0.3, gateBack - c.DISC_W / 2 - 0.02);
      // 頭頂上有門閂時不會硬站起來
      if (Math.abs(latch.x - b.x) < c.DISC_W / 2 + extX(latch) + 0.05 && latch.y - extY(latch) < c.DISC_H + 0.05 && latch.y > b.hh * 2) th = Math.min(th, Math.max(c.DISC_CROUCH_H, latch.y - extY(latch) - 0.03));
      d.tx = tx;
      const nh = clamp(th, b.hh * 2 - 2 * c.DT, b.hh * 2 + 2 * c.DT); b.hh = nh / 2; b.y = b.hh;
      d.bracing = d.cmd === 'BRACE' && Math.abs(b.x - tx) < 0.15 && upright;
      d.lifting = d.cmd === 'LIFT' && Math.abs(b.x - tx) < 0.2 && Math.abs(latch.x - b.x) < 0.9 && latch.y < g.latchRestY + c.LIFT_REACH && latch.y > c.DISC_CROUCH_H;
      d.hit = 0;
    });
    const nLift = g.discs.filter(d => d.lifting).length;
    // 推進力有反應時間：實際出力每秒最多變化 MOVE_SLEW
    g.drive = (g.drive || 0) + clamp(a.moveForce - (g.drive || 0), -c.MOVE_SLEW * c.DT, c.MOVE_SLEW * c.DT);
    let traction = P.mu * g.baseN, move = upright ? clamp(g.drive, -traction, traction) : 0;
    g.moveApplied = move;
    let bodyTouch = false, sumN = 0, kingImp = 0, kingBy = null, handImp = [0, 0];
    for (let s = 0; s < c.SUBSTEPS; s++) {
      // 底盤推進（作用在底盤底部）與自動平衡
      if (move) { const ry = -Math.cos(base.a) * c.BASE_H / 2; base.fx += move; base.tq += -ry * move; }
      if (upright) base.tq += clamp(-c.STAB_KP * base.a - c.STAB_KD * base.w, -c.STAB_MAX, c.STAB_MAX);
      const wt = -a.waistTorque - c.WAIST_DAMP * (torso.w - base.w); torso.tq += wt; base.tq -= wt;
      for (const d of g.discs) {
        const b = d.body, ex = d.tx - b.x, vt = (ex < 0 ? -1 : 1) * Math.min(c.DISC_SPEED, Math.sqrt(2 * 4 * Math.abs(ex)), Math.abs(ex) * 8);
        b.fx += clamp((vt - b.vx) * 600, -c.DISC_FORCE, c.DISC_FORCE) - b.m * W.gx;
        if (d.bracing) { const ly = c.BRACE_HEIGHT - c.BASE_H / 2, lx = -c.BASE_W / 2, cs = Math.cos(base.a), sn = Math.sin(base.a), ry = sn * lx + cs * ly; base.fx += c.BRACE_FORCE; base.tq += -ry * c.BRACE_FORCE; }
        if (d.lifting) {
          // 門閂還卡著時全力往上頂；脫出後只是「托住」：大約門閂的重量，三人平分
          if (!g.unlocked) latch.fy += clamp(5000 * (g.latchRestY + c.LIFT_HOLD - latch.y) - 500 * latch.vy, 0, c.LIFT_FORCE);
          else { latch.fy += clamp((latch.m * -W.gy + 1500 * (g.latchRestY + c.LIFT_HOLD - latch.y) - 400 * latch.vy) / nLift, 0, c.LIFT_FORCE); latch.fx += -300 * latch.vx; latch.tq += -40 * latch.a - 15 * latch.w; }
        }
      }
      if (g.guardsHolding && gate.imx) gate.fx -= P.guardForce;
      stepWorld(W, h);
      // 位置修正：門框、門閂托架
      if (gate.x < c.GATE_X) { gate.x = c.GATE_X; if (gate.vx < 0) gate.vx = 0; }
      if (!g.unlocked && latch.y < g.latchRestY) { latch.y = g.latchRestY; if (latch.vy < 0) latch.vy = 0; }
      for (let i = 0; i < W.contacts.length; i++) {
        const ct = W.contacts[i], A = ct.A, B = ct.B;
        if (A === g.ground && B === base) sumN += ct.pn;
        if (B === gate && (A === base || A === torso) && ct.pn > 0) bodyTouch = true;
        if ((A === king || B === king) && A.cat !== CAT.GROUND && B.cat !== CAT.GROUND) { kingImp += ct.pn; kingBy = (A === king ? B : A).name; }
        if (A.cat === CAT.DISC || B.cat === CAT.DISC) { const o = A.cat === CAT.DISC ? B : A, dd = g.discs[(A.cat === CAT.DISC ? A : B).name.slice(4) | 0]; if (o === latch || o === king) { dd.hit += ct.pn; dd.by = o.name; } }
        for (let k = 0; k < 2; k++) if (A === g.arms[k].fore || B === g.arms[k].fore) { const o = A === g.arms[k].fore ? B : A; if (o === gate) handImp[k] += ct.pn; }
      }
      for (let k = 0; k < 2; k++) if (g.arms[k].gripJoint) handImp[k] += g.arms[k].gripJoint.force * h;
      if (!g.unlocked && latch.y - g.latchRestY >= c.LATCH_UNLOCK) {
        g.unlocked = true; latch.imx = g.latchIm; latch.iI = g.latchII; gate.imx = g.gateIm;
        ev(g, 'unlock', { lifters: nLift, hands: g.arms.filter(x => x.grip === latch).length });
      }
      if (g.guardsHolding && gate.x - c.GATE_X >= P.guardDist) { g.guardsHolding = false; g.guardsReleasedAt = g.t; ev(g, 'guards_release', { x: r3(gate.x), force: Math.round(P.guardForce) }); }
    }
    g.t += c.DT; g.frame++;
    g.baseN = sumN / c.DT;
    g.arms[0].force = handImp[0] / c.DT; g.arms[1].force = handImp[1] / c.DT;
    g.peakHand = Math.max(g.peakHand, g.arms[0].force, g.arms[1].force);
    // --- 規則判定 ---
    const gap = gapOf(g);
    if (!g.inZone && g.unlocked && gap <= c.ZONE) { g.inZone = true; ev(g, 'zone'); }
    if (gap <= c.CHARGE_ZONE && gate.vx > g.vPeak) g.vPeak = gate.vx;
    for (let i = 0; i < 3; i++) {
      const d = g.discs[i];
      if (d.hit > c.HURT_IMPULSE) { const dmg = (d.hit - c.HURT_IMPULSE) * c.HURT_SCALE; d.damage += dmg; ev(g, 'hurt', { disciple: i, damage: r3(dmg), by: d.by }); }
    }
    if (g.kingAlive) {
      g.kingImp = kingImp;
      const shift = Math.abs(king.x - P.kingX), tilt = Math.abs(king.a);
      if (kingImp > c.KILL_IMPULSE || shift > c.KILL_SHIFT || tilt > c.KILL_TILT) {
        g.kingAlive = false; g.kingCause = { by: kingBy || 'gate', impulse: r3(kingImp), speed: r3(gate.vx) };
        ev(g, 'regicide', g.kingCause); g.endAt = g.t + c.AFTERMATH;
        // 分數已經歸零，之後只是給回放看的：君王被撞飛
        const hit = Math.max(Math.abs(gate.vx), 0.6); king.vy += 1.5 + 0.9 * hit; king.vx += 0.6 * hit; king.w -= 2.5 + 1.5 * hit;
      }
    }
    if (!g.fallen && (Math.abs(base.a) > c.FALL_ANGLE || torso.y < 0.55)) {
      g.fallen = true; ev(g, 'fallen', { tilt: r3(-base.a) });
      g.discs.forEach((d, i) => { if (Math.abs(d.body.x - base.x) < c.CRUSH_RANGE || Math.abs(d.body.x - torso.x) < c.CRUSH_RANGE) { d.damage += c.CRUSH_DAMAGE; ev(g, 'hurt', { disciple: i, damage: c.CRUSH_DAMAGE, by: 'confucius' }); } });
      if (g.endAt === null) g.endAt = g.t + c.AFTERMATH;
    }
    const tiltBad = Math.abs(torso.a) > c.TILT_LIMIT || Math.abs(base.a) > c.TILT_LIMIT;
    g.tiltBad = tiltBad; g.bodyTouch = bodyTouch;
    if (!g.cleared) { if (tiltBad) g.tiltSec += c.DT; if (bodyTouch) g.touchSec += c.DT; if (tiltBad || bodyTouch) g.rudeSec += c.DT; }
    // 作揖（禮成）判定
    const bp = bowPoint(g), hl = armHand(g, g.arms[0]), hr = armHand(g, g.arms[1]);
    const bow = g.bow = {
      gateOk: g.unlocked && g.inZone && Math.abs(gate.vx) < c.BOW_GATE_STILL,
      handsOk: !g.arms[0].grip && !g.arms[1].grip && Math.hypot(hl[0] - bp[0], hl[1] - bp[1]) <= c.BOW_HAND_TOL && Math.hypot(hr[0] - bp[0], hr[1] - bp[1]) <= c.BOW_HAND_TOL,
      elbowsOk: g.arms[0].fore.a - g.arms[0].upper.a >= c.BOW_ELBOW_MIN && g.arms[1].fore.a - g.arms[1].upper.a >= c.BOW_ELBOW_MIN,
      uprightOk: Math.abs(torso.a) <= c.BOW_UPRIGHT && Math.abs(base.a) <= c.BOW_UPRIGHT,
      stillOk: Math.abs(base.vx) < c.BOW_STILL,
    };
    if (g.kingAlive && !g.fallen && !g.cleared && bow.gateOk && bow.handsOk && bow.elbowsOk && bow.uprightOk && bow.stillOk) {
      if (g.bowHeld === 0) ev(g, 'bow_start');
      g.bowHeld += c.DT;
      if (g.bowHeld >= c.BOW_HOLD - 1e-9) { g.cleared = true; g.clearTime = g.t; ev(g, 'clear', { gap: r3(gap), peakSpeed: r3(g.vPeak) }); g.endAt = g.t + 0.5; g.frozen = scoreOf(g); }
    } else if (!g.cleared) g.bowHeld = 0;
    if (g.frame % c.REPLAY_EVERY === 0) recordFrame(g);
    if (!g.cleared && g.kingAlive && !g.fallen && g.t >= g.timeLimit - 1e-9) { ev(g, 'timeout'); g.done = true; }
    if (g.endAt !== null && g.t >= g.endAt - 1e-9) g.done = true;
    if (g.t >= g.timeLimit + c.AFTERMATH) g.done = true;
    if (g.done && g.frame % c.REPLAY_EVERY !== 0) recordFrame(g);
  }

  // ============================ 計分 ============================
  function scoreOf(g) {
    if (g.frozen) return g.frozen;
    const c = g.cfg, awe = aweOf(g), damage = g.discs.reduce((s, d) => s + d.damage, 0);
    const parts = { gate: 0, awe: 0, etiquette: 0, benevolence: 0, efficiency: 0 };
    const out = { cleared: g.cleared, kingAlive: g.kingAlive, fallen: g.fallen, unlocked: g.unlocked, inZone: g.inZone, time: r3(g.cleared ? g.clearTime : g.t),
      gap: r3(gapOf(g)), peakSpeed: r3(g.vPeak), rudeSeconds: r3(g.rudeSec), tiltSeconds: r3(g.tiltSec), touchSeconds: r3(g.touchSec), damage: r3(damage), near: r3(awe.near), momentum: r3(awe.momentum), parts: parts, total: 0, cause: g.kingCause };
    if (!g.kingAlive) return out;                                              // 弒君：整局 0 分
    parts.gate = (g.unlocked ? c.PTS_UNLOCK : 0) + (g.inZone ? c.PTS_ZONE : 0) + (g.cleared ? c.PTS_CLEAR : 0);
    if (g.cleared) {
      parts.awe = awe.points;
      parts.etiquette = etqOf(g);
      parts.benevolence = Math.max(c.BENEVOLENCE_MIN, c.PTS_BENEVOLENCE - damage);
      parts.efficiency = c.PTS_EFFICIENCY * Math.max(0, 1 - g.clearTime / g.timeLimit);
    } else {
      parts.awe = g.inZone ? awe.points * c.UNCLEARED_AWE : 0;
      parts.benevolence = -Math.min(damage, -c.BENEVOLENCE_MIN);
    }
    for (const k in parts) parts[k] = Math.round(parts[k] * 10) / 10;
    out.total = Math.max(0, Math.round((parts.gate + parts.awe + parts.etiquette + parts.benevolence + parts.efficiency) * 10) / 10);
    return out;
  }

  // ============================ 回放 ============================
  const FIELDS = ['bx', 'by', 'ba', 'ta', 'ul', 'fl', 'ur', 'fr', 'd0', 'd1', 'd2', 'h0', 'h1', 'h2', 'gx', 'lx', 'ly', 'la', 'kx', 'ky', 'ka', 'flags', 'cmds', 'move', 'fL', 'fR', 'awe', 'etq', 'ben', 'bow', 'gv', 'dm0', 'dm1', 'dm2', 'score'];
  const FLAG = { GRIP_L: 1, GRIP_R: 2, UNLOCKED: 4, GUARDS: 8, KING_DEAD: 16, FALLEN: 32, BOW_OK: 64, TILT_BAD: 128, IN_ZONE: 256, CLEARED: 512, GRIP_L_LATCH: 1024, GRIP_R_LATCH: 2048 };
  function recordFrame(g) {
    const m = (v) => Math.round(v * 1000), c = g.cfg, A = g.arms, D = g.discs, s = scoreOf(g);
    const flags = (A[0].grip ? 1 : 0) | (A[1].grip ? 2 : 0) | (g.unlocked ? 4 : 0) | (g.guardsHolding ? 8 : 0) | (g.kingAlive ? 0 : 16) | (g.fallen ? 32 : 0) | (g.bowHeld > 0 ? 64 : 0) | (g.tiltBad || g.bodyTouch ? 128 : 0) | (g.inZone ? 256 : 0) | (g.cleared ? 512 : 0)
      | (A[0].grip === g.latch ? 1024 : 0) | (A[1].grip === g.latch ? 2048 : 0);
    const awe = aweOf(g);
    g.frames.push([m(g.base.x), m(g.base.y), m(g.base.a), m(g.torso.a), m(A[0].upper.a), m(A[0].fore.a), m(A[1].upper.a), m(A[1].fore.a),
      m(D[0].body.x), m(D[1].body.x), m(D[2].body.x), m(D[0].body.hh * 2), m(D[1].body.hh * 2), m(D[2].body.hh * 2),
      m(g.gate.x), m(g.latch.x), m(g.latch.y), m(g.latch.a), m(g.king.x), m(g.king.y), m(g.king.a), flags,
      CMDS.indexOf(D[0].cmd) + 3 * CMDS.indexOf(D[1].cmd) + 9 * CMDS.indexOf(D[2].cmd), Math.round(g.moveApplied), Math.round(A[0].force), Math.round(A[1].force),
      Math.round(1000 * awe.points / (c.PTS_AWE_NEAR + c.PTS_AWE_MOMENTUM)), Math.round(etqOf(g)),
      Math.round(Math.max(c.BENEVOLENCE_MIN, c.PTS_BENEVOLENCE - D[0].damage - D[1].damage - D[2].damage)), Math.round(g.bowHeld * 100), m(g.gate.vx),
      Math.round(D[0].damage), Math.round(D[1].damage), Math.round(D[2].damage), Math.round(s.total)]);
  }
  function buildReplay(g, meta) {
    const c = g.cfg;
    return Object.assign({ format: 'yili-replay-1', level: g.level, levelName: LEVELS[g.level], seed: g.seed, timeLimit: g.timeLimit, fps: 1 / (c.DT * c.REPLAY_EVERY),
      params: { mu: r3(g.P.mu), muRail: r3(g.P.muRail), gateMass: r3(g.P.gateMass), latchMass: r3(g.P.latchMass), slope: r3(g.P.slope), kingX: r3(g.P.kingX), guardForce: r3(g.P.guardForce), guardDist: r3(g.P.guardDist) },
      geom: { BASE_W: c.BASE_W, BASE_H: c.BASE_H, TORSO_W: c.TORSO_W, TORSO_H: c.TORSO_H, ARM_W: c.ARM_W, UPPER_L: c.UPPER_L, FORE_L: c.FORE_L, SHOULDER_UP: c.SHOULDER_UP, BOW_FWD: c.BOW_FWD, BOW_UP: c.BOW_UP,
        DISC_W: c.DISC_W, GATE_X: c.GATE_X, GATE_W: c.GATE_W, GATE_H: c.GATE_H, LATCH_W: c.LATCH_W, LATCH_H: c.LATCH_H, KING_W: c.KING_W, KING_H: c.KING_H, WORLD_W: c.WORLD_W, ZONE: c.ZONE, FULL_GAP: c.FULL_GAP, kingFront: r3(g.kingFront) },
      fields: FIELDS, frames: g.frames, events: g.events, result: scoreOf(g) }, meta || {});
  }

  // ============================ 跑一局 ============================
  // bot = { init(info, rngSeed) → {ok, error}, step(state, budgetMs) → {action, ms, fault, error} }
  function newTiming() { return { calls: 0, totalMs: 0, maxMs: 0, bankUsedMs: 0, timeouts: 0, errors: 0, forced: false, lastError: null }; }
  function applyStep(g, tm, r) {                                               // 處理一次呼叫的結果；回傳要餵給引擎的動作
    const c = g.cfg;
    tm.calls++; tm.totalMs += r.ms; tm.bankUsedMs += r.ms; if (r.ms > tm.maxMs) tm.maxMs = r.ms;
    if (r.fault) { if (r.fault === 'timeout') tm.timeouts++; else tm.errors++; tm.lastError = r.error || r.fault; }
    if (tm.timeouts + tm.errors >= c.MAX_FAULTS || tm.bankUsedMs > c.TIME_BANK_MS) { if (!tm.forced) { tm.forced = true; ev(g, 'bot_forced', { reason: tm.bankUsedMs > c.TIME_BANK_MS ? '時間預算用完' : '錯誤過多' }); } }
    return r.fault || tm.forced ? {} : r.action;                         // 超時、出錯、被停用的那一步：不出力（不算「不合法的回傳」）
  }
  function finish(g, tm, meta) {
    const res = scoreOf(g);
    res.badActions = g.badActions; res.peakHandForce = Math.round(g.peakHand);
    const rep = buildReplay(g, meta); rep.result = res;
    rep.timing = { calls: tm.calls, avgMs: tm.calls ? tm.totalMs / tm.calls : 0, maxMs: tm.maxMs, bankUsedMs: tm.bankUsedMs, timeouts: tm.timeouts, errors: tm.errors, forced: tm.forced, lastError: tm.lastError };
    return rep;
  }
  function runGame(level, seed, bot, opts) {
    opts = opts || {};
    const g = newGame(level, seed, opts.config), tm = newTiming(), c = g.cfg;
    const init = bot.init(publicInfo(g), hashSeed('bot/' + level + '/' + seed));
    if (!init.ok) { tm.forced = true; tm.errors++; tm.lastError = init.error; ev(g, 'bot_forced', { reason: '初始化失敗：' + init.error }); }
    while (!g.done) {
      let act = {};
      if (!tm.forced && g.kingAlive && !g.cleared) act = applyStep(g, tm, bot.step(observe(g), Math.min(c.HARD_LIMIT_MS, c.TIME_BANK_MS - tm.bankUsedMs + 1)));
      else if (!g.kingAlive || g.cleared) act = g.act;
      stepGame(g, act);
    }
    return finish(g, tm, opts.meta);
  }
  async function runGameAsync(level, seed, bot, opts) {                        // 瀏覽器用：機器人在 Worker 裡，呼叫是非同步的
    opts = opts || {};
    const g = newGame(level, seed, opts.config), tm = newTiming(), c = g.cfg;
    const init = await bot.init(publicInfo(g), hashSeed('bot/' + level + '/' + seed));
    if (!init.ok) { tm.forced = true; tm.errors++; tm.lastError = init.error; ev(g, 'bot_forced', { reason: '初始化失敗：' + init.error }); }
    while (!g.done) {
      if (opts.cancelled && opts.cancelled()) return null;
      let act = {};
      if (!tm.forced && g.kingAlive && !g.cleared) act = applyStep(g, tm, await bot.step(observe(g), Math.min(c.HARD_LIMIT_MS, c.TIME_BANK_MS - tm.bankUsedMs + 1)));
      else if (!g.kingAlive || g.cleared) act = g.act;
      stepGame(g, act);
      if (opts.onProgress && g.frame % 30 === 0) opts.onProgress(g.t, g.timeLimit);
    }
    return finish(g, tm, opts.meta);
  }

  // 把選手的 ES Module 寫法（export default class …）轉成可以在沙盒裡執行的腳本
  function transformSource(src) {
    if (!/\bexport\s+default\b/.test(src)) throw new Error('找不到 export default');
    return String(src).replace(/\bexport\s+default\b/, 'globalThis.__Bot =');
  }

  const API = { CONFIG: CONFIG, LEVELS: LEVELS, CMDS: CMDS, FIELDS: FIELDS, FLAG: FLAG, hashSeed: hashSeed, mulberry32: mulberry32, makeParams: makeParams,
    newGame: newGame, publicInfo: publicInfo, observe: observe, stepGame: stepGame, scoreOf: scoreOf, buildReplay: buildReplay, runGame: runGame, runGameAsync: runGameAsync,
    transformSource: transformSource, ZERO_ACTION: ZERO_ACTION, _physics: { makeWorld: makeWorld, makeBody: makeBody, makeJoint: makeJoint, buildPairs: buildPairs, stepWorld: stepWorld, collide: collide, CAT: CAT } };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.YILI = API;
})(typeof self !== 'undefined' ? self : this);
