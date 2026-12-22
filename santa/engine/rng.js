// 確定性亂數：同一個種子字串永遠產生同一張地圖。Node 與瀏覽器共用。
(function (root) {
  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    for (const ch of String(str)) {
      h ^= ch.codePointAt(0);
      h = Math.imul(h, 16777619);
    }
    h ^= h >>> 16; h = Math.imul(h, 2246822507); h ^= h >>> 13;
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const api = { hashSeed, mulberry32 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SantaRNG = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
