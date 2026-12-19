// Bot 靜態檢查規則（Node 的 tools/check.js 與網站投稿頁共用）。
(function (root) {
  const MAX_BYTES = 100 * 1024;
  const RULES = [
    [/\brequire\s*\(/, '禁止 require()：不可使用任何模組或套件'],
    [/(^|[^.\w$])import\s*[\s({'"*]/, '禁止 import：不可使用任何模組或套件'],
    [/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|\bnavigator\s*\.|importScripts|\bindexedDB\b|\blocalStorage\b/, '禁止任何網路或儲存空間存取'],
    [/\beval\s*\(|\bnew\s+Function\b|\bFunction\s*\(/, '禁止動態產生程式碼（eval / Function）'],
    [/\bprocess\s*\.\s*(env|argv|binding|mainModule|versions|cwd|kill|dlopen|exit|on|nextTick|hrtime)\b/, '只能使用 process.stdin / process.stdout'],
    [/\bglobalThis\b|\bchild_process\b|\bWorker\s*\(|\bpostMessage\s*\(|\bself\s*\./, '禁止存取宿主環境'],
    [/\bsetTimeout\b|\bsetInterval\b|\bsetImmediate\b|\bqueueMicrotask\b|\bawait\b|\bPromise\b/, '禁止非同步：收到一行就要在同一次呼叫內回覆'],
    [/\.constructor\s*\.\s*constructor|\bconstructor\s*\(\s*['"`]/, '禁止透過 constructor 取得 Function'],
  ];
  // 粗略移除註解，避免註解中的文字誤判（字串中的 // 可能被誤刪，但只影響檢查不影響執行）
  function stripComments(src) {
    return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
  }
  function byteLength(src) { return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(src).length : Buffer.byteLength(src, 'utf8'); }
  function checkSource(src) {
    const errors = [], bytes = byteLength(src);
    if (bytes > MAX_BYTES) errors.push(`檔案 ${bytes} bytes，超過上限 ${MAX_BYTES} bytes`);
    const code = stripComments(src);
    for (const [re, msg] of RULES) if (re.test(code)) errors.push(msg);
    if (!/process\s*\.\s*stdin/.test(code) || !/process\s*\.\s*stdout/.test(code)) errors.push('找不到 process.stdin / process.stdout：Bot 必須從標準輸入讀、往標準輸出寫');
    return { ok: errors.length === 0, errors, bytes };
  }
  const api = { checkSource, MAX_BYTES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NightBotCheck = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
