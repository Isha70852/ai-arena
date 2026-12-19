// 迴轉壽司大胃王 — 交卷靜態檢查（大小、匯出格式、禁用功能）。Node 與瀏覽器共用。
(function (G) {
  'use strict';
  const MAX_BYTES = 200 * 1024;
  const BANNED = [
    [/\brequire\s*\(/, 'require()'], [/\bimport\s*[\(\{\*"'a-zA-Z_$]/, 'import'], [/\bprocess\s*\./, 'process'],
    [/\beval\s*\(/, 'eval()'], [/\bnew\s+Function\b/, 'new Function'], [/\bfetch\s*\(/, 'fetch()'],
    [/\bXMLHttpRequest\b/, 'XMLHttpRequest'], [/\bWebSocket\b/, 'WebSocket'], [/\bimportScripts\b/, 'importScripts'],
    [/\bglobalThis\b/, 'globalThis'], [/\bsetTimeout\b|\bsetInterval\b/, '計時器（setTimeout / setInterval）'],
    [/\basync\s+(function|\(|[a-zA-Z_$])|\bawait\s/, 'async / await（decide 必須同步回傳）'],
  ];
  // 先拿掉註解與字串內容，避免誤判（例如註解裡寫到 require(）
  function strip(src) {
    return src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:\\'"`])\/\/.*$/gm, '$1')
      .replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, '""');
  }
  function checkSource(src) {
    const errors = [];
    let bytes = 0;
    for (let i = 0; i < src.length; i++) { const c = src.charCodeAt(i); bytes += c < 0x80 ? 1 : c < 0x800 ? 2 : 3; }
    if (bytes > MAX_BYTES) errors.push('檔案 ' + bytes + ' bytes，超過 200 KB 上限');
    if (!/\bexport\s+default\b/.test(src)) errors.push('找不到 export default（必須以 export default 匯出一個類別）');
    const code = strip(src).replace(/\bexport\s+default\b/, '');
    for (const [re, label] of BANNED) if (re.test(code)) errors.push('使用了禁止的功能：' + label);
    return { ok: errors.length === 0, errors: errors, bytes: bytes };
  }
  const API = { checkSource: checkSource, MAX_BYTES: MAX_BYTES };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.SUSHI_CHECK = API;
})(typeof self !== 'undefined' ? self : this);
