// 入口頁：讀 games.js 畫出比賽卡片（文字一律用 textContent）
(function () {
  var grid = document.getElementById('grid'), list = window.ARENA_GAMES || [];
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  list.forEach(function (g) {
    if (!/^[a-z0-9-]+$/.test(g.slug)) return;
    var a = el('a', 'card'); a.href = g.slug + '/index.html';
    var c = el('div', 'cover', g.cover ? '' : g.title); if (g.cover && /^covers\/[a-z0-9-]+\.jpg$/.test(g.cover)) c.style.backgroundImage = 'url("' + g.cover + '")';
    var b = el('div', 'body'); b.appendChild(el('h2', '', g.title)); b.appendChild(el('div', 'en', g.en)); b.appendChild(el('div', '', g.blurb));
    var m = el('div', 'meta'); m.appendChild(el('span', '', g.date)); m.appendChild(el('span', '', g.players + ' 位選手')); m.appendChild(el('span', 'go', '進入比賽'));
    b.appendChild(m); a.appendChild(c); a.appendChild(b); grid.appendChild(a);
  });
  if (!list.length) grid.appendChild(el('p', '', '還沒有比賽。'));
})();
