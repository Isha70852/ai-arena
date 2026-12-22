// 地圖生成器：依規則書第 3 章的分佈產生 100 戶家庭與 3 個暴風雪。
(function (root) {
  const RNG = (typeof module !== 'undefined' && module.exports) ? require('./rng.js') : root.SantaRNG;

  const ZONES = [
    { zone: 'rich', rMin: 10, rMax: 25, count: 30 },
    { zone: 'mid',  rMin: 25, rMax: 40, count: 40 },
    { zone: 'poor', rMin: 40, rMax: 50, count: 30 },
  ];
  const MIN_SPACING = 2.5; // 讓重播畫面中的房子不重疊

  function generateMap(seed) {
    const rng = RNG.mulberry32(RNG.hashSeed('santa-map:' + seed));
    const R = (a, b) => a + (b - a) * rng();
    const I = (a, b) => Math.floor(R(a, b + 1));
    const r1 = (v) => Math.round(v * 10) / 10;
    const houses = [];

    function place(z) {
      let best = null;
      for (let k = 0; k < 40; k++) {
        const ang = R(0, Math.PI * 2);
        const r = Math.sqrt(R(z.rMin * z.rMin, z.rMax * z.rMax));
        const x = r1(Math.min(99.5, Math.max(0.5, 50 + r * Math.cos(ang))));
        const y = r1(Math.min(99.5, Math.max(0.5, 50 + r * Math.sin(ang))));
        const ok = houses.every(h => Math.hypot(h.x - x, h.y - y) >= MIN_SPACING);
        best = { x, y };
        if (ok) break;
      }
      return best;
    }

    for (const z of ZONES) {
      for (let i = 0; i < z.count; i++) {
        const { x, y } = place(z);
        const h = { id: -1, zone: z.zone, x, y };
        if (z.zone === 'rich') {
          h.income = I(70, 100);
          if (rng() < 0.70) { h.behavior = I(-10, 0); h.giftsFromParents = I(5, 10); }
          else { h.behavior = I(1, 8); h.giftsFromParents = rng() < 1 / 3 ? I(0, 2) : I(4, 8); }
          h.giftWeight = I(8, 12); h.deliverTime = 8; h.hasCarrots = rng() < 0.10;
        } else if (z.zone === 'mid') {
          h.income = I(35, 69);
          if (rng() < 0.50) { h.behavior = I(-6, 0); h.giftsFromParents = I(1, 5); }
          else { h.behavior = I(1, 8); h.giftsFromParents = rng() < 0.15 ? 0 : I(1, 5); }
          h.giftWeight = I(4, 7); h.deliverTime = 3; h.hasCarrots = rng() < 0.45;
        } else {
          h.income = I(10, 40);
          if (rng() < 0.25) { h.behavior = I(-8, -1); } else { h.behavior = I(3, 10); }
          h.giftsFromParents = rng() < 0.80 ? 0 : 1;
          h.giftWeight = I(2, 4); h.deliverTime = 2; h.hasCarrots = rng() < 0.55;
        }
        const len = I(120, 240);
        h.sleepStart = I(0, 480 - len);
        h.sleepEnd = h.sleepStart + len;
        houses.push(h);
      }
    }
    // 打亂編號，避免 id 直接透露區域
    for (let i = houses.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [houses[i], houses[j]] = [houses[j], houses[i]];
    }
    houses.forEach((h, i) => { h.id = i; });

    const blizzards = [];
    for (let i = 0; i < 3; i++) {
      let x0, y0;
      do { x0 = R(15, 85); y0 = R(15, 85); } while (Math.hypot(x0 - 50, y0 - 50) < 20);
      const a = R(0, Math.PI * 2);
      blizzards.push({ x0: r1(x0), y0: r1(y0), vx0: Math.round(0.5 * Math.cos(a) * 1000) / 1000, vy0: Math.round(0.5 * Math.sin(a) * 1000) / 1000, radius: 15 });
    }
    return { seed: String(seed), houses, blizzards };
  }

  const api = { generateMap, ZONES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SantaMapGen = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
