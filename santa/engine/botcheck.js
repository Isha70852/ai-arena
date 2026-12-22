// Bot 靜態檢查規則（Node 的 tools/check.js 與瀏覽器投稿頁共用）。
(function (root) {
  const MAX_BYTES = 50 * 1024;
  const RULES = [
    [/\brequire\s*\(/, '禁止 require()：不可使用任何模組或套件'],
    [/(^|[^.\w$])import\s*[\s({'"*]/, '禁止 import：不可使用任何模組或套件'],
    [/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|navigator\.|importScripts/, '禁止任何網路存取'],
    [/\beval\s*\(|\bnew\s+Function\b|\bFunction\s*\(/, '禁止動態產生程式碼（eval / Function）'],
    [/\bprocess\s*\.\s*(env|argv|binding|mainModule|versions|cwd|kill|dlopen)\b/, '只能使用 process.stdin / process.stdout'],
    [/\bglobalThis\s*\.\s*process\b|\bchild_process\b|\bWorker\s*\(/, '禁止存取宿主環境'],
    [/\bMath\s*\.\s*random\b/, '禁止 Math.random：請用 seed 自建確定性亂數'],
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
    return { ok: errors.length === 0, errors, bytes };
  }
  const api = { checkSource, MAX_BYTES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SantaBotCheck = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
