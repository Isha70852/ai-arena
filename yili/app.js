// 以「理」服人 — 網站主程式：分頁、播放器、貼碼試玩、截圖與錄影。
// 安全原則：任何來自機器人、回放檔、筆記、選手名稱、貼上的程式碼的文字，都只經過 textContent 或 Canvas 進到頁面。
(function () {
  'use strict';
  const D = window.ARENA_DATA || { replays: [], entries: {}, baselines: {}, players: [], results: null, rules: '', template: '' };
  const E = window.YILI, VIEW = window.YILI_VIEW, GAME = '以理服人';
  const $ = (s) => document.querySelector(s);
  function el(tag, props, kids) {
    const n = document.createElement(tag);
    if (props) for (const k in props) { if (k === 'text') n.textContent = props[k]; else if (k === 'class') n.className = props[k]; else if (k === 'style') n.style.cssText = props[k]; else if (k === 'on') for (const ev in props.on) n.addEventListener(ev, props.on[ev]); else n.setAttribute(k, props[k]); }
    if (kids) for (const c of kids) if (c !== null && c !== undefined) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    return n;
  }
  const clear = (n) => { while (n.firstChild) n.removeChild(n.firstChild); };
  const safeColor = (c) => (/^#[0-9a-fA-F]{6}$/.test(c || '') ? c : '#888888');
  const pct = (x) => (x * 100).toFixed(0) + '%';

  // ---------- 網址參數（只接受白名單格式） ----------
  const Q = new URLSearchParams(location.search);
  const qNum = (k, lo, hi) => { const v = Q.get(k); if (v === null || !/^\d+(\.\d+)?$/.test(v)) return null; const n = +v; return n >= lo && n <= hi ? n : null; };
  const qFlag = (k) => (Q.get(k) === '1' ? true : Q.get(k) === '0' ? false : null);
  const P = { replay: qNum('replay', 0, 999), t: qNum('t', 0, 600), record: qFlag('record') === true, speed: qNum('speed', 0.1, 8), slowmo: qFlag('slowmo'), debug: qFlag('debug'), hold: qNum('hold', 0, 30) };

  // ---------- 播放器 ----------
  const view = VIEW.create($('#cv'));
  const pl = { t: 0, playing: false, speed: P.speed || 1, last: 0, meta: null, onEnd: null };
  if (P.slowmo !== null) { view.opts.slowmo = P.slowmo; $('#opt-slowmo').checked = P.slowmo; }
  if (P.debug !== null) { view.opts.debug = P.debug; $('#opt-debug').checked = P.debug; }
  function msg(s) { $('#stage-msg').textContent = s || ''; }
  function loadReplay(R, t0) {
    try { view.load(R); } catch (e) { msg(String(e.message || e)); return false; }
    pl.t = Math.min(t0 || 0, view.duration); pl.playing = false; msg(''); syncUi(); view.draw(pl.t); return true;
  }
  function syncUi() {
    $('#btn-play').textContent = pl.playing ? '暫停' : pl.t >= view.duration - 1e-6 && view.duration ? '重播' : '播放';
    $('#scrub').value = view.duration ? Math.round(pl.t / view.duration * 1000) : 0;
    $('#time').textContent = pl.t.toFixed(1) + ' / ' + view.duration.toFixed(1);
  }
  function tick(now) {
    const dt = Math.min(0.05, (now - pl.last) / 1000); pl.last = now;
    if (pl.playing && view.R) {
      pl.t += dt * pl.speed * view.slowFactor(pl.t);
      if (pl.t >= view.duration) { pl.t = view.duration; pl.playing = false; if (pl.onEnd) { const f = pl.onEnd; pl.onEnd = null; f(); } }
      view.draw(pl.t); syncUi();
    }
    requestAnimationFrame(tick);
  }
  function play() { if (!view.R) return; if (pl.t >= view.duration - 1e-6) pl.t = 0; pl.playing = true; syncUi(); }
  function pause() { pl.playing = false; syncUi(); }
  function seek(t) { pl.t = Math.max(0, Math.min(view.duration, t)); view.draw(pl.t); syncUi(); }
  $('#btn-play').addEventListener('click', () => (pl.playing ? pause() : play()));
  $('#btn-back').addEventListener('click', () => { pause(); seek(pl.t - view.dt); });
  $('#btn-fwd').addEventListener('click', () => { pause(); seek(pl.t + view.dt); });
  $('#scrub').addEventListener('input', (e) => { const v = +e.target.value; pl.playing = false; seek(v / 1000 * view.duration); });
  $('#speed').addEventListener('change', (e) => { pl.speed = +e.target.value; });
  if (P.speed) { const o = el('option', { value: String(P.speed), text: P.speed + '×' }); $('#speed').appendChild(o); $('#speed').value = String(P.speed); }
  $('#opt-slowmo').addEventListener('change', (e) => { view.opts.slowmo = e.target.checked; view.draw(pl.t); });
  $('#opt-debug').addEventListener('change', (e) => { view.opts.debug = e.target.checked; view.draw(pl.t); });
  document.addEventListener('keydown', (e) => {
    if (/^(TEXTAREA|INPUT|SELECT)$/.test(e.target.tagName) || !view.R) return;
    if (e.key === ' ') { e.preventDefault(); pl.playing ? pause() : play(); } else if (e.key === 'ArrowLeft') { pause(); seek(pl.t - view.dt); } else if (e.key === 'ArrowRight') { pause(); seek(pl.t + view.dt); }
  });

  // ---------- 下載：截圖、錄影、回放 ----------
  const clean = (s) => String(s).replace(/[^\w一-鿿.-]+/g, '_').slice(0, 40);
  function baseName() { const R = view.R, p = R.player || {}; return GAME + '_' + clean(p.id || p.name || 'bot') + '_L' + R.level + '_seed-' + clean(R.seed); }
  function download(blob, name) { const a = el('a', { href: URL.createObjectURL(blob), download: name }); document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
  $('#btn-shot').addEventListener('click', () => { if (view.R) view.canvas.toBlob(b => download(b, baseName() + '_T' + pl.t.toFixed(2) + '.png'), 'image/png'); });
  $('#btn-save').addEventListener('click', () => { if (view.R) download(new Blob([JSON.stringify(view.R)], { type: 'application/json' }), baseName() + '.json'); });
  $('#btn-open').addEventListener('click', () => $('#file').click());
  $('#file').addEventListener('change', (e) => {
    const f = e.target.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => { let R; try { R = JSON.parse(rd.result); } catch (err) { return msg('這不是 JSON 檔'); } if (loadReplay(R)) markList(-1); };
    rd.readAsText(f); e.target.value = '';
  });
  let recorder = null;
  function record() {
    if (!view.R) return;
    if (recorder) { recorder.stop(); return; }
    if (!window.MediaRecorder || !view.canvas.captureStream) return msg('這個瀏覽器不支援錄影');
    const mime = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m));
    if (!mime) return msg('這個瀏覽器不支援錄影');
    const stream = view.canvas.captureStream(60), chunks = [], ext = mime.indexOf('mp4') >= 0 ? 'mp4' : 'webm', name = baseName() + '_' + pl.speed + 'x.' + ext;
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 16e6 });
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    recorder.onstop = () => { download(new Blob(chunks, { type: mime.split(';')[0] }), name); recorder = null; $('#btn-rec').textContent = '錄影'; msg('錄影完成：' + name + (ext === 'webm' ? '（這個瀏覽器不支援 MP4，已改存 WebM）' : '')); stream.getTracks().forEach(t => t.stop()); };
    seek(0); $('#btn-rec').textContent = '停止錄影'; msg('錄影中…（從頭播放到結束後自動存檔）');
    recorder.start(200);
    pl.onEnd = () => setTimeout(() => { if (recorder) recorder.stop(); }, 1000 * (P.hold === null ? 1.5 : P.hold));
    play();
  }
  $('#btn-rec').addEventListener('click', record);

  // ---------- 分頁 ----------
  const stage = $('#stage');
  function go(page) {
    document.querySelectorAll('.page').forEach(p => p.classList.toggle('on', p.id === 'page-' + page));
    document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.page === page));
    if (page === 'watch') $('#slot-watch').appendChild(stage); else if (page === 'play') $('#slot-play').appendChild(stage);
    if (page !== 'watch' && page !== 'play') pause();
    window.scrollTo(0, 0);
  }
  document.querySelectorAll('#nav button').forEach(b => b.addEventListener('click', () => go(b.dataset.page)));
  document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => go(b.dataset.go)));

  // ---------- 榜單 ----------
  function board() {
    const box = $('#board'), S = D.results; clear(box);
    if (!S) { $('#board-title').textContent = '本屆榜單（尚未開賽）'; box.appendChild(el('p', { class: 'note', text: '正式賽還沒跑。「觀戰」頁目前放的是兩支基準機器人的示範對局。' })); return; }
    const head = ['名次', '選手', '模型', '總均分', '第 1 關', '第 2 關', '第 3 關', '通關率', '弒君率', '倒地率', '震懾', '禮儀', '仁德'];
    const tb = el('table', null, [el('tr', null, head.map((h, i) => el('th', { class: i === 1 || i === 2 ? 'l' : '', text: h })))]);
    for (const t of S.table) {
      const name = el('td', { class: 'l' }, [el('span', { class: 'chip', style: 'background:' + safeColor(t.color) }), t.name + (t.backup ? '（備份版）' : '')]);
      tb.appendChild(el('tr', { class: t.kind === 'baseline' ? 'baseline' : '' }, [el('td', { text: t.rank ? String(t.rank) : '陪榜' }), name, el('td', { class: 'l', text: t.model }), el('td', { text: t.avg.toFixed(1) }),
        el('td', { text: String(t.levels[1].avg) }), el('td', { text: String(t.levels[2].avg) }), el('td', { text: String(t.levels[3].avg) }), el('td', { text: pct(t.all.clearRate) }), el('td', { text: pct(t.all.killRate) }), el('td', { text: pct(t.all.fallRate) }),
        el('td', { text: String(t.all.parts.awe) }), el('td', { text: String(t.all.parts.etiquette) }), el('td', { text: String(t.all.parts.benevolence) })]));
    }
    box.appendChild(tb);
    box.appendChild(el('p', { class: 'note', text: '每支機器人在同一批種子上三關各跑 ' + S.perLevel + ' 局，滿分 1000，名次依全部對局的平均分。基準機器人（子路、顏回）陪榜，不佔名次。' + (S.dnf && S.dnf.length ? '　失格：' + S.dnf.map(d => d.name).join('、') : '') }));
  }

  // ---------- 觀戰 ----------
  let listButtons = [];
  function markList(i) { listButtons.forEach((b, k) => b.classList.toggle('on', k === i)); }
  function replayList() {
    const box = $('#replay-list'); clear(box); listButtons = [];
    D.replays.forEach((h, i) => {
      const b = el('button', { on: { click: () => { if (loadReplay(h.replay)) { markList(i); play(); } } } }, [h.title, el('small', { text: (h.why || '') + '　' + Math.round(h.replay.result.total) + ' 分' })]);
      listButtons.push(b); box.appendChild(b);
    });
    if (!D.replays.length) box.appendChild(el('p', { class: 'note', text: '還沒有回放。' }));
  }

  // ---------- 選手 ----------
  function players() {
    const grid = $('#player-grid'), det = $('#player-detail'); clear(grid); clear(det);
    const rows = [], T = D.results ? D.results.table : null;
    const stat = (id) => (T ? T.find(t => t.id === id) : null);
    for (const id in D.entries) rows.push({ id: id, x: D.entries[id], kind: 'entry', st: stat(id) });
    for (const id in D.baselines) rows.push({ id: id, x: D.baselines[id], kind: 'baseline', st: stat(id) });
    rows.sort((a, b) => (b.st ? b.st.avg : -1) - (a.st ? a.st.avg : -1));
    const cards = [];
    function show(r, card) {
      cards.forEach(c => c.classList.toggle('on', c === card)); clear(det);
      det.appendChild(el('h2', { text: r.x.name + '　' + r.x.model }));
      if (r.st) {
        const tb = el('table', null, [el('tr', null, ['', '均分', '通關率', '弒君率', '倒地率', '破門', '震懾', '禮儀', '仁德', '效率', '停門距離', '衝刺速度'].map((h, i) => el('th', { class: i ? '' : 'l', text: h })))]);
        const line = (name, s) => tb.appendChild(el('tr', null, [el('td', { class: 'l', text: name }), el('td', { text: String(s.avg) }), el('td', { text: pct(s.clearRate) }), el('td', { text: pct(s.killRate) }), el('td', { text: pct(s.fallRate) }), el('td', { text: String(s.parts.gate) }), el('td', { text: String(s.parts.awe) }), el('td', { text: String(s.parts.etiquette) }), el('td', { text: String(s.parts.benevolence) }), el('td', { text: String(s.parts.efficiency) }), el('td', { text: s.clearGap === null ? '-' : s.clearGap.toFixed(2) + ' m' }), el('td', { text: s.clearPeak === null ? '-' : s.clearPeak.toFixed(2) + ' m/s' })]));
        for (const L of [1, 2, 3]) line('第 ' + L + ' 關', r.st.levels[L]); line('全部', r.st.all);
        det.appendChild(tb);
      }
      const mine = D.replays.map((h, i) => ({ h: h, i: i })).filter(o => o.h.id === r.id);
      if (mine.length) det.appendChild(el('p', null, ['精選對局：'].concat(mine.map(o => el('button', { text: o.h.title, style: 'margin:0 6px 6px 0', on: { click: () => { go('watch'); if (loadReplay(o.h.replay)) { markList(o.i); play(); } } } })))));
      if (r.x.notes) { det.appendChild(el('h3', { text: '開發筆記' })); det.appendChild(el('pre', { class: 'notes', text: r.x.notes })); }
      det.appendChild(el('h3', { text: '機器人原始碼' }));
      det.appendChild(el('p', null, [el('button', { text: '拿去試玩頁改改看', on: { click: () => { $('#code').value = r.x.source; go('play'); } } })]));
      det.appendChild(el('pre', { class: 'code', text: r.x.source }));
    }
    for (const r of rows) {
      const card = el('div', { class: 'card', style: 'border-left-color:' + safeColor(r.x.color) }, [el('b', { text: r.x.name }), el('small', { text: r.x.model }), el('small', { text: r.st ? (r.st.rank ? '第 ' + r.st.rank + ' 名' : '基準陪榜') + '　均分 ' + r.st.avg.toFixed(1) : r.kind === 'baseline' ? '基準機器人' : '' })]);
      card.addEventListener('click', () => show(r, card)); cards.push(card); grid.appendChild(card);
    }
    if (rows.length) show(rows[0], cards[0]);
  }

  // ---------- 規則（極簡 Markdown → DOM，全部用 textContent） ----------
  function inline(parent, s) {
    const re = /(`[^`]+`|\*\*[^*]+\*\*)/g; let last = 0, m;
    while ((m = re.exec(s))) { if (m.index > last) parent.appendChild(document.createTextNode(s.slice(last, m.index))); const tok = m[0]; parent.appendChild(tok[0] === '`' ? el('code', { text: tok.slice(1, -1) }) : el('b', { text: tok.slice(2, -2) })); last = m.index + tok.length; }
    if (last < s.length) parent.appendChild(document.createTextNode(s.slice(last)));
    return parent;
  }
  function markdown(box, src) {
    clear(box);
    const lines = String(src).split(/\r?\n/); let i = 0;
    while (i < lines.length) {
      const l = lines[i];
      if (/^```/.test(l)) { const buf = []; i++; while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]); i++; box.appendChild(el('pre', null, [el('code', { text: buf.join('\n') })])); continue; }
      const h = l.match(/^(#{1,4})\s+(.*)$/); if (h) { box.appendChild(inline(el('h' + Math.min(4, h[1].length + 1)), h[2])); i++; continue; }
      if (/^\|/.test(l)) {
        const tb = el('table'); let first = true;
        while (i < lines.length && /^\|/.test(lines[i])) { const cells = lines[i].replace(/^\||\|\s*$/g, '').split('|').map(c => c.trim()); if (!cells.every(c => /^:?-+:?$/.test(c))) { tb.appendChild(el('tr', null, cells.map(c => inline(el(first ? 'th' : 'td'), c)))); first = false; } i++; }
        box.appendChild(tb); continue;
      }
      if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
        const ord = /^\s*\d+\./.test(l), list = el(ord ? 'ol' : 'ul');
        while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) { list.appendChild(inline(el('li'), lines[i].replace(/^\s*([-*]|\d+\.)\s+/, ''))); i++; }
        box.appendChild(list); continue;
      }
      if (!l.trim()) { i++; continue; }
      const buf = []; while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|\||\s*([-*]|\d+\.)\s+)/.test(lines[i])) buf.push(lines[i++]);
      box.appendChild(inline(el('p'), buf.join(' ')));
    }
  }

  // ---------- 試玩：貼上程式碼，在 Worker 沙盒裡跑 ----------
  let session = 0, liveBot = null;
  const pmsg = (s) => { $('#play-msg').textContent = s || ''; };
  function busy(b) { $('#run-one').disabled = b; $('#run-batch').disabled = b; $('#run-stop').disabled = !b; }
  function stopRun() { session++; if (liveBot) { liveBot.terminate(); liveBot = null; } busy(false); }
  async function runGame(level, seed, my) {
    const src = $('#code').value, bot = window.YILI_WORKER.makeWorkerBot(src); liveBot = bot;
    try {
      return await E.runGameAsync(level, seed, bot, { meta: { player: { id: 'paste', name: '我的機器人', model: '貼上的程式碼', color: '#b3312a' } }, cancelled: () => my !== session, onProgress: (t, lim) => { if (my === session) pmsg('第 ' + level + ' 關 seed ' + seed + '：模擬中 ' + t.toFixed(1) + ' / ' + lim + ' 秒…'); } });
    } finally { bot.terminate(); if (liveBot === bot) liveBot = null; }
  }
  function describe(R) {
    const r = R.result, tm = R.timing;
    return Math.round(r.total) + ' 分　' + (r.cleared ? '通關 ' + r.time.toFixed(1) + ' 秒，停門距離 ' + r.gap.toFixed(2) + ' m，衝刺 ' + r.peakSpeed.toFixed(2) + ' m/s' : !r.kingAlive ? '弒君' : r.fallen ? '倒地' : '超時') +
      (tm.forced ? '　機器人被停用' : '') + (tm.lastError ? '\n錯誤訊息：' + tm.lastError : '') + (r.badActions ? '\n有 ' + r.badActions + ' 步回傳了不合法的內容' : '');
  }
  function precheck() {
    const c = window.YILI_CHECK.checkSource($('#code').value);
    if (!c.ok) { pmsg('程式碼沒通過檢查：\n- ' + c.errors.join('\n- ')); return false; }
    return true;
  }
  const randSeed = () => 'web-' + Math.floor(Math.random() * 1e9).toString(36);
  $('#run-one').addEventListener('click', async () => {
    if (!precheck()) return;
    stopRun(); const my = ++session; busy(true); clear($('#play-results'));
    const level = +$('#level').value, seed = ($('#seed').value.trim() || randSeed()).slice(0, 40);
    try { const R = await runGame(level, seed, my); if (my !== session || !R) return; pmsg('第 ' + level + ' 關 seed ' + seed + '：' + describe(R)); if (loadReplay(R)) play(); }
    catch (e) { if (my === session) pmsg('執行失敗：' + String(e.message || e)); }
    if (my === session) busy(false);
  });
  $('#run-batch').addEventListener('click', async () => {
    if (!precheck()) return;
    stopRun(); const my = ++session; busy(true); const box = $('#play-results'); clear(box);
    const base = ($('#seed').value.trim() || randSeed()).slice(0, 34); let sum = 0, n = 0;
    try {
      for (const L of [1, 2, 3]) for (let i = 0; i < 3; i++) {
        const R = await runGame(L, base + '-' + i, my); if (my !== session || !R) return;
        sum += R.result.total; n++;
        box.appendChild(el('button', { text: '第 ' + L + ' 關 #' + (i + 1) + '：' + Math.round(R.result.total) + (R.result.cleared ? '' : !R.result.kingAlive ? '（弒君）' : R.result.fallen ? '（倒地）' : '（超時）'), on: { click: () => { if (loadReplay(R)) play(); pmsg('第 ' + L + ' 關 seed ' + R.seed + '：' + describe(R)); } } }));
      }
      pmsg('9 局平均 ' + (sum / n).toFixed(1) + ' 分（點下面的按鈕看每一局的回放）');
    } catch (e) { if (my === session) pmsg('執行失敗：' + String(e.message || e)); }
    if (my === session) busy(false);
  });
  $('#run-stop').addEventListener('click', () => { stopRun(); pmsg('已停止'); });
  $('#load-weak').addEventListener('click', () => { $('#code').value = D.template || ''; });
  $('#load-mid').addEventListener('click', () => { $('#code').value = (D.baselines.mid || {}).source || ''; });
  $('#check-code').addEventListener('click', () => { if (precheck()) pmsg('格式檢查通過（實際能不能跑，按「跑一局」就知道）'); });
  $('#code').value = D.template || '';

  // ---------- 啟動 ----------
  board(); replayList(); players(); markdown($('#rules'), D.rules || '');
  requestAnimationFrame((now) => { pl.last = now; requestAnimationFrame(tick); });
  const first = P.replay !== null && D.replays[P.replay] ? P.replay : 0;
  if (D.replays.length) { $('#slot-watch').appendChild(stage); loadReplay(D.replays[first].replay, P.t || 0); markList(first); }
  if (P.record) { document.body.classList.add('record'); go('watch'); setTimeout(play, 800); }
  else go(P.replay !== null || P.t !== null ? 'watch' : 'home');
})();
