// 迴轉壽司大胃王 — 網站主程式：分頁、播放器、榜單、選手頁、試玩（貼上 JS／人類下場）、錄影模式。
(function () {
  'use strict';
  const D = window.ARENA_DATA, E = window.SUSHI, View = window.SushiView;
  const $ = (s) => document.querySelector(s), $$ = (s) => Array.from(document.querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const Q = new URLSearchParams(location.search), RECORD = Q.get('record') === '1';
  const TURN_MS = 600;
  const roster = {}; D.roster.forEach(r => { roster[r.id] = r; });
  const view = new View($('#stage'), D);
  const P = { T: 0, playing: false, speed: 1, liveMax: null, last: 0, onEnd: null };

  // ---------- 參賽者資料 ----------
  function botInfo(id) {
    if (D.baselines[id]) return { id, name: D.baselines[id].name, model: D.baselines[id].model, source: D.baselines[id].source, kind: 'baseline', emoji: id === 'weak' ? '🙂' : '🧐' };
    if (D.entries[id]) return { id, name: D.entries[id].name, model: D.entries[id].model, source: D.entries[id].source, notes: D.entries[id].notes, kind: 'entry' };
    return null;
  }
  function faceHtml(id) {
    return roster[id] ? '<img class="face" src="assets/chars/' + id + '_face.webp" alt="">' : '<span class="face">' + (id === 'weak' ? '🙂' : id === 'mid' ? '🧐' : id === 'human' ? '😋' : '🤖') + '</span>';
  }
  const dispName = (seat) => (roster[seat.id] ? roster[seat.id].short : seat.name || seat.id);

  // ---------- 分頁 ----------
  function go(page) {
    $$('.page').forEach(p => p.classList.toggle('on', p.id === 'page-' + page));
    $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.page === page));
    const slot = $('#page-' + page + ' .stage-slot');
    if (slot) slot.appendChild($('#stage-block')); else P.playing = false;
    if (page === 'watch' && (!view.R || view.fromPlay)) loadReplay(0);
    try { if (location.hash !== '#' + page) history.replaceState(null, '', '#' + page); } catch (e) { /* file:// 等環境不支援就略過 */ }
    syncUi();
  }
  $$('#nav button').forEach(b => b.addEventListener('click', () => go(b.dataset.page)));
  $$('[data-go]').forEach(b => b.addEventListener('click', () => { go(b.dataset.go); if (b.dataset.human) { setSeat(0, 'human'); } }));

  // ---------- 播放器 ----------
  function maxT() { return P.liveMax !== null ? P.liveMax : view.length(); }
  function frame(ts) {
    const dt = Math.min(100, ts - (P.last || ts)); P.last = ts;
    if (P.playing && view.R) {
      P.T += dt / TURN_MS * P.speed;
      if (P.T >= maxT()) { P.T = maxT(); if (P.liveMax === null) { P.playing = false; if (P.onEnd) { const f = P.onEnd; P.onEnd = null; f(); } } }
      syncUi();
    }
    try { view.draw(P.T); } catch (e) { if (!frame.warned) { frame.warned = true; console.error(e); } }
    requestAnimationFrame(frame);
  }
  function syncUi() {
    const n = view.R ? view.R.turns.length : 0;
    $('#c-play').textContent = P.playing ? '⏸' : '▶';
    $('#c-seek').max = Math.max(1, view.length()); $('#c-seek').value = P.T;
    $('#c-label').textContent = n ? (P.T >= n ? '結算' : '回合 ' + (Math.floor(P.T) + 1) + ' / ' + view.cfg.MAX_TURNS) : '—';
  }
  function seek(t) { P.T = Math.max(0, Math.min(maxT(), t)); syncUi(); }
  $('#c-play').addEventListener('click', () => { if (!view.R) return; if (P.T >= maxT() && P.liveMax === null) P.T = 0; P.playing = !P.playing; syncUi(); });
  $('#c-first').addEventListener('click', () => seek(0));
  $('#c-prev').addEventListener('click', () => { P.playing = false; seek(Math.ceil(P.T - 1e-6) - 1); });
  $('#c-next').addEventListener('click', () => { P.playing = false; seek(Math.floor(P.T + 1e-6) + 1); });
  $('#c-seek').addEventListener('input', (e) => { if (P.liveMax !== null) return; P.playing = false; seek(+e.target.value); });
  $('#c-speed').addEventListener('change', (e) => { P.speed = +e.target.value; });
  document.addEventListener('keydown', (e) => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (human.waiting && { e: 'EAT', w: 'WAIT', t: 'TEA' }[e.key.toLowerCase()]) { human.answer({ e: 'EAT', w: 'WAIT', t: 'TEA' }[e.key.toLowerCase()]); e.preventDefault(); return; }
    if (!$('#stage-block').offsetParent) return;
    if (e.key === ' ') { $('#c-play').click(); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') $('#c-prev').click(); else if (e.key === 'ArrowRight') $('#c-next').click();
  });
  function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  const fileBase = () => 'sushi_' + (view.R ? String(view.R.seed).replace(/[^\w-]/g, '') + '_' + view.R.seats.map(s => s.id).join('-') : 'replay');
  $('#c-shot').addEventListener('click', () => $('#stage').toBlob(b => download(fileBase() + '_T' + String(Math.floor(P.T)).padStart(3, '0') + '.png', b)));
  $('#c-save').addEventListener('click', () => { if (view.R && view.R.final) download(fileBase() + '.json', new Blob([JSON.stringify(view.R)], { type: 'application/json' })); });
  $('#c-file').addEventListener('change', (e) => {
    const f = e.target.files[0]; if (!f) return;
    f.text().then(t => { const R = JSON.parse(t); if (!R.turns || !R.config) throw new Error('不是回放檔'); showReplay(R, f.name.replace(/\.json$/, ''), false); $$('.ritem').forEach(x => x.classList.remove('on')); }).catch(err => alert('讀取失敗：' + err.message));
    e.target.value = '';
  });
  $('#c-rec').addEventListener('click', () => {
    if (!view.R || !view.R.final || !window.MediaRecorder) return;
    const btn = $('#c-rec'), stream = $('#stage').captureStream(60);
    // 優先輸出 MP4（H.264，剪輯軟體可直接匯入）；瀏覽器不支援才退回 WebM
    const mime = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m));
    const ext = /mp4/.test(mime) ? 'mp4' : 'webm';
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 16e6 }), chunks = [];
    rec.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data); };
    rec.onstop = () => { download(fileBase() + '_' + P.speed + 'x.' + ext, new Blob(chunks, { type: mime.split(';')[0] })); btn.textContent = '錄影'; btn.disabled = false; };
    btn.textContent = '錄影中…'; btn.disabled = true;
    P.T = 0; P.playing = true; P.onEnd = () => setTimeout(() => rec.stop(), 300); rec.start(); syncUi();
  });

  function showReplay(R, title, fromPlay) {
    view.setReplay(R, title); view.youSeat = -1; view.fromPlay = !!fromPlay; view.preload();
    P.liveMax = null; P.T = 0; P.playing = !RECORD; syncUi();
  }
  function loadReplay(i) {
    const r = D.replays[i]; if (!r) return;
    showReplay(r.replay, r.title, false);
    $$('.ritem').forEach((x, j) => x.classList.toggle('on', j === i));
  }
  function buildReplayList() {
    $('#replay-list').innerHTML = D.replays.map((r, i) => '<div class="ritem" data-i="' + i + '"><b>' + esc(r.title) + '</b><small>' +
      r.replay.final.rank.map(s => esc(dispName(r.replay.seats[s])) + ' ' + r.replay.final.scores[s]).join('　') + '</small></div>').join('') || '<div class="empty">還沒有回放</div>';
    $$('.ritem').forEach(x => x.addEventListener('click', () => loadReplay(+x.dataset.i)));
  }

  // ---------- 榜單 ----------
  function buildBoard() {
    const S = D.results;
    if (!S) {
      $('#board-title').textContent = '參賽選手';
      $('#board').innerHTML = '<div class="empty">正式賽還沒開打。下面是本屆參賽的 ' + D.roster.length + ' 位選手；「觀戰」頁目前放的是基準機器人的示範對局。</div><div class="roster-grid">' +
        D.roster.map(r => '<div class="pcard" style="cursor:default">' + faceHtml(r.id) + '<div><b>' + esc(r.short) + '</b><small>' + esc(r.model) + '</small></div></div>').join('') + '</div>';
      return;
    }
    const rows = S.table.map(t => '<tr class="click ' + (t.kind === 'baseline' ? 'baseline' : '') + '" data-id="' + t.id + '"><td><span class="rank r' + (t.rank || 0) + '">' + (t.rank || '－') + '</span></td>' +
      '<td><div class="who">' + faceHtml(t.id) + '<div>' + esc(t.name) + (t.kind === 'baseline' ? '<span class="tag">基準陪榜</span>' : '') + (t.backup ? '<span class="tag">備份版</span>' : '') + '<small>' + esc(t.model) + '</small></div></div></td>' +
      '<td class="num"><b>' + t.points.toFixed(1) + '</b></td><td class="num">' + t.avgPoints.toFixed(2) + '</td><td class="num">' + t.places.join(' / ') + '</td><td class="num">' + Math.round(t.avgScore) + '</td>' +
      '<td class="num">' + t.seatAvg.map(Math.round).join(' / ') + '</td><td class="num">' + t.perGame.combos.toFixed(1) + '</td><td class="num">' + t.perGame.teas.toFixed(1) + '</td><td class="num">' + t.perGame.steals.toFixed(2) + '</td></tr>').join('');
    $('#board').innerHTML = '<div class="table-wrap"><table><thead><tr><th>名次</th><th>選手</th><th class="num">Block 積分</th><th class="num">平均積分</th><th class="num">第 1 / 2 / 3 / 4 名</th><th class="num">單局均分</th><th class="num">各座位均分（1～4 號位）</th><th class="num">三色 / 局</th><th class="num">喝茶 / 局</th><th class="num">截胡 / 局</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="hint">共 ' + S.blocks + ' 個 Block（' + S.games + ' 局）：每 4 位選手用同一個種子打 4 局、輪流坐遍四個座位，依 4 局總分排名次，第 1～4 名各得 4 / 2 / 1 / 0 分。基準機器人陪榜、不佔名次。' +
      (S.dnf && S.dnf.length ? '　失格：' + S.dnf.map(d => esc(d.name)).join('、') : '') + '</p>';
    $$('#board tr.click').forEach(tr => tr.addEventListener('click', () => { go('players'); showPlayer(tr.dataset.id); }));
  }

  // ---------- 選手頁 ----------
  function buildPlayers() {
    const ids = (D.results ? D.results.table.map(t => t.id) : Object.keys(D.entries).concat(Object.keys(D.baselines)));
    $('#player-grid').innerHTML = ids.map(id => { const b = botInfo(id); if (!b) return ''; const t = D.results && D.results.table.find(x => x.id === id);
      return '<div class="pcard" data-id="' + id + '">' + faceHtml(id) + '<div><b>' + esc(b.name) + '</b><small>' + esc(b.model) + '</small><small>' + (t ? (t.rank ? '第 ' + t.rank + ' 名 · ' : '陪榜 · ') + t.points.toFixed(1) + ' 分' : b.kind === 'baseline' ? '基準機器人' : '') + '</small></div></div>'; }).join('');
    $$('#player-grid .pcard').forEach(c => c.addEventListener('click', () => showPlayer(c.dataset.id)));
    if (!Object.keys(D.entries).length) $('#player-grid').insertAdjacentHTML('beforebegin', '<div class="empty" style="margin-bottom:12px">選手交卷並完成正式賽後，這裡會放上每位選手的成績、機器人原始碼與開發筆記。目前可以先看兩支基準機器人。</div>');
  }
  function showPlayer(id) {
    const b = botInfo(id); if (!b) return;
    $$('#player-grid .pcard').forEach(c => c.classList.toggle('on', c.dataset.id === id));
    const t = D.results && D.results.table.find(x => x.id === id), st = (k, v) => '<div class="stat"><small>' + k + '</small><b>' + v + '</b></div>';
    let h = '<div><div class="who">' + faceHtml(id) + '<div><b style="font-size:1.4rem">' + esc(b.name) + '</b><small>' + esc(b.model) + '</small></div></div>';
    if (t) h += '<div class="stats">' + st('名次', t.rank || '陪榜') + st('Block 積分', t.points.toFixed(1)) + st('單局均分', Math.round(t.avgScore)) + st('第 1 名次數', t.places[0] + ' / ' + t.blocks) +
      st('各座位均分', t.seatAvg.map(Math.round).join(' / ')) + st('每局吃幾盤', t.perGame.plates.toFixed(1)) + st('三色 / 局', t.perGame.combos.toFixed(1)) + st('喝茶 / 局', t.perGame.teas.toFixed(1)) +
      st('過燙硬吃 / 局', t.perGame.hotEats.toFixed(2)) + st('自己訂單吃到', (t.ownSpecialRate * 100).toFixed(0) + '%') + st('截胡 / 局', t.perGame.steals.toFixed(2)) + st('decide 平均', t.timing.avgMs.toFixed(2) + ' ms') + '</div>';
    h += '<div class="tabs">' + (b.notes ? '<button data-tab="notes" class="on">開發筆記</button>' : '') + '<button data-tab="src"' + (b.notes ? '' : ' class="on"') + '>機器人原始碼</button><button id="try-bot">拿這支去試玩</button></div>';
    h += (b.notes ? '<article class="md" data-pane="notes">' + md(b.notes) + '</article>' : '') + '<pre class="src" data-pane="src"' + (b.notes ? ' hidden' : '') + '>' + esc(b.source) + '</pre></div>';
    $('#player-detail').innerHTML = h;
    $$('#player-detail [data-tab]').forEach(x => x.addEventListener('click', () => { $$('#player-detail [data-tab]').forEach(y => y.classList.toggle('on', y === x)); $$('#player-detail [data-pane]').forEach(p => { p.hidden = p.dataset.pane !== x.dataset.tab; }); }));
    $('#try-bot').addEventListener('click', () => { $('#code').value = b.source; go('play'); });
    $('#player-detail').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // ---------- 迷你 Markdown ----------
  function md(src) {
    const inline = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
    const L = src.replace(/\r/g, '').split('\n'), out = [];
    let i = 0;
    while (i < L.length) {
      const l = L[i];
      if (/^```/.test(l)) { const buf = []; i++; while (i < L.length && !/^```/.test(L[i])) buf.push(L[i++]); i++; out.push('<pre><code>' + esc(buf.join('\n')) + '</code></pre>'); continue; }
      if (/^\|/.test(l) && /^\|[\s:|-]+\|?\s*$/.test(L[i + 1] || '')) {
        const cells = (r) => r.replace(/^\||\|\s*$/g, '').split('|').map(c => inline(c.trim()));
        let h = '<table><thead><tr>' + cells(l).map(c => '<th>' + c + '</th>').join('') + '</tr></thead><tbody>'; i += 2;
        while (i < L.length && /^\|/.test(L[i])) h += '<tr>' + cells(L[i++]).map(c => '<td>' + c + '</td>').join('') + '</tr>';
        out.push(h + '</tbody></table>'); continue;
      }
      let m;
      if ((m = l.match(/^(#{1,4})\s+(.*)/))) { out.push('<h' + m[1].length + '>' + inline(m[2]) + '</h' + m[1].length + '>'); i++; continue; }
      if (/^>\s?/.test(l)) { const buf = []; while (i < L.length && /^>\s?/.test(L[i])) buf.push(inline(L[i++].replace(/^>\s?/, ''))); out.push('<blockquote>' + buf.join('<br>') + '</blockquote>'); continue; }
      if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
        const ord = /^\s*\d+\./.test(l), buf = [];
        while (i < L.length && (/^\s*([-*]|\d+\.)\s+/.test(L[i]) || (/^\s{2,}\S/.test(L[i]) && buf.length))) { if (/^\s*([-*]|\d+\.)\s+/.test(L[i])) buf.push(inline(L[i].replace(/^\s*([-*]|\d+\.)\s+/, ''))); else buf[buf.length - 1] += '<br>' + inline(L[i].trim()); i++; }
        out.push((ord ? '<ol>' : '<ul>') + buf.map(x => '<li>' + x + '</li>').join('') + (ord ? '</ol>' : '</ul>')); continue;
      }
      if (!l.trim()) { i++; continue; }
      const buf = []; while (i < L.length && L[i].trim() && !/^(#{1,4}\s|```|\||>|\s*([-*]|\d+\.)\s)/.test(L[i])) buf.push(inline(L[i++]));
      out.push('<p>' + buf.join('<br>') + '</p>');
    }
    return out.join('\n');
  }

  // ---------- 試玩 ----------
  const seatSel = [];
  function buildSeatConfig() {
    const opts = [['code', '我的程式碼'], ['human', '人類（我自己吃）'], ['weak', '路人甲（弱基準）'], ['mid', '老饕（中基準）']].concat(Object.keys(D.entries).map(id => [id, D.entries[id].name]));
    const def = ['code', 'mid', 'mid', 'weak'];
    $('#seat-config').innerHTML = [0, 1, 2, 3].map(s => '<label class="row">' + (s + 1) + ' 號位' + (s === 0 ? '（最上游）' : '') + ' <select data-seat="' + s + '">' + opts.map(o => '<option value="' + o[0] + '"' + (o[0] === def[s] ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select></label>').join('');
    $$('#seat-config select').forEach(x => { seatSel[+x.dataset.seat] = x; });
  }
  function setSeat(s, v) { seatSel[s].value = v; }
  const msg = (t, err) => { $('#play-msg').textContent = t; $('#play-msg').classList.toggle('err', !!err); };
  $('#load-weak').addEventListener('click', () => { $('#code').value = D.template; });
  $('#load-mid').addEventListener('click', () => { $('#code').value = D.baselines.mid.source; });
  $('#check-code').addEventListener('click', () => { const r = window.SUSHI_CHECK.checkSource($('#code').value); msg(r.ok ? '✓ 格式檢查通過（' + r.bytes + ' bytes）' : '✗ ' + r.errors.join('\n✗ '), !r.ok); });

  // 人類玩家
  const human = { waiting: null, timer: null, answer(a) { if (!this.waiting) return; const f = this.waiting; this.waiting = null; clearInterval(this.timer); $('#human-count').textContent = ''; $$('.human-btns button').forEach(b => { b.disabled = true; }); f({ action: a, ms: 0, fault: null }); } };
  $$('.human-btns button').forEach(b => b.addEventListener('click', () => human.answer(b.dataset.act)));
  function humanInfo(state) {
    const cfg = view.cfg, me = state.players[state.myId], pos = state.seatPositions[state.myId], chip = (p) => (p ? '<span class="chip ' + p.color + '">' + cfg.MENU[p.id].name + (p.special ? '★' : '') + (p.isHot && p.age <= cfg.HOT_AGE ? '♨' : '') + '</span>' : '<span class="chip">空</span>');
    const cur = state.belt[pos], pv = E.previewEat(cfg, me, cur);
    let h = '<b>第 ' + (state.turn + 1) + ' 回合　面前：</b>' + chip(cur);
    if (pv) h += pv.fits ? '　吃了 <b>+' + pv.total + '</b> 分' + (pv.mult < 1 ? '（疲勞 ×' + pv.mult + '）' : '') + (pv.combo ? '（含三色 +' + cfg.COMBO_BONUS + '）' : '') + '、胃 +' + cur.vol + '、休息 ' + pv.cd + ' 回合' + (pv.hot ? '（過燙！）' : '') : '　<b style="color:#FF9B93">撐不下（胃 ' + me.fullness + ' + ' + cur.vol + ' > ' + cfg.MAX_FULLNESS + '）</b>';
    const up = []; for (let k = 1; k <= 5; k++) up.push(pos - k >= 0 ? chip(state.belt[pos - k]) : '<span class="chip">？</span>');
    h += '<br>接下來會到面前：' + up.join('') + '<br>胃 ' + me.fullness + ' / ' + cfg.MAX_FULLNESS + '　三色進度 ' + (me.comboColors.length + me.comboWild) + ' / 3' + (state.upcomingSpecials.length ? '　下一回合特製訂單送往 ' + (state.upcomingSpecials[0].targetSeat + 1) + ' 號位' + (state.upcomingSpecials[0].targetSeat === state.myId ? '（就是你！）' : '') : '');
    $('#human-info').innerHTML = h;
  }
  function humanBot(realtime) {
    return {
      init() { return Promise.resolve({ ok: true, ms: 0 }); },
      decide(state) {
        return new Promise(res => {
          humanInfo(state); human.waiting = res; $$('.human-btns button').forEach(b => { b.disabled = false; });
          if (realtime) { let left = 20; $('#human-count').textContent = '2.0 秒'; human.timer = setInterval(() => { left--; $('#human-count').textContent = (left / 10).toFixed(1) + ' 秒'; if (left <= 0) human.answer('WAIT'); }, 100); }
        });
      },
    };
  }
  let session = 0, liveBots = [];
  const until = (cond) => new Promise(res => { const f = () => (cond() ? res() : requestAnimationFrame(f)); f(); });
  async function startGame() {
    const my = ++session; human.waiting = null; clearInterval(human.timer); liveBots.forEach(b => b.terminate && b.terminate()); liveBots = [];
    const kinds = seatSel.map(s => s.value), code = $('#code').value, hasHuman = kinds.indexOf('human') >= 0;
    if (kinds.filter(k => k === 'human').length > 1) return msg('人類座位最多一個。', true);
    if (kinds.indexOf('code') >= 0) { const r = window.SUSHI_CHECK.checkSource(code); if (!r.ok) return msg('✗ 你的程式碼沒通過格式檢查：\n' + r.errors.join('\n'), true); }
    const seed = $('#seed').value.trim() || String(Math.floor(Math.random() * 1e9));
    const seats = kinds.map(k => (k === 'code' ? { id: 'custom', name: '我的機器人', kind: 'custom' } : k === 'human' ? { id: 'human', name: '你', kind: 'human' } : { id: k, name: botInfo(k).name, kind: botInfo(k).kind }));
    const bots = kinds.map(k => (k === 'human' ? humanBot($('#human-mode').value === 'real') : window.SUSHI_WORKER.makeWorkerBot(k === 'code' ? code : botInfo(k).source)));
    liveBots = bots; $('#play-result').innerHTML = ''; $('#human-panel').hidden = !hasHuman; $('#start').disabled = true;
    msg('種子 ' + seed + (hasHuman ? '　｜　輪到你時按 E 吃、W 等、T 喝茶（也可以按下方按鈕）' : '　｜　計算中…'));
    let R = null;
    try {
      if (!hasHuman) R = await E.runGameAsync(seed, bots, { seats, cancelled: () => my !== session });
      else {
        const live = { turns: [] };
        R = await E.runGameAsync(seed, bots, {
          seats, cancelled: () => my !== session,
          onCreate: (g) => { Object.assign(live, g.replay, { turns: [], final: null }); view.setReplay(live, '你的對局　種子 ' + seed); view.fromPlay = true; view.youSeat = kinds.indexOf('human'); view.preload(); P.T = 0; P.liveMax = 0; P.playing = true; $('#stage-block').scrollIntoView({ behavior: 'smooth', block: 'center' }); },
          onBegin: async (g) => { live.turns[g.turn] = Object.assign({}, g.cur, { players: null }); P.liveMax = g.turn + View.P_ACT - 0.03; P.playing = true; await until(() => P.T >= P.liveMax || my !== session); },
          onTurn: async (rec, g) => { live.turns[g.turn] = rec; view.beltCache[g.turn] = null; P.liveMax = g.turn + 1; P.playing = true; await until(() => P.T >= P.liveMax - 0.02 || my !== session); },
        });
      }
    } catch (e) { msg('✗ 執行失敗：' + (e.message || e), true); }
    bots.forEach(b => b.terminate && b.terminate()); $('#start').disabled = false;
    if (!R || my !== session) return;
    $('#human-panel').hidden = true;
    if (hasHuman) { view.R.final = R.final; view.R.timing = R.timing; P.liveMax = null; P.playing = true; }
    else { showReplay(R, '試玩對局　種子 ' + seed, true); $('#stage-block').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    view.R = hasHuman ? Object.assign(view.R, { turns: R.turns }) : view.R;
    // 結果表
    const order = R.final.rank, rows = order.map((s, r) => { const st = R.final.stats[s], tm = R.timing[s];
      return '<tr><td>' + (r + 1) + '</td><td>' + (s + 1) + ' 號位 ' + esc(seats[s].name) + '</td><td class="num"><b>' + R.final.scores[s] + '</b></td><td class="num">' + st.plates + '</td><td class="num">' + st.combos + '</td><td class="num">' + st.teas + '</td><td class="num">' + st.hotEats + '</td><td class="num">' + st.ownSpecials + ' / ' + st.targetedSpecials + '</td><td class="num">' + st.steals + '</td>' +
        '<td class="num">' + (seats[s].kind === 'human' ? '—' : tm.avgMs.toFixed(2) + ' / ' + tm.maxMs.toFixed(1)) + '</td><td>' + (st.forced ? '停擺（' + st.forced + '）' : '') + (st.timeouts ? ' 超時 ' + st.timeouts : '') + (st.errors ? ' 例外 ' + st.errors + (tm.lastError ? '：' + esc(tm.lastError) : '') : '') + (st.badActions ? ' 不合法動作 ' + st.badActions : '') + '</td></tr>'; }).join('');
    $('#play-result').innerHTML = '<div class="table-wrap"><table><thead><tr><th>名次</th><th>座位</th><th class="num">分數</th><th class="num">盤數</th><th class="num">三色</th><th class="num">喝茶</th><th class="num">過燙硬吃</th><th class="num">自己的訂單</th><th class="num">截胡</th><th class="num">decide 平均 / 最大 ms</th><th>狀況</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    msg('種子 ' + seed + '　｜　完成。可用播放器重看，或按「回放檔」存下這一局。');
  }
  $('#start').addEventListener('click', startGame);

  // ---------- 啟動 ----------
  $('#code').value = D.template;
  $('#rules').innerHTML = md(D.rules);
  buildBoard(); buildReplayList(); buildPlayers(); buildSeatConfig();
  view.onAsset = () => {};
  if (RECORD) {
    // 錄影模式：?record=1&r=<回放編號>&speed=<倍速>&fps=60　畫布固定 1920×1080，時間每幀固定前進，不受電腦效能影響。
    // 外部工具可呼叫 window.RECORDER.frame(n) 逐格繪製後擷取 canvas（toDataURL），或直接用螢幕錄影錄自動播放。
    document.body.classList.add('record'); $('main').appendChild($('#stage-block'));
    const r = D.replays[+(Q.get('r') || 0)] || D.replays[0], fps = +(Q.get('fps') || 60), speed = +(Q.get('speed') || 1), hold = +(Q.get('hold') || 1);
    view.setReplay(r.replay, r.title);
    const perFrame = 1000 / fps / TURN_MS * speed, total = Math.ceil(view.length() / perFrame) + Math.round(hold * fps);
    const tOf = (n) => Math.max(0, n - Math.round(hold * fps)) * perFrame;
    window.RECORDER = { ready: false, fps, totalFrames: total, frame(n) { view.draw(tOf(n)); return n < total; }, dataURL: (type, q) => $('#stage').toDataURL(type || 'image/png', q) };
    view.preload().then(() => { window.RECORDER.ready = true; let n = 0; const step = () => { view.draw(tOf(n)); if (n < total && Q.get('auto') !== '0') { n++; requestAnimationFrame(step); } }; step(); });
  } else {
    const fromHash = () => { const p = (location.hash || '#home').slice(1).replace(/[^a-z]/g, ''); go($('#page-' + p) ? p : 'home'); };
    fromHash(); window.addEventListener('hashchange', fromHash);
    requestAnimationFrame(frame);
  }
})();
