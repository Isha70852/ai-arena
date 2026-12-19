// 夜市攤販大戰 —— three.js 觀戰重播器
import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { OrbitControls } from './vendor/OrbitControls.js';

const $ = (id) => document.getElementById(id);
const PRODUCTS = ['tea', 'chicken', 'ribs'];
const PICON = { tea: '🧋', chicken: '🍗', ribs: '🍲' };
const CTYPES = ['student', 'tourist', 'local'];
const TEAM = ['紅', '藍'], TCLS = ['r', 'b'], TCOL = [0xff5d4f, 0x4cb7ff], TCSS = ['#ff5d4f', '#4cb7ff'];
const STALL_X = [-8.5, 8.5], STALL_Z = -3.2, SLOT_DX = [-3.3, 0, 3.3];
const CARTS = [
  { tea: '3c47416b', chicken: '495dc2aa', ribs: '0cd437a2' },
  { tea: 'a105e13c', chicken: '7d735f05', ribs: 'd637d794' },
];
const DECOR = ['b89c53d3', '214a0a0b', '3b72ab64', 'ee189caa', 'a734ab2c', '792d49e5', 'b07a627f', '846a4ec4', '603c17b7', 'c23f939f', '0df77b7a', 'f0a846a3'];
const T_INTRO = -14, T_END = 100, T_CARD = 106, T_NEXT = 122;
const TPS = 5; // 1× 速度下每秒幾個 tick

// ------------------------------------------------------------------ 場景
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0a1c);
scene.fog = new THREE.Fog(0x0b0a1c, 42, 85);
const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 200);
camera.position.set(0, 14.5, 27);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 2.2, -0.5);
controls.maxPolarAngle = Math.PI * 0.47; controls.minDistance = 12; controls.maxDistance = 55;
controls.enableDamping = true; controls.enablePan = false;

scene.add(new THREE.HemisphereLight(0x8fa0ff, 0x3a2a20, 1.25));
const moon = new THREE.DirectionalLight(0xbfd0ff, 1.5);
moon.position.set(-14, 26, 16); moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
Object.assign(moon.shadow.camera, { left: -26, right: 26, top: 24, bottom: -18, near: 1, far: 70 });
moon.shadow.bias = -0.0015;
scene.add(moon);

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// 地面：柏油 + 磚紋
{
  const tex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#2a2733'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${150 + Math.random() * 80 | 0},${140 + Math.random() * 60 | 0},${160 + Math.random() * 60 | 0},${Math.random() * 0.07})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 2;
    for (let y = 0; y <= h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    for (let y = 0; y < h; y += 64) for (let x = (y / 64 % 2) * 64; x <= w; x += 128) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 64); g.stroke(); }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(14, 14);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82, metalness: 0.1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
}
// 攤位地墊 + 暖色攤燈
const stallLights = [];
for (let s = 0; s < 2; s++) {
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(12.5, 15), new THREE.MeshBasicMaterial({ color: TCOL[s], transparent: true, opacity: 0.13, depthWrite: false }));
  mat.rotation.x = -Math.PI / 2; mat.position.set(STALL_X[s], 0.02, 2.4); scene.add(mat);
  const edge = new THREE.Mesh(new THREE.RingGeometry(0, 1, 4), new THREE.MeshBasicMaterial({ color: TCOL[s] }));
  edge.visible = false; scene.add(edge);
  const L = new THREE.PointLight(0xffb060, 60, 26, 1.6); L.position.set(STALL_X[s], 6, 1.5); scene.add(L); stallLights.push(L);
}
// 後方樓房剪影（亮窗）
{
  const winTex = () => canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#141226'; g.fillRect(0, 0, w, h);
    for (let y = 14; y < h - 10; y += 30) for (let x = 12; x < w - 12; x += 28) {
      const on = Math.random() < 0.45; g.fillStyle = on ? ['#ffd27a', '#ffb347', '#9fe3ff'][Math.random() * 3 | 0] : '#1d1a33'; g.fillRect(x, y, 16, 18);
    }
  });
  for (let i = 0; i < 12; i++) {
    const h = 9 + Math.random() * 12, w = 6 + Math.random() * 4;
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 5), new THREE.MeshBasicMaterial({ map: winTex(), fog: true }));
    b.position.set(-38 + i * 7 + Math.random() * 2, h / 2, -19 - Math.random() * 4); scene.add(b);
  }
  const stars = new THREE.BufferGeometry(); const p = [];
  for (let i = 0; i < 500; i++) p.push((Math.random() - 0.5) * 220, 25 + Math.random() * 60, -40 - Math.random() * 60);
  stars.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  scene.add(new THREE.Points(stars, new THREE.PointsMaterial({ color: 0xffffff, size: 0.35, fog: false })));
}
// 燈籠串
const lanterns = [];
{
  const geo = new THREE.SphereGeometry(0.34, 12, 10); geo.scale(1, 1.2, 1);
  const cols = [0xff4a3a, 0xffb02e, 0xff4a3a, 0xff7ad9];
  const poleM = new THREE.MeshStandardMaterial({ color: 0x3a3340 });
  for (const z of [-6.4, -13.5]) {
    for (const x of [-20, 0, 20]) { const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 7.4), poleM); pole.position.set(x, 3.7, z); scene.add(pole); }
    const pts = [];
    for (let i = 0; i <= 26; i++) {
      const u = i / 26, x = -20 + u * 40, seg = (u * 2) % 1, y = 7.2 - Math.sin(seg * Math.PI) * 1.1;
      pts.push(new THREE.Vector3(x, y, z));
      if (i % 26 !== 0 && i !== 13) {
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: cols[i % cols.length] }));
        m.position.set(x, y - 0.42, z); scene.add(m); lanterns.push(m);
      }
    }
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x1a1620 })));
  }
  for (const [x, z, c] of [[-14, 9, 0xff6a3a], [14, 9, 0xff6a3a], [0, -7, 0xffa040]]) { const L = new THREE.PointLight(c, 45, 30, 1.7); L.position.set(x, 6.4, z); scene.add(L); }
}
// 雨
const rain = (() => {
  const N = 1400, pos = new Float32Array(N * 6), g = new THREE.BufferGeometry();
  const drops = []; for (let i = 0; i < N; i++) drops.push([(Math.random() - 0.5) * 70, Math.random() * 26, (Math.random() - 0.5) * 50 + 2]);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x9fc4ff, transparent: true, opacity: 0.5 }));
  m.visible = false; m.frustumCulled = false; scene.add(m);
  return { mesh: m, update(dt) { for (let i = 0; i < N; i++) { const d = drops[i]; d[1] -= dt * 30; if (d[1] < 0) d[1] = 26; pos.set([d[0], d[1], d[2], d[0] + 0.12, d[1] + 0.8, d[2]], i * 6); } g.attributes.position.needsUpdate = true; } };
})();

// ------------------------------------------------------------------ 模型
const loader = new GLTFLoader();
const carts = [{}, {}]; // carts[s][pid] = {obj, mats}
async function loadCart(id) {
  const g = await loader.loadAsync(`../assets/raw/${id}.glb`);
  const mats = [];
  g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.material = o.material.clone(); o.material.metalness = Math.min(o.material.metalness, 0.25); o.material.roughness = Math.max(o.material.roughness, 0.6); mats.push(o.material); } });
  const box = new THREE.Box3().setFromObject(g.scene);
  g.scene.position.y = -box.min.y;
  const wrap = new THREE.Group(); wrap.add(g.scene);
  return { obj: wrap, mats };
}
function tint(cart, k) { for (const m of cart.mats) m.color.setScalar(k); }
async function loadModels() {
  const jobs = [];
  let done = 0; const total = 6 + DECOR.length;
  const tick = () => { $('loadMsg').textContent = `載入攤車模型 ${++done} / ${total}`; };
  for (let s = 0; s < 2; s++) PRODUCTS.forEach((pid, k) => jobs.push(loadCart(CARTS[s][pid]).then((c) => {
    c.obj.scale.setScalar(3.5); c.obj.rotation.y = Math.PI; c.obj.position.set(STALL_X[s] + SLOT_DX[k], 0, STALL_Z); scene.add(c.obj); carts[s][pid] = c; tick();
  })));
  DECOR.forEach((id, i) => jobs.push(loadCart(id).then((c) => {
    const n = DECOR.length; c.obj.scale.setScalar(3.1);
    c.obj.position.set(-21.5 + i * (43 / (n - 1)), 0, -11.2 + (i % 2) * 0.6); c.obj.rotation.y = Math.PI + (Math.random() - 0.5) * 0.25;
    tint(c, 0.62); scene.add(c.obj); tick();
  })));
  await Promise.all(jobs);
}

// ------------------------------------------------------------------ 小人
const G = {
  body: new THREE.CapsuleGeometry(0.24, 0.5, 4, 10), head: new THREE.SphereGeometry(0.2, 14, 12),
  pack: new THREE.BoxGeometry(0.3, 0.36, 0.16), hat: new THREE.ConeGeometry(0.3, 0.2, 14), cap: new THREE.CylinderGeometry(0.2, 0.21, 0.12, 12),
  brim: new THREE.BoxGeometry(0.3, 0.03, 0.2), glass: new THREE.BoxGeometry(0.34, 0.07, 0.08), cup: new THREE.CylinderGeometry(0.07, 0.06, 0.2, 8),
  bag: new THREE.BoxGeometry(0.2, 0.24, 0.08), bowl: new THREE.SphereGeometry(0.11, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), board: new THREE.BoxGeometry(0.22, 0.3, 0.03),
};
const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, ...o });
const SKIN = [M(0xf2c9a0), M(0xe0ac7e), M(0xc98d5e)];
const SHIRT = { student: [M(0xf5f5fa), M(0x8ec5ff), M(0xfff3a8)], tourist: [M(0xff8fb1), M(0x5fe0c0), M(0xffa24a)], local: [M(0x6aa36a), M(0x8a8f9c), M(0xb98b5a)] };
const MM = { pack: M(0x2f5bd0), hat: M(0xf7e08a), black: M(0x15151a), glass: M(0x000000), white: M(0xf8f8f8), navy: M(0x1c2d5a), capBlue: M(0x2d6cdf), red: M(TCOL[0]), blue: M(TCOL[1]),
  tea: M(0x8a5a3a), chicken: M(0xe8a53a), ribs: M(0xd9d2c4), apron: M(0xffffff) };
function person(kind, rnd = Math.random()) {
  const g = new THREE.Group();
  const pick = (a) => a[Math.floor(rnd * 997) % a.length];
  let shirt = SHIRT[kind] ? pick(SHIRT[kind]) : MM.black;
  if (kind === 'inspector') shirt = MM.white; if (kind === 'guard') shirt = MM.navy;
  if (kind === 'vendor0') shirt = MM.red; if (kind === 'vendor1') shirt = MM.blue;
  const body = new THREE.Mesh(G.body, shirt); body.position.y = 0.5; body.castShadow = true; g.add(body);
  const head = new THREE.Mesh(G.head, pick(SKIN)); head.position.y = 1.12; head.castShadow = true; g.add(head);
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
  if (kind === 'student') add(G.pack, MM.pack, 0, 0.62, -0.26);
  if (kind === 'tourist') add(G.hat, MM.hat, 0, 1.34, 0);
  if (kind === 'thug') { add(G.glass, MM.glass, 0, 1.15, 0.17); }
  if (kind === 'inspector') { add(G.cap, MM.capBlue, 0, 1.31, 0); add(G.brim, MM.capBlue, 0, 1.27, 0.2); add(G.board, MM.hat, 0.26, 0.62, 0.2); }
  if (kind === 'guard') { add(G.cap, MM.black, 0, 1.31, 0); add(G.brim, MM.black, 0, 1.27, 0.2); }
  if (kind.startsWith('vendor')) { add(G.cap, MM.white, 0, 1.33, 0); add(new THREE.BoxGeometry(0.36, 0.42, 0.06), MM.apron, 0, 0.48, 0.23); }
  g.userData.food = {};
  g.userData.food.tea = add(G.cup, MM.tea, 0.3, 0.72, 0.12);
  g.userData.food.chicken = add(G.bag, MM.chicken, 0.3, 0.7, 0.12);
  g.userData.food.ribs = add(G.bowl, MM.ribs, 0.3, 0.74, 0.14);
  for (const k in g.userData.food) g.userData.food[k].visible = false;
  g.scale.setScalar(1.22); g.visible = false; scene.add(g);
  g.userData.ph = rnd * 10;
  return g;
}
const pool = { student: [], tourist: [], local: [], thug: [] };
function getPerson(kind, i) { const a = pool[kind]; while (a.length <= i) a.push(person(kind)); return a[i]; }
const vendors = [0, 1].map((s) => { const v = person('vendor' + s, 0.3); v.position.set(STALL_X[s], 0, STALL_Z - 1.5); v.visible = true; return v; });
const inspectors = [0, 1].map((s) => { const v = person('inspector', 0.5); v.position.set(STALL_X[s] + 1.6, 0, STALL_Z + 2.2); v.rotation.y = Math.PI; return v; });
const guards = [0, 1].map((s) => { const v = person('guard', 0.7); v.position.set(STALL_X[s] + (s ? 5.6 : -5.6), 0, STALL_Z + 2.6); return v; });
// 封鎖線
const tapes = [0, 1].map((s) => {
  const g = new THREE.Group();
  const tex = canvasTex(256, 32, (c, w, h) => { c.fillStyle = '#ffd400'; c.fillRect(0, 0, w, h); c.fillStyle = '#111'; for (let x = -32; x < w; x += 32) { c.beginPath(); c.moveTo(x, h); c.lineTo(x + 16, h); c.lineTo(x + 32, 0); c.lineTo(x + 16, 0); c.fill(); } });
  tex.wrapS = THREE.RepeatWrapping; tex.repeat.x = 5;
  const m = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
  for (const rz of [0.16, -0.16]) { const t = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 0.32), m); t.position.set(0, 1.5, 0); t.rotation.z = rz; g.add(t); }
  g.position.set(STALL_X[s], 0, STALL_Z + 2.0); g.visible = false; scene.add(g); return g;
});
// 攤位招牌（bot 名稱）
const signs = [0, 1].map((s) => {
  const c = document.createElement('canvas'); c.width = 768; c.height = 128;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 1.6), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  m.position.set(STALL_X[s], 5.7, STALL_Z - 0.6); scene.add(m);
  return { set(model, name) { const g = c.getContext('2d'); g.clearRect(0, 0, 768, 128); g.fillStyle = '#1a1226'; g.strokeStyle = TCSS[s]; g.lineWidth = 8; g.beginPath(); g.roundRect(6, 6, 756, 116, 26); g.fill(); g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = TCSS[s]; g.shadowBlur = 22; g.fillStyle = '#fff';
    let px = 64; g.font = `900 ${px}px "Microsoft JhengHei","Noto Sans TC",sans-serif`;
    while (g.measureText(model).width > 700 && px > 30) { px -= 4; g.font = `900 ${px}px "Microsoft JhengHei","Noto Sans TC",sans-serif`; }
    g.fillText(model, 384, 52); g.fillText(model, 384, 52);
    g.shadowBlur = 0; g.fillStyle = TCSS[s]; g.font = '700 24px "Microsoft JhengHei","Noto Sans TC",sans-serif'; g.fillText(`${TEAM[s]}方攤位　${name === model ? '' : name}`, 384, 101); tex.needsUpdate = true; } };
});

// ------------------------------------------------------------------ 3D 錨點 DOM 標籤
const labelRoot = $('labels'); const liveLabels = []; const v3 = new THREE.Vector3();
function label(pos, html, cls, life = 0) {
  const el = document.createElement('div'); el.className = 'lb ' + cls; el.innerHTML = `<div>${html}</div>`; labelRoot.appendChild(el);
  const L = { el, pos: pos.clone ? pos.clone() : new THREE.Vector3(...pos), die: life ? performance.now() + life * 1000 : 0, follow: null };
  liveLabels.push(L); return L;
}
function killLabel(L) { if (!L) return; L.el.remove(); const i = liveLabels.indexOf(L); if (i >= 0) liveLabels.splice(i, 1); }
function updateLabels() {
  const now = performance.now(), w = innerWidth, h = innerHeight;
  for (let i = liveLabels.length - 1; i >= 0; i--) {
    const L = liveLabels[i];
    if (L.die && now > L.die) { killLabel(L); continue; }
    if (L.follow) { L.pos.copy(L.follow.position); L.pos.y += 1.9; }
    v3.copy(L.pos).project(camera);
    L.el.style.transform = `translate(${((v3.x + 1) / 2 * w).toFixed(1)}px,${((1 - v3.y) / 2 * h).toFixed(1)}px)`;
    L.el.style.display = v3.z < 1 ? '' : 'none';
  }
}
function clearTransient() { for (let i = liveLabels.length - 1; i >= 0; i--) if (liveLabels[i].die) killLabel(liveLabels[i]); }
const stallPos = (s, y = 4.2, dz = 1.5) => new THREE.Vector3(STALL_X[s], y, STALL_Z + dz);

// ------------------------------------------------------------------ 音樂 / 音效
const AU = { ctx: null, on: true, master: null, music: null, next: 0, step: 0, lastCoin: 0 };
const SCALE = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0]; // C 大調五聲音階
const MELODY = [5, -1, 4, 5, 7, -1, 5, 4, 3, -1, 4, 3, 2, -1, -1, -1, 2, 3, 4, -1, 5, -1, 7, 5, 4, 5, 4, 3, 2, -1, 0, 2,
  3, -1, 3, 4, 5, -1, 4, 3, 2, 3, 2, 0, 1, -1, -1, -1, 5, 7, 8, -1, 7, 5, 4, 5, 3, -1, 2, 3, 5, -1, -1, -1];
const BASS = [130.81, 110.0, 87.31, 98.0, 130.81, 110.0, 98.0, 130.81];
function tone(freq, t, dur, type, vol, dest, slide) {
  const c = AU.ctx, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(dest || AU.master); o.start(t); o.stop(t + dur + 0.02);
}
function noise(t, dur, vol, hp) {
  const c = AU.ctx, n = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
  n.buffer = AU.nbuf; f.type = 'highpass'; f.frequency.value = hp; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(f).connect(g).connect(AU.music); n.start(t, Math.random()); n.stop(t + dur);
}
function schedule() {
  if (!AU.ctx || AU.ctx.state !== 'running') return;
  const spb = 60 / 108 / 2; // 八分音符
  while (AU.next < AU.ctx.currentTime + 0.25) {
    const i = AU.step % MELODY.length, t = AU.next, m = MELODY[i];
    if (m >= 0) { tone(SCALE[m], t, spb * 1.7, 'triangle', 0.16, AU.music); tone(SCALE[m] * 2, t, spb * 0.9, 'sine', 0.05, AU.music); }
    if (i % 4 === 0) tone(BASS[Math.floor(i / 8) % BASS.length], t, spb * 3.2, 'sawtooth', 0.07, AU.bassF);
    if (i % 4 === 2) tone(BASS[Math.floor(i / 8) % BASS.length] * 1.5, t, spb * 1.5, 'sawtooth', 0.045, AU.bassF);
    if (i % 4 === 0) tone(150, t, 0.16, 'sine', 0.22, AU.music, 45);
    if (i % 2 === 1) noise(t, 0.05, 0.05, 6000);
    if (i % 8 === 4) { noise(t, 0.12, 0.07, 1800); tone(900, t, 0.05, 'square', 0.03, AU.music); }
    AU.next += spb; AU.step++;
  }
}
function initAudio() {
  if (AU.ctx) { AU.ctx.resume(); return; }
  const c = AU.ctx = new (window.AudioContext || window.webkitAudioContext)();
  AU.master = c.createGain(); AU.master.gain.value = AU.on ? 0.55 : 0; AU.master.connect(c.destination);
  AU.music = c.createGain(); AU.music.gain.value = 0.55; AU.music.connect(AU.master);
  AU.bassF = c.createBiquadFilter(); AU.bassF.type = 'lowpass'; AU.bassF.frequency.value = 500; AU.bassF.connect(AU.music);
  AU.nbuf = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = AU.nbuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // 人聲鼎沸的底噪
  const amb = c.createBufferSource(), af = c.createBiquadFilter(), ag = c.createGain(); amb.buffer = AU.nbuf; amb.loop = true; af.type = 'bandpass'; af.frequency.value = 700; af.Q.value = 0.6; ag.gain.value = 0.035;
  amb.connect(af).connect(ag).connect(AU.master); amb.start();
  AU.next = c.currentTime + 0.1; setInterval(schedule, 80);
}
function sfx(kind) {
  if (!AU.ctx || !AU.on || AU.ctx.state !== 'running' || !playing) return;
  const t = AU.ctx.currentTime;
  if (kind === 'coin') { if (t - AU.lastCoin < 0.07) return; AU.lastCoin = t; tone(1318, t, 0.09, 'sine', 0.07); tone(1976, t + 0.05, 0.12, 'sine', 0.06); }
  if (kind === 'alarm') for (let k = 0; k < 4; k++) tone(k % 2 ? 620 : 880, t + k * 0.22, 0.2, 'square', 0.1);
  if (kind === 'shield') { tone(220, t, 0.5, 'triangle', 0.25, null, 880); tone(1760, t + 0.05, 0.4, 'sine', 0.1); }
  if (kind === 'bad') { tone(300, t, 0.35, 'sawtooth', 0.1, null, 120); }
  if (kind === 'good') [523, 659, 784].forEach((f, k) => tone(f, t + k * 0.08, 0.18, 'triangle', 0.12));
  if (kind === 'win') [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, k) => tone(f, t + k * 0.13, 0.3, 'triangle', 0.16));
}
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { if (AU.on) initAudio(); }, { once: false });

// ------------------------------------------------------------------ 重播狀態
let replay = null, gi = 0, di = 0, tau = T_INTRO, playing = true, speed = 1, D = null, lastTau = T_INTRO;
const persist = { closed: [null, null], say: [null, null], sold: [{}, {}], clr: [null, null] };

function prepDay() {
  const game = replay.games[gi], day = game.days[di], R = replay.rules;
  const prev = di > 0 ? game.days[di - 1].stalls : null;
  const d = { day, start: [0, 1].map((s) => (prev ? prev[s].cash : R.start_cash)), startScore: [0, 1].map((s) => (prev ? prev[s].score : R.start_cash)),
    rate: day.stalls.map((st) => R.equip.rate[st.equip - 1]), cust: [], buyers: [[], []], lines: [[[], [], []], [[], [], []]], fakes: [], closed: [[], []], ptr: 0, evDone: new Set() };
  let seed = (game.seed * 131 + di * 17) >>> 0; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const cnt = { student: 0, tourist: 0, local: 0 };
  day.customers.forEach((c, i) => {
    const type = CTYPES[c[1]];
    const o = { i, a: c[0] + rnd() * 0.9, t: c[0], type, s: c[2], pid: c[3] >= 0 ? PRODUCTS[c[3]] : null, price: c[4], d: c[5], reason: c[6],
      mesh: getPerson(type, cnt[type]++), sx: (rnd() - 0.5) * 9, jx: (rnd() - 0.5) * 3.2, jz: (rnd() - 0.5) * 1.6, side: rnd() < 0.5 ? -1 : 1, ez: 3 + rnd() * 7, shown: false, q: 0 };
    d.cust.push(o); if (o.s >= 0) { d.buyers[o.s].push(o); const ln = d.lines[o.s][c[3]]; const pv = ln.length ? ln[ln.length - 1].vd : -99; o.k = c[3]; o.vd = Math.max(o.d + 2, o.a + 9, pv + 1.6); ln.push(o); }
  });
  for (const e of day.events) {
    if (e.type === 'fake_queue') { const n = 6, dur = e.work / d.rate[e.target]; const wv = { t: e.t, s: e.target, men: [] }; for (let k = 0; k < n; k++) wv.men.push({ k: k % 3, leave: e.t + Math.max(dur, 9) * (Math.floor(k / 3) + 1) / 2, mesh: null }); d.fakes.push(wv); }
    if (e.type === 'report') d.closed[e.target].push([e.t, e.until + 1, '遭檢舉 停業中']);
    if (e.type === 'inspection' && e.result === 'fail') d.closed[e.target].push([e.t, e.until + 1, '稽查不合格 停業']);
  }
  let k = 0; for (const wv of d.fakes) for (const m of wv.men) m.mesh = getPerson('thug', k++);
  d.revAt = (s, t) => { let r = 0; for (const b of d.buyers[s]) if (b.t <= t) r += b.price; return r; };
  D = d;
  for (const a of Object.values(pool)) for (const p of a) p.visible = false;
  clearTransient();
  for (let s = 0; s < 2; s++) { killLabel(persist.closed[s]); persist.closed[s] = null; killLabel(persist.say[s]); persist.say[s] = null; killLabel(persist.clr[s]); persist.clr[s] = null; for (const p in persist.sold[s]) killLabel(persist.sold[s][p]); persist.sold[s] = {}; }
  rain.mesh.visible = day.event === 'rain';
  scene.fog.color.set(day.event === 'rain' ? 0x10131f : 0x0b0a1c); scene.background.copy(scene.fog.color);
  $('ticker').innerHTML = '';
  buildTop(); lastTau = tau;
}

function queueSlot(s, k, idx, out) {
  const col = Math.floor(idx / 8), row = idx % 8;
  out.set(STALL_X[s] + SLOT_DX[k] + col * 0.95 - (col ? 0.2 : 0), 0, STALL_Z + 2.35 + row * 0.98); return out;
}
const tgt = new THREE.Vector3();
function moveTo(m, target, dtTick, speedU, snap) {
  if (snap) { m.position.copy(target); return; }
  const dx = target.x - m.position.x, dz = target.z - m.position.z, dist = Math.hypot(dx, dz), step = speedU * dtTick;
  if (dist > 0.03) { const k = Math.min(1, step / dist); m.position.x += dx * k; m.position.z += dz * k; m.rotation.y = Math.atan2(dx, dz); m.position.y = Math.abs(Math.sin(performance.now() / 110 + m.userData.ph)) * 0.09; }
  else { m.position.y = 0; }
}
function updatePeople(dtTick, snap) {
  const d = D; const waitCount = [0, 0];
  for (let s = 0; s < 2; s++) for (let k = 0; k < 3; k++) {
    // 每台攤車前一列：順位 = 比自己早到、還沒離開的人數（含假排隊的黑衣人）
    let ahead = 0;
    for (const b of d.lines[s][k]) {
      let idx = ahead;
      for (const wv of d.fakes) if (wv.s === s && b.t >= wv.t && wv.t <= tau) for (const m of wv.men) if (m.k === k && m.leave > tau) idx++;
      b.q = idx; if (b.vd > tau) ahead++; if (b.a <= tau && b.vd > tau) waitCount[s]++;
    }
    for (const wv of d.fakes) if (wv.s === s) {
      let base = 0; for (const b of d.lines[s][k]) if (b.t < wv.t && b.vd > tau) base++;
      for (const m of wv.men) if (m.k === k) {
        const on = tau >= wv.t - 4 && tau < m.leave + 7;
        if (!on) { m.mesh.visible = false; m.on = false; continue; }
        if (!m.on) { m.mesh.position.set(STALL_X[s] + (s ? 10 : -10), 0, 7); m.on = true; }
        m.mesh.visible = true;
        if (tau >= m.leave) tgt.set(STALL_X[s] + (s ? 13 : -13), 0, 8); else queueSlot(s, k, base++, tgt);
        moveTo(m.mesh, tgt, dtTick, 2.8, snap);
        if (tau < m.leave && Math.hypot(tgt.x - m.mesh.position.x, tgt.z - m.mesh.position.z) < 0.05) m.mesh.rotation.y = Math.PI;
      }
    }
  }
  for (const c of d.cust) {
    const m = c.mesh, buyer = c.s >= 0, endT = buyer ? c.vd + 12 : c.a + 12;
    if (tau < c.a - 9 || tau >= endT) { m.visible = false; c.shown = false; continue; }
    const fresh = !c.shown;
    if (fresh) { m.position.set(c.sx, 0, 16.5); c.shown = true; m.visible = true; }
    let sp = 1.5, carrying = false;
    if (tau < c.a) tgt.set(c.jx, 0, 8.2 + c.jz);
    else if (buyer && tau < c.vd) { queueSlot(c.s, c.k, c.q, tgt); sp = 3.0; }
    else if (buyer) { tgt.set(STALL_X[c.s] + (c.s ? 14 : -14), 0, c.ez); sp = 2.2; carrying = true; }
    else { tgt.set(c.side * 24, 0, 7 + c.ez); sp = 2.3; }
    moveTo(m, tgt, dtTick, sp, snap || (fresh && tau > c.a - 8));
    if (buyer && tau >= c.a && tau < c.vd && Math.hypot(tgt.x - m.position.x, tgt.z - m.position.z) < 0.05) m.rotation.y = Math.PI;
    for (const f in m.userData.food) m.userData.food[f].visible = carrying && f === c.pid;
  }
  return waitCount;
}

// ------------------------------------------------------------------ HUD
const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
const EV_CHIP = { rain: '雨', cold: '寒', heat: '熱', festival: '廟', exam: '考', inspection: '查' };
const disp = (s) => replay.bots[s].model || replay.bots[s].name;
function buildTop() {
  const game = replay.games[gi], R = replay.rules, need = Math.floor(replay.games.length / 2) + 1;
  const wins = [0, 0]; for (let g = 0; g < gi; g++) if (replay.games[g].winner >= 0) wins[replay.games[g].winner]++;
  const total = Math.max(need, 3);
  $('pipsA').innerHTML = Array.from({ length: total }, (_, i) => `<i class="${i < wins[0] ? 'on' : ''}"></i>`).reverse().join('');
  $('pipsB').innerHTML = Array.from({ length: total }, (_, i) => `<i class="${i < wins[1] ? 'on' : ''}"></i>`).join('');
  $('gameNo').textContent = `第 ${gi + 1} 局`;
  $('days').innerHTML = (game.schedule || R.schedule).map((s, i) => `<span data-d="${i}" class="${s.kind === 'weekend' ? 'we' : ''} ${i < di ? 'done' : ''} ${i === di ? 'cur' : ''}"><b>${s.hidden ? '？' : EV_CHIP[s.event] || (s.kind === 'weekend' ? '假' : '平')}</b>D${s.day}</span>`).join('');
  const mx = D.day.mix; $('mix').textContent = `學生 ${mx.student}　觀光客 ${mx.tourist}　熟客 ${mx.local}`;
  $('selGame').value = gi;
}
function dayTitle(day) {
  const k = day.kind === 'weekend' ? '週末夜市' : '平日';
  const evs = replay.rules.events || {};
  const e = day.event ? ((evs[day.event] && evs[day.event].name) || (day.event === 'rain' ? '午後陣雨' : '衛生局聯合大稽查')) : day.kind === 'weekend' ? '人潮爆發' : '尋常夜晚';
  return [`第 ${day.day} 天`, `${k}　${e}`];
}
const SK_NAME = { REPORT: '惡意檢舉', FAKE_QUEUE: '假排隊', MONOPOLY: '原料壟斷' };
function panelHTML(s, wait) {
  const d = D, st = d.day.stalls[s], a = st.action, R = replay.rules, started = tau >= 0, endd = tau >= T_END;
  const rev = started ? d.revAt(s, tau) : 0;
  const spent = st.paid.security + st.paid.attack + st.paid.upgrade + st.paid.flyers + st.paid.stock;
  let cash = d.start[s]; if (started) cash += rev - spent + st.paid.refund - (tau >= R.inspection.tick ? st.paid.fine : 0); if (endd) cash = st.cash;
  const score = (endd ? st.score : cash - (di > 0 ? replay.games[gi].days[di - 1].stalls[s].debt : 0));
  const os = 1 - s, ost = d.day.stalls[os];
  let rep = di > 0 ? replay.games[gi].days[di - 1].stalls[s].rep : R.start_rep; if (endd) rep = st.rep;
  const badges = [];
  if (tau < -6) badges.push('<span class="badge hid">決策中…</span>');
  else {
    if (st.paid.upgrade) badges.push(`<span class="badge inv">設備升級 Lv${st.equip}</span>`);
    if (a.flyers) badges.push(`<span class="badge inv">發傳單 口碑+${R.skills.FLYERS.rep_bonus}</span>`);
    if (a.security) badges.push('<span class="badge def">保全顧問</span>');
    if (a.attack !== 'NONE') { const reveal = a.attack === 'REPORT' ? tau >= R.skills.REPORT.tick - 0.5 : tau >= 0.5; badges.push(reveal ? `<span class="badge atk">${SK_NAME[a.attack]}${a.attack === 'MONOPOLY' ? '：' + R.products[a.attack_target].name : ''}</span>` : '<span class="badge hid">暗中出招…</span>'); }
    if (a.promo !== 'NONE') badges.push(`<span class="badge">${a.promo === 'EARLY_BIRD' ? '早鳥促銷' : '收攤清倉'}</span>`);
    for (const c of st.cancelled) if (!c.startsWith('stock')) badges.push(`<span class="badge bad">${c}</span>`);
    if (st.boycott > 0 || (di > 0 && replay.games[gi].days[di - 1].stalls[s].boycott > 0)) badges.push('<span class="badge bad" style="text-decoration:none">熟客拒買中</span>');
  }
  const promoOn = (a.promo === 'EARLY_BIRD' && tau <= R.promo.early_bird_until) || (a.promo === 'CLEARANCE' && d.day.events.some((e) => e.type === 'clearance' && e.by === s && tau >= e.t));
  let prods = '';
  if (tau >= -6) for (const p of a.products) {
    let sold = 0; if (started) for (const b of d.buyers[s]) if (b.t <= tau && b.pid === p.id) sold++;
    const left = p.qty - sold, pct = (left / p.qty) * 100;
    const pr = promoOn && p.promo_price !== p.price ? `<s>$${p.price}</s>$${p.promo_price}` : `$${p.price}`;
    const mono = d.day.unit_cost[p.id] > R.products[p.id].cost ? ' <span style="color:#ff8d8d;font-size:11px">成本↑</span>' : '';
    prods += `<div class="prod ${left <= 0 ? 'out' : ''}"><div class="hd"><span>${PICON[p.id]} ${R.products[p.id].name}${mono}</span><span class="pr">${pr}</span></div>
      <div class="st"><div class="meter"><i style="width:${pct}%;background:${left <= 0 ? '#666' : TCSS[s]}"></i></div><span>${left <= 0 ? '售完' : `剩 ${left}/${p.qty}`}</span></div></div>`;
  }
  if (tau >= -6 && !a.products.length) prods = '<div class="prod out"><div class="hd"><span>今日沒有進貨</span></div></div>';
  const lead = score - (function () { const ospent = ost.paid.security + ost.paid.attack + ost.paid.upgrade + ost.paid.flyers + ost.paid.stock; let oc = d.start[os]; if (started) oc += d.revAt(os, tau) - ospent + ost.paid.refund - (tau >= R.inspection.tick ? ost.paid.fine : 0); if (endd) return ost.score; return oc - (di > 0 ? replay.games[gi].days[di - 1].stalls[os].debt : 0); })();
  let served = 0; if (started) for (const b of d.buyers[s]) if (b.t <= tau) served++;
  const wt = started && tau < T_END ? d.day.wait[Math.min(99, Math.max(0, Math.floor(tau) - 1))][s] : 0;
  return `<h2 class="${s ? 'blue' : 'red'}">${disp(s)}<small>${st.debt > 0 ? '負債 ' + money(st.debt) : TEAM[s] + '方 ' + replay.bots[s].name}</small></h2>
    <div class="cash">${money(cash)}<small class="${lead >= 0 ? 'up' : 'dn'}">${lead >= 0 ? '▲ 領先 ' : '▼ 落後 '}${money(Math.abs(lead))}</small></div>
    <div class="row"><span>口碑 ${rep}${a.flyers && started ? '+' + R.skills.FLYERS.rep_bonus : ''}</span><div class="meter"><i style="width:${rep}%;background:linear-gradient(90deg,#ff9f43,#7dffa0)"></i></div>
      <span class="lv">設備${[1, 2, 3].map((l) => `<b class="${l <= st.equip ? 'on' : ''}"></b>`).join('')}</span></div>
    <div class="badges">${badges.join('')}</div>${prods}
    <div class="sum"><span>今日營收 <b>${money(rev)}</b></span><span>成交 <b>${served}</b> 人</span><span>排隊 <b>${wait}</b> 人</span><span>候餐 <b>${wt.toFixed(1)}</b> 分</span></div>`;
}
function tick(msg, cls = '') { const t = $('ticker'); const e = document.createElement('div'); e.className = cls; e.innerHTML = msg; t.appendChild(e); while (t.children.length > 5) t.firstChild.remove(); }
function drawChart() {
  const cv = $('chart'), g = cv.getContext('2d'), W = cv.width, H = cv.height, game = replay.games[gi], R = replay.rules;
  g.clearRect(0, 0, W, H);
  const series = [0, 1].map((s) => { const a = [R.start_cash]; for (let i = 0; i < di; i++) a.push(game.days[i].stalls[s].score); if (tau >= T_END) a.push(game.days[di].stalls[s].score); return a; });
  const mx = Math.max(3000, ...series[0], ...series[1]) * 1.08, mn = Math.min(0, ...series[0], ...series[1]);
  const X = (i) => 8 + (i / R.days) * (W - 16), Y = (v) => H - 8 - ((v - mn) / (mx - mn)) * (H - 16);
  g.strokeStyle = 'rgba(255,255,255,.1)'; g.lineWidth = 1; for (let i = 0; i <= R.days; i++) { g.beginPath(); g.moveTo(X(i), 4); g.lineTo(X(i), H - 4); g.stroke(); }
  series.forEach((a, s) => { g.strokeStyle = TCSS[s]; g.lineWidth = 2.5; g.shadowColor = TCSS[s]; g.shadowBlur = 8; g.beginPath(); a.forEach((v, i) => (i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v)))); g.stroke(); g.shadowBlur = 0; g.fillStyle = TCSS[s]; const i = a.length - 1; g.beginPath(); g.arc(X(i), Y(a[i]), 3.5, 0, 7); g.fill(); });
}
function banner(h, p, on) { const b = $('banner'); if (on) b.innerHTML = `<h1>${h}</h1><p>${p}</p>`; b.classList.toggle('on', on); }
function showCard(html) { const c = $('card'); if (html) c.innerHTML = html; c.classList.toggle('on', !!html); }
function dayCard() {
  const st = D.day.stalls, game = replay.games[gi], last = di === replay.rules.days - 1;
  const row = (k, f) => `<tr><td class="red">${f(st[0])}</td><td class="k">${k}</td><td class="blue">${f(st[1])}</td></tr>`;
  let h = `<h3>第 ${D.day.day} 天結算</h3><table>${row('營收', (s) => money(s.revenue))}${row('進貨', (s) => '-' + money(s.paid.stock))}${row('報廢損失', (s) => '-' + money(s.waste_cost))}
    ${row('技能/升級', (s) => '-' + money(s.paid.security + s.paid.attack + s.paid.upgrade + s.paid.flyers + s.paid.fine - s.paid.refund))}${row('<b>當日損益</b>', (s) => `<b>${s.profit >= 0 ? '+' : '-'}${money(Math.abs(s.profit))}</b>`)}${row('總資產', (s) => `<b style="color:#ffd166">${money(s.score)}</b>`)}</table>`;
  if (last) {
    const w = game.winner; const wins = [0, 0]; for (let g = 0; g <= gi; g++) if (replay.games[g].winner >= 0) wins[replay.games[g].winner]++;
    const finalG = gi === replay.games.length - 1;
    h += `<div class="win ${w === 0 ? 'red' : w === 1 ? 'blue' : ''}">${w < 0 ? '平手！' : `${finalG && replay.winner >= 0 ? '<span class="crown">WINNER</span><br>' : ''}${TEAM[w]}方 ${disp(w)} ${finalG ? '贏得整場對決！' : '拿下本局！'}`}</div><div style="font-size:18px">局數 <b class="red">${wins[0]}</b> : <b class="blue">${wins[1]}</b></div>`;
  }
  return h;
}

// ------------------------------------------------------------------ 事件觸發
function fireEvent(e) {
  sfx(e.type === 'report' || (e.type === 'inspection' && e.result === 'fail') ? 'alarm' : e.type === 'blocked' ? 'shield' : e.type === 'fake_queue' || e.type === 'monopoly' ? 'bad' : 'good');
  const R = replay.rules, n = (s) => `<b class="${s ? 'blue' : 'red'}">${TEAM[s]}方</b>`;
  if (e.type === 'monopoly') { tick(`${n(e.by)} 壟斷收購${R.products[e.product].name}，今日雙方進貨成本 ×${R.skills.MONOPOLY.cost_mult}`, TCLS[e.by]); label(stallPos(1 - e.by), `${R.products[e.product].name}原料被壟斷！`, 'big', 3.2); }
  if (e.type === 'flyers') tick(`${n(e.by)} 雇工發傳單，今日口碑 +${R.skills.FLYERS.rep_bonus}`, TCLS[e.by]);
  if (e.type === 'upgrade') { tick(`${n(e.by)} 升級出餐設備到 Lv${e.level}`, TCLS[e.by]); label(stallPos(e.by), `設備升級 Lv${e.level}`, 'big', 3.2); }
  if (e.type === 'fake_queue') { tick(`${n(e.by)} 派黑衣人到 ${n(e.target)} 假排隊！`, TCLS[e.by]); label(stallPos(e.target, 3, 4), '假排隊來亂！', 'big', 3.2); }
  if (e.type === 'report') { tick(`${n(e.by)} 惡意檢舉！${n(e.target)} 停業 ${e.until - e.t + 1} 分鐘、口碑 -${R.skills.REPORT.rep_loss}`, TCLS[e.by]); label(stallPos(e.target, 5.2), '衛生稽查突襲！', 'big', 3.2); }
  if (e.type === 'blocked') { tick(`${n(e.target)} 的保全擋下${SK_NAME[e.attack]}，沒收 ${n(e.by)} ${money(e.refund)}！`, TCLS[e.target]); label(stallPos(e.target, 5.2), `保全擋下${SK_NAME[e.attack]}！ +${money(e.refund)}`, 'big', 3.4); label(stallPos(e.by, 3.4), `白花 ${money(R.skills[e.attack].cost)}…`, 'big', 3.2); }
  if (e.type === 'inspection') {
    if (e.result === 'award') { tick(`${n(e.target)} 獲頒優良攤商，口碑 +${R.inspection.award_rep}`, TCLS[e.target]); label(stallPos(e.target, 5.2), '優良攤商認證！', 'big', 3.4); }
    else if (e.result === 'fail') { tick(`${n(e.target)} 稽查不合格！罰款 ${money(R.inspection.fine)} 並停業`, TCLS[e.target]); label(stallPos(e.target, 5.2), `稽查不合格 -${money(R.inspection.fine)}`, 'big', 3.4); }
    else { tick(`${n(e.target)} 稽查通過`, TCLS[e.target]); label(stallPos(e.target, 5.2), '稽查通過', 'big', 2.6); }
  }
  if (e.type === 'clearance') { tick(`${n(e.by)} 啟動收攤清倉特賣！`, TCLS[e.by]); label(stallPos(e.by, 5.2), '收攤大特價！', 'big', 3); }
}
const LEAVE_TXT = { price: ['太貴了吧', '這價錢…算了', '買不下手', '漲這麼多喔'], queue: ['排太久了', '人也太多', '不等了', '下次再來'], closed: ['都買不到', '賣完了喔', '白跑一趟', '怎麼沒開'], boycott: ['這家不衛生', '被稽查還敢吃', '還是算了', '聽說有問題'] };
const BUY_TXT = {
  tea: ['來杯珍奶', '半糖少冰', '珍珠加大', '先喝再說'], chicken: ['雞排一份', '要切不要辣', '炸酥一點', '聞到就餓了'], ribs: ['排骨湯一碗', '天冷喝這個', '湯多一點', '這味道對了'],
  student: ['下課就吃這個', '這家便宜', '月底只能吃這'], tourist: ['這個必吃', '先拍照打卡', '看起來好好吃', '導遊推薦的'], local: ['老闆照舊', '老樣子一份', '吃十年了'],
};
const DONE_TXT = ['讚啦', '好吃', '謝謝老闆', '明天再來', '燙燙燙', '值得'];
const WAIT_TXT = ['還要多久', '前面好多人', '腳好痠', '快一點啦'];
let bubbleCount = 0;
function bubble(mesh, text, life = 2.0) {
  if (bubbleCount >= 16) return;
  bubbleCount++; setTimeout(() => bubbleCount--, life * 1000);
  const L = label(mesh.position, text, 'bub', life); L.follow = mesh;
}
const pickTxt = (arr, i) => arr[i % arr.length];
function fireCustomer(c) {
  if (c.s >= 0) {
    label(new THREE.Vector3(STALL_X[c.s] + SLOT_DX[c.k] + (Math.random() - 0.5), 3.6, STALL_Z + 1), `+$${c.price}`, 'money', 1.3);
    sfx('coin');
    const r = (c.i * 7 + di * 3) % 10;
    if (r < 3) bubble(c.mesh, pickTxt(BUY_TXT[c.pid], c.i));
    else if (r < 5) bubble(c.mesh, pickTxt(BUY_TXT[c.type], c.i));
    c.said = 0;
  } else if ((c.i * 3 + di) % 10 < 7) bubble(c.mesh, pickTxt(LEAVE_TXT[c.reason] || LEAVE_TXT.price, c.i), 2.2);
}
function chatter(prev, now) {
  for (const c of D.cust) {
    if (c.s < 0) continue;
    if (c.d - c.a > 7 && prev < c.a + 5 && now >= c.a + 5 && c.i % 2 === 0) bubble(c.mesh, pickTxt(WAIT_TXT, c.i));
    if (prev < c.vd && now >= c.vd && c.i % 4 === 0) bubble(c.mesh, pickTxt(DONE_TXT, c.i), 1.6);
  }
}
function stepEvents(prev, now) {
  const d = D, forward = now > prev && now - prev < 6;
  if (!forward) { d.ptr = 0; while (d.ptr < d.cust.length && d.cust[d.ptr].a <= now) d.ptr++; d.evDone = new Set(d.day.events.filter((e) => e.t <= now)); $('ticker').innerHTML = ''; return; }
  for (const e of d.day.events) if (!d.evDone.has(e) && e.t <= now && now >= 0) { d.evDone.add(e); fireEvent(e); }
  while (d.ptr < d.cust.length && d.cust[d.ptr].a <= now) fireCustomer(d.cust[d.ptr++]);
  chatter(prev, now);
}
function updateStallState() {
  const d = D;
  for (let s = 0; s < 2; s++) {
    const st = d.day.stalls[s];
    const cl = d.closed[s].find(([a, b]) => tau >= a && tau < b);
    tapes[s].visible = !!cl; inspectors[s].visible = !!cl; guards[s].visible = st.action.security && tau >= -6;
    if (cl && !persist.closed[s]) persist.closed[s] = label(stallPos(s, 3.3, 2.2), cl[2], 'closed');
    if (!cl && persist.closed[s]) { killLabel(persist.closed[s]); persist.closed[s] = null; }
    stallLights[s].intensity = cl ? 8 : 60;
    PRODUCTS.forEach((pid, k) => {
      const cart = carts[s][pid]; if (!cart) return;
      const p = st.action.products.find((x) => x.id === pid), show = tau >= -6;
      let left = 0; if (p) { left = p.qty; if (tau >= 0) for (const b of d.buyers[s]) if (b.t <= tau && b.pid === pid) left--; }
      const active = p && show, out = active && left <= 0;
      tint(cart, cl ? 0.3 : !active ? 0.16 : out ? 0.42 : 1);
      const key = pid;
      if (out && !persist.sold[s][key]) persist.sold[s][key] = label(new THREE.Vector3(STALL_X[s] + SLOT_DX[k], 4.3, STALL_Z), '售完', 'tag');
      if (!out && persist.sold[s][key]) { killLabel(persist.sold[s][key]); delete persist.sold[s][key]; }
    });
    const decl = gi === 0 && di === 0 && replay.bots[s].declare;
    const say = decl || (d.day.say && d.day.say[s]);
    const sayOn = say && tau >= -9 && tau < 4;
    if (sayOn && !persist.say[s]) persist.say[s] = label(new THREE.Vector3(STALL_X[s], 3.1, STALL_Z - 1.5), say.replace(/</g, '&lt;'), 'say');
    if (!sayOn && persist.say[s]) { killLabel(persist.say[s]); persist.say[s] = null; }
    vendors[s].position.y = Math.abs(Math.sin(performance.now() / 300 + s)) * 0.05;
  }
}

// ------------------------------------------------------------------ 主迴圈
function gotoDay(g, d, t = T_INTRO) {
  gi = Math.max(0, Math.min(replay.games.length - 1, g)); di = Math.max(0, Math.min(replay.games[gi].days.length - 1, d)); tau = t;
  showCard(null); prepDay(); stepEvents(T_INTRO, T_INTRO - 100); updatePeople(0, true);
}
function advance() {
  if (di < replay.games[gi].days.length - 1) gotoDay(gi, di + 1);
  else if (gi < replay.games.length - 1) gotoDay(gi + 1, 0);
  else { playing = false; $('bPlay').textContent = '播放'; tau = T_NEXT + 30; }
}
let prevT = performance.now(), hudAcc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - prevT) / 1000); prevT = now;
  update(dt, now);
}
function update(dt, now) {
  const w = innerWidth, h = innerHeight;
  if (renderer.domElement.width !== Math.floor(w * renderer.getPixelRatio()) || renderer.domElement.height !== Math.floor(h * renderer.getPixelRatio())) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < 1.5 ? 48 : 38; camera.updateProjectionMatrix(); }
  controls.update();
  if (replay && D) {
    const lastDay = di === replay.games[gi].days.length - 1;
    const hold = lastDay ? T_NEXT + 22 : T_NEXT;
    let dtTick = 0;
    if (playing) { const slow = tau < 0 ? Math.min(speed, 2) : tau > T_END ? Math.min(speed, 2.5) : speed; dtTick = dt * TPS * slow; tau += dtTick; }
    if (tau >= hold && playing) { advance(); dtTick = 0; }
    stepEvents(lastTau, tau); const snap = Math.abs(tau - lastTau) > 6 || tau < lastTau; lastTau = tau;
    const wc = updatePeople(Math.max(dtTick, 0.0001), snap);
    updateStallState();
    const [h1, p1] = dayTitle(D.day); banner(h1, p1, tau < -5);
    if (tau >= T_CARD && !$('card').classList.contains('on')) { showCard(dayCard()); drawChart(); if (di === replay.games[gi].days.length - 1) sfx('win'); }
    if (tau < T_CARD && $('card').classList.contains('on')) showCard(null);
    hudAcc += dt;
    if (hudAcc > 0.1) {
      hudAcc = 0;
      $('pA').innerHTML = panelHTML(0, wc[0]); $('pB').innerHTML = panelHTML(1, wc[1]);
      const tt = Math.max(0, Math.min(100, tau)), mins = Math.floor(tt * 1.8);
      $('clock').textContent = `${18 + Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}`;
      $('prog').style.width = tt + '%';
      let lost = 0; for (const c of D.cust) if (c.s < 0 && c.a <= tau) lost++;
      $('lost').textContent = `流失 ${lost} 人`;
      drawChart();
    }
    if (rain.mesh.visible) rain.update(dt);
    const fl = 0.85 + Math.sin(now / 400) * 0.08; lanterns.forEach((m, i) => m.scale.setScalar(1 + Math.sin(now / 500 + i) * 0.04) || fl);
  }
  updateLabels();
  renderer.render(scene, camera);
}

// ------------------------------------------------------------------ 載入 / 控制
function setReplay(r) {
  replay = r;
  $('nameA').textContent = disp(0); $('nameB').textContent = disp(1);
  signs[0].set(disp(0), r.bots[0].name); signs[1].set(disp(1), r.bots[1].name);
  $('selGame').innerHTML = r.games.map((g, i) => `<option value="${i}">第 ${i + 1} 局 ${g.live ? '進行中' : g.winner < 0 ? '平手' : TEAM[g.winner] + '勝'}（${g.scores[0]} : ${g.scores[1]}）</option>`).join('');
  playing = true; $('bPlay').textContent = '暫停';
  gotoDay(0, 0);
}
const QS = new URLSearchParams(location.search);
const EMBED = QS.has('embed');                                   // 嵌在網站裡：重播由外層頁面用 postMessage 送進來
const LIST_DIR = QS.get('dir') || '../host/results/replays/';    // 獨立使用：重播清單所在的資料夾
async function loadReplayFile(name) { const r = await fetch(LIST_DIR + encodeURIComponent(name) + '?t=' + Date.now()); setReplay(await r.json()); }
addEventListener('message', (e) => {
  const d = e.data;
  if (!d || d.type !== 'nm-replay' || !d.replay) return;
  setReplay(d.replay);
  if (d.speed) { speed = +d.speed; $('speed').value = String(d.speed); }
  if (d.g !== undefined) gotoDay(d.g, d.d || 0, d.t === undefined ? T_INTRO : d.t);
  $('loading').classList.add('off');
});
$('bPlay').onclick = () => { if (!playing && tau > T_NEXT) gotoDay(0, 0); playing = !playing; $('bPlay').textContent = playing ? '暫停' : '播放'; };
$('bPrev').onclick = () => (tau > 5 ? gotoDay(gi, di) : di > 0 ? gotoDay(gi, di - 1) : gotoDay(gi - 1, 99));
$('bNext').onclick = () => { if (di < replay.games[gi].days.length - 1) gotoDay(gi, di + 1); else if (gi < replay.games.length - 1) gotoDay(gi + 1, 0); };
$('bSound').onclick = () => { AU.on = !AU.on; if (AU.on) initAudio(); if (AU.master) AU.master.gain.value = AU.on ? 0.55 : 0; $('bSound').textContent = AU.on ? '音樂：開' : '音樂：關'; };
$('speed').onchange = (e) => (speed = +e.target.value);
$('selGame').onchange = (e) => gotoDay(+e.target.value, 0);
$('selReplay').onchange = (e) => loadReplayFile(e.target.value);
$('days').onclick = (e) => { const s = e.target.closest('span[data-d]'); if (s) gotoDay(gi, +s.dataset.d); };
addEventListener('keydown', (e) => { if (e.code === 'Space') { e.preventDefault(); $('bPlay').click(); } if (e.code === 'ArrowRight') $('bNext').click(); if (e.code === 'ArrowLeft') $('bPrev').click(); });
addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('drag'); });
addEventListener('dragleave', () => document.body.classList.remove('drag'));
addEventListener('drop', async (e) => { e.preventDefault(); document.body.classList.remove('drag'); const f = e.dataTransfer.files[0]; if (f) setReplay(JSON.parse(await f.text())); });
window.__nm = { sim: (sec) => { for (let t = 0; t < sec; t += 1 / 30) update(1 / 30, performance.now()); },
  goto: (g, d, t) => { gotoDay(g, d, t); }, pause: () => { playing = false; }, play: () => { playing = true; }, get tau() { return tau; }, set tau(v) { tau = v; } };

(async () => {
  requestAnimationFrame(frame);
  try {
    await loadModels();
    if (EMBED) {
      document.body.classList.add('embed');
      $('loadMsg').textContent = '';
      $('loading').firstChild.textContent = '夜市準備好了';
      if (parent !== window) parent.postMessage({ type: 'nm-ready' }, '*');
      return;
    }
    let list = [];
    try { list = await (await fetch(LIST_DIR + 'index.json?t=' + Date.now())).json(); } catch (e) { /* 沒有清單也沒關係 */ }
    $('selReplay').innerHTML = list.map((f) => `<option value="${f}">${f.replace('.json', '')}</option>`).join('') || '<option>（尚無重播）</option>';
    const first = QS.get('r') || list[0];
    if (first) { $('selReplay').value = first; await loadReplayFile(first); if (QS.get('speed')) { speed = +QS.get('speed'); $('speed').value = QS.get('speed'); } }
    else $('loadMsg').textContent = '找不到重播檔。請先執行 node arena.js official 或 node arena.js play，或把重播檔拖進來。';
    if (first) $('loading').classList.add('off');
  } catch (err) { $('loadMsg').textContent = '載入失敗：' + err.message; console.error(err); }
})();
