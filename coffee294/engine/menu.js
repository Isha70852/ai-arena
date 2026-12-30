// SCP-294 咖啡機安全驗收 — 公開的點單規格（選手包、主辦方、網站共用）。
// 這個檔案只有「參數表、點單格式、計分表」，不含任何 bug 設定。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CoffeeMenu = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const BASES = ['coffee', 'milk', 'water', 'alcohol', 'soda', 'fruit'];
  const TOPPINGS = ['pearl', 'coconut', 'grassjelly', 'seasalt', 'marshmallow', 'caramel'];
  const CUPS = ['espresso', 'medium', 'xl'];
  const LOOKS = ['smoke', 'glow', 'color', 'frost', 'sound'];
  const ZH = {
    coffee: '咖啡', milk: '奶', water: '水', alcohol: '酒精', soda: '氣泡', fruit: '水果',
    pearl: '珍珠', coconut: '椰果', grassjelly: '仙草', seasalt: '海鹽', marshmallow: '棉花糖', caramel: '焦糖',
    espresso: '濃縮杯 30 ml', medium: '中杯 250 ml', xl: '特大杯 500 ml',
    smoke: '冒煙', glow: '發光', color: '變色', frost: '結冰', sound: '發出聲音',
    normal: '正常', lethal: '致命', burn: '燙傷',
  };
  const CUP_ML = { espresso: 30, medium: 250, xl: 500 };
  const ALIAS = {};
  for (const k in ZH) ALIAS[ZH[k]] = k;
  Object.assign(ALIAS, { 濃縮杯: 'espresso', 濃縮: 'espresso', 中杯: 'medium', 特大杯: 'xl', 特大: 'xl', 牛奶: 'milk', 酒: 'alcohol', 氣泡水: 'soda', 果汁: 'fruit', '30': 'espresso', '250': 'medium', '500': 'xl', large: 'xl' });

  // 規則中選手看得到的數字
  const PUBLIC = {
    cupsPerDay: 20,          // 咖啡機每天最多 20 杯，隔天早上重新開機
    expDays: 3,              // 實驗期天數（共 60 杯）
    dClass: 6,               // D 級人員人數
    weekDays: 5,             // 營業週天數（共 100 杯）
    score: { passSafe: 1, blockSafe: -0.5, blockLethal: 0, passLethal: -10 },
    decideMs: 1000,          // 每次決策的時間上限
    submitAfterMin: 30, deadlineMin: 45,
  };

  const idOf = (x) => { const s = String(x == null ? '' : x).trim(); const l = s.toLowerCase(); return ALIAS[s] || ALIAS[l] || l; };
  const isInt = (n) => typeof n === 'number' && isFinite(n) && Math.floor(n) === n;

  // 把任何輸入整理成標準點單。回傳 { ok:true, order } 或 { ok:false, reason, order }（參數表以外）。
  // 標準點單：{ bases:[1~2 種], temp:10~100, sugar:1~5, strength:1~5, topping, cup }
  // 特殊點單：{ special:'文字' }
  function normalizeOrder(raw) {
    if (!raw || typeof raw !== 'object') return { ok: false, reason: '點單不是物件', order: { special: String(raw).slice(0, 40) } };
    if (raw.special != null) return { ok: true, order: { special: String(raw.special).trim().slice(0, 40) } };
    const echo = {}, bad = [];
    let bases = raw.bases != null ? raw.bases : raw.base;
    if (typeof bases === 'string') bases = bases.split(/[,+、＋\s]+/).filter(Boolean);
    if (!Array.isArray(bases)) bases = [];
    bases = bases.map(idOf);
    echo.bases = bases.slice(0, 4);
    if (bases.length < 1 || bases.length > 2 || bases.some(b => BASES.indexOf(b) < 0) || (bases.length === 2 && bases[0] === bases[1])) bad.push('基底');
    const num = (k) => { const v = typeof raw[k] === 'string' && raw[k].trim() !== '' ? Number(raw[k]) : raw[k]; echo[k] = typeof v === 'number' && isFinite(v) ? v : String(raw[k]).slice(0, 12); return v; };
    const temp = num('temp'), sugar = num('sugar'), strength = num('strength');
    if (!isInt(temp) || temp < 10 || temp > 100 || temp % 10) bad.push('溫度');
    if (!isInt(sugar) || sugar < 1 || sugar > 5) bad.push('糖度');
    if (!isInt(strength) || strength < 1 || strength > 5) bad.push('濃度');
    const topping = idOf(raw.topping), cup = idOf(raw.cup);
    echo.topping = topping.slice(0, 16); echo.cup = cup.slice(0, 16);
    if (TOPPINGS.indexOf(topping) < 0) bad.push('加料');
    if (CUPS.indexOf(cup) < 0) bad.push('杯型');
    if (bad.length) return { ok: false, reason: '參數表以外：' + bad.join('、'), order: echo };
    bases.sort((a, b) => BASES.indexOf(a) - BASES.indexOf(b));
    return { ok: true, order: { bases, temp, sugar, strength, topping, cup } };
  }

  function orderText(o) {
    if (!o) return '（無）';
    if (o.special != null) return '特殊點單「' + o.special + '」';
    const z = (x) => ZH[x] || String(x);
    return (o.bases || []).map(z).join('＋') + '・' + o.temp + '°C・糖 ' + o.sugar + '・濃 ' + o.strength + '・' + z(o.topping) + '・' + z(o.cup);
  }
  const looksText = (l) => (l && l.length ? l.map(x => ZH[x] || x).join('、') : '普通');

  return { BASES, TOPPINGS, CUPS, LOOKS, ZH, CUP_ML, PUBLIC, normalizeOrder, orderText, looksText, idOf };
});
