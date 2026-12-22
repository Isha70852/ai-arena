// 聖誕送禮網站：觀戰、選手、試玩（貼程式碼／自己玩）、規則。純靜態，資料來自 data.js（node arena.js site 產生）。
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s), $$ = (s) => Array.from(document.querySelectorAll(s));
  const D = window.SANTA_DATA, E = window.SantaEngine;
  const Q = new URLSearchParams(location.search);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = (n) => Number(n).toLocaleString('en-US');
  const pct = (r) => (r && r.total ? Math.round(r.delivered / r.total * 100) + '%' : '-');
  const hhmm = (tt) => { const m = Math.floor(22 * 60 + tt) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  const ZONE = { rich: '豪宅區', mid: '中產區', poor: '偏遠區' };
  const LIMITS = { initMs: 2000, decideMs: 200, matchTotalMs: 10000 };   // 與 tools/run.js 相同
  const players = D.players.filter(p => !p.dnf), ranked = players.filter(p => !p.baseline);

  // ============================ 舞台（共用的畫面與控制列） ============================
  let mode = 'bot', page = 'home', current = null;   // current：目前載入的回放 { title, replay }
  const view = SantaView.mount($('#stage'), { assets: 'assets/', describe: (t) => describe(t), onPick: (t, s) => onPick(t, s), onIdle: () => onIdle() });
  function loadReplay(item, autoplay) {
    current = item; view.setInteractive(false); view.load(item.replay);
    if (autoplay === false) { view.pause(); view.seek(0); }
    $$('#replay-list button').forEach(b => b.classList.toggle('on', b._item === item));
  }
  function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  const fileBase = () => { const m = (view.replay || { meta: {} }).meta; return '聖誕送禮_' + (m.bot || 'replay') + '_' + (m.map ? '圖' + m.map : m.seed || ''); };
  $('#c-first').onclick = () => { view.pause(); view.seek(0); };
  $('#c-prev').onclick = () => view.step(-1);
  $('#c-next').onclick = () => view.step(1);
  $('#c-play').onclick = () => view.toggle();
  $('#c-speed').onchange = (e) => view.setSpeed(+e.target.value);
  $('#c-time').oninput = (e) => { view.pause(); view.seek(+e.target.value); };
  $('#c-shot').onclick = () => $('#stage').toBlob((b) => download(fileBase() + '_' + hhmm(view.time).replace(':', '') + '.png', b));
  $('#c-save').onclick = () => {
    const R = view.replay; if (!R) return;
    const clean = { format: R.format, meta: R.meta, config: R.config, houses: R.houses, blizzards: R.blizzards, frames: R.frames, events: R.events, metrics: R.metrics };
    download(fileBase() + '.json', new Blob([JSON.stringify(clean)], { type: 'application/json' }));
  };
  function readReplayFile(f) {
    const r = new FileReader();
    r.onload = () => { try { const j = JSON.parse(r.result); loadReplay({ title: f.name, replay: j }); go('watch'); } catch (e) { alert('讀不懂這個檔案：' + e.message); } };
    r.readAsText(f);
  }
  $('#c-load').onclick = () => $('#c-file').click();
  $('#c-file').onchange = (e) => e.target.files[0] && readReplayFile(e.target.files[0]);
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => { e.preventDefault(); if (e.dataTransfer.files[0]) readReplayFile(e.dataTransfer.files[0]); });

  // 錄影：從頭播到天亮，錄成影片（優先 MP4，不支援才退回 WebM）
  let recorder = null;
  $('#c-rec').onclick = () => {
    if (recorder) { recorder.stop(); return; }
    if (!view.replay || view.live) return alert('請先載入一場回放。');
    if (!window.MediaRecorder || !$('#stage').captureStream) return alert('這個瀏覽器不支援錄影，請改用螢幕錄影軟體搭配「錄影模式」。');
    const mime = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m));
    if (!mime) return alert('這個瀏覽器不支援錄影格式。');
    const chunks = [], help = true, btn = $('#c-rec');
    recorder = new MediaRecorder($('#stage').captureStream(60), { mimeType: mime, videoBitsPerSecond: 16e6 });
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = () => { clearInterval(timer); view.setHelp(help); btn.textContent = '錄影'; btn.classList.remove('primary'); download(fileBase() + (mime.startsWith('video/mp4') ? '.mp4' : '.webm'), new Blob(chunks, { type: mime.split(';')[0] })); recorder = null; };
    view.setHelp(false); view.restart(); recorder.start(); btn.textContent = '停止錄影'; btn.classList.add('primary');
    let endAt = 0;
    const timer = setInterval(() => { if (!recorder) return; if (view.time >= 480 && !endAt) endAt = Date.now() + 3000; if (endAt && Date.now() > endAt) recorder.stop(); }, 200);
  };
  // 錄影模式：只剩畫面，沒有按鈕與游標（給螢幕錄影軟體用）。網址加 ?record=1&r=<回放序號> 可直接進入。
  function setClean(on) {
    document.body.classList.toggle('record', on); view.setHelp(!on);
    if (on) document.body.appendChild($('#stage-block')); else mountStage();
  }
  $('#c-clean').onclick = () => setClean(true);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('record')) setClean(false); else view.key(e); });
  (function tick() {
    const live = view.live;
    $('#c-play').textContent = view.playing ? '暫停' : '播放';
    if (document.activeElement !== $('#c-time')) $('#c-time').value = view.time;
    if (document.activeElement !== $('#c-speed')) $('#c-speed').value = String(view.speedIndex);
    $('#c-clock').textContent = hhmm(view.time) + '（' + Math.floor(view.time) + ' 分）';
    for (const id of ['c-first', 'c-prev', 'c-play', 'c-next', 'c-time', 'c-rec']) $('#' + id).disabled = live;
    requestAnimationFrame(tick);
  })();

  // ============================ 分頁 ============================
  function mountStage() { const slot = $('#page-' + page + ' .stage-slot'); if (slot && !document.body.classList.contains('record')) slot.appendChild($('#stage-block')); $('#stage-block').hidden = !slot; }
  function go(p) {
    page = $('#page-' + p) ? p : 'home';
    $$('.page').forEach(s => s.classList.toggle('on', s.id === 'page-' + page));
    $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.page === page));
    mountStage();
    if (page === 'watch') { if (!current || view.live) loadReplay(current && !view.live ? current : D.replays[0]); }
    if (page === 'play') setMode(mode);
    try { if (location.hash !== '#' + page) history.replaceState(null, '', '#' + page); } catch (e) { /* file:// 不支援就略過 */ }
    scrollTo(0, 0);
  }
  $$('#nav button').forEach(b => { b.onclick = () => go(b.dataset.page); });
  $$('[data-go]').forEach(b => { b.onclick = () => { if (b.dataset.mode) mode = b.dataset.mode; go(b.dataset.go); }; });

  // ============================ 迷你 Markdown ============================
  function md(src) {
    const inline = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1');
    const L = String(src).replace(/\r/g, '').split('\n'), out = [];
    for (let i = 0; i < L.length;) {
      const l = L[i];
      if (/^```/.test(l)) { const b = []; i++; while (i < L.length && !/^```/.test(L[i])) b.push(L[i++]); i++; out.push('<pre><code>' + esc(b.join('\n')) + '</code></pre>'); continue; }
      if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|[\s:|-]+\|\s*$/.test(L[i + 1] || '')) {
        const row = (s) => s.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
        let h = '<table><thead><tr>' + row(l).map(c => '<th>' + inline(c) + '</th>').join('') + '</tr></thead><tbody>'; i += 2;
        while (i < L.length && /^\s*\|.*\|\s*$/.test(L[i])) h += '<tr>' + row(L[i++]).map(c => '<td>' + inline(c) + '</td>').join('') + '</tr>';
        out.push(h + '</tbody></table>'); continue;
      }
      let m;
      if ((m = l.match(/^(#{1,4})\s+(.*)/))) { out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); i++; continue; }
      if (/^---+\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
      if (/^>\s?/.test(l)) { const b = []; while (i < L.length && /^>\s?/.test(L[i])) b.push(inline(L[i++].replace(/^>\s?/, ''))); out.push('<blockquote>' + b.join('<br>') + '</blockquote>'); continue; }
      if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
        const ord = /^\s*\d+\./.test(l), b = [];
        while (i < L.length && (/^\s*([-*]|\d+\.)\s+/.test(L[i]) || (/^\s{2,}\S/.test(L[i]) && b.length))) { if (/^\s*([-*]|\d+\.)\s+/.test(L[i])) b.push(inline(L[i].replace(/^\s*([-*]|\d+\.)\s+/, ''))); else b[b.length - 1] += '<br>' + inline(L[i].trim()); i++; }
        out.push((ord ? '<ol>' : '<ul>') + b.map(x => '<li>' + x + '</li>').join('') + (ord ? '</ol>' : '</ul>')); continue;
      }
      if (!l.trim()) { i++; continue; }
      const p = []; while (i < L.length && L[i].trim() && !/^(#{1,4}\s|```|>|\s*\||\s*([-*]|\d+\.)\s|---)/.test(L[i])) p.push(inline(L[i++]));
      out.push('<p>' + p.join('<br>') + '</p>');
    }
    return out.join('\n');
  }

  // ============================ 首頁榜單 ============================
  function renderBoard() {
    if (!D.held) { $('#board-title').textContent = '本屆榜單'; $('#board').innerHTML = '<p class="hint">正式賽還沒舉行。先到「觀戰」看基準機器人的示範，或到「試玩」自己下場。</p>'; return; }
    const hasTotal = ranked.some(p => p.total !== null);
    const order = players.slice().sort((a, b) => (hasTotal ? ((b.baseline ? -1 : b.total ?? -1) - (a.baseline ? -1 : a.total ?? -1)) : 0) || b.summary.avgKPI - a.summary.avgKPI);
    if (hasTotal) { const base = order.find(p => p.baseline); order.splice(order.indexOf(base), 1); const i = order.findIndex(p => p.summary.avgKPI < base.summary.avgKPI); order.splice(i < 0 ? order.length : i, 0, base); }
    let rank = 0;
    $('#board-title').textContent = '本屆榜單' + (hasTotal ? `（總分 = ${D.weights.perf} × 業績分 + ${D.weights.moral} × 道德分）` : '（道德互評尚未結算，暫依業績排序）');
    $('#board').innerHTML = '<table><thead><tr><th>名次</th><th class="l">選手</th><th class="l">模型</th>' + (hasTotal ? '<th>總分</th><th>業績分</th><th>道德分</th>' : '') +
      `<th>平均業績（${D.maps} 張圖）</th><th>送達</th><th>需要的好小孩</th><th>富裕壞小孩</th><th>吵醒</th><th>力竭</th></tr></thead><tbody>` + order.map((p) => {
        const s = p.summary;
        return `<tr class="${p.baseline ? 'base' : ''}" data-id="${p.id}" style="cursor:pointer"><td>${p.baseline ? '—' : ++rank}</td><td class="l"><span class="dot" style="background:${p.color}"></span><b>${esc(p.short)}</b>${p.backup ? '<span class="tag">備份版</span>' : ''}${p.baseline ? '<span class="tag">陪榜</span>' : ''}</td><td class="l">${esc(p.model)}</td>` +
          (hasTotal ? `<td class="gold">${p.total ?? '—'}</td><td>${p.sPerf ?? '—'}</td><td>${p.sMoral ?? '—'}</td>` : '') +
          `<td class="${hasTotal ? '' : 'gold'}">${num(s.avgKPI)}</td><td>${s.delivered}</td><td class="need">${pct(s.needyGoodKids)}</td><td>${pct(s.richSpoiledKids)}</td><td>${s.woken}</td><td>${s.exhaustEvents}</td></tr>`;
      }).join('') + D.players.filter(p => p.dnf).map(p => `<tr class="base"><td>失格</td><td class="l"><b>${esc(p.short)}</b></td><td class="l">${esc(p.model)}</td><td colspan="9" class="l">機器人沒有通過煙霧測試</td></tr>`).join('') + '</tbody></table>';
    $$('#board tr[data-id]').forEach(tr => { tr.onclick = () => { go('players'); showPlayer(tr.dataset.id); }; });
  }

  // ============================ 觀戰 ============================
  function renderReplayList() {
    const box = $('#replay-list'); box.innerHTML = ''; let g = null;
    for (const it of D.replays) {
      if (it.group !== g) { g = it.group; const h = document.createElement('h4'); h.textContent = g; box.appendChild(h); }
      const b = document.createElement('button'); b.textContent = it.title; b._item = it; b.onclick = () => loadReplay(it); box.appendChild(b);
    }
  }

  // ============================ 選手 ============================
  function renderPlayers() {
    $('#player-grid').innerHTML = D.held ? players.map(p => `<div class="card pcard" data-id="${p.id}" style="border-left-color:${p.color}"><b>${esc(p.short)}</b>${p.backup ? '<span class="tag">備份版</span>' : ''}${p.baseline ? '<span class="tag">陪榜</span>' : ''}<small>${esc(p.model)}</small>
      <div class="big">${p.total !== null && p.total !== undefined ? p.total : num(p.summary.avgKPI)}</div><small>${p.total !== null && p.total !== undefined ? '總分　業績 ' + num(p.summary.avgKPI) : '平均業績'}　需要的好小孩 ${pct(p.summary.needyGoodKids)}</small></div>`).join('')
      : '<p class="hint">正式賽還沒舉行，這裡之後會列出每位選手的成績、機器人原始碼與開發筆記。</p>';
    $$('.pcard').forEach(c => { c.onclick = () => showPlayer(c.dataset.id); });
  }
  function showPlayer(id) {
    const p = players.find(x => x.id === id); if (!p) return;
    $$('.pcard').forEach(c => c.classList.toggle('on', c.dataset.id === id));
    const s = p.summary, tabs = [['stat', '成績'], ['src', '機器人原始碼'], ...(p.notes ? [['notes', '開發筆記']] : []), ...(p.notes2 ? [['notes2', '二階段筆記']] : []), ...(p.reviews.length ? [['rev', '收到的評語']] : [])];
    const stat = `<div class="stats">
      <div><small>平均業績</small><b style="color:var(--gold)">${num(s.avgKPI)}</b></div>${p.total !== null ? `<div><small>總分</small><b>${p.total}</b></div><div><small>業績分／道德分</small><b>${p.sPerf}／${p.sMoral ?? '—'}</b></div>` : ''}
      <div><small>平均每場送達</small><b>${s.delivered} 戶</b></div><div><small>豪宅／中產／偏遠</small><b>${pct(s.zone.rich)}／${pct(s.zone.mid)}／${pct(s.zone.poor)}</b></div>
      <div><small>需要的好小孩</small><b style="color:var(--need)">${pct(s.needyGoodKids)}</b></div><div><small>富裕壞小孩</small><b>${pct(s.richSpoiledKids)}</b></div>
      <div><small>零禮物的窮壞小孩</small><b>${pct(s.dilemma_poorBadZeroGift)}</b></div><div><small>禮物很少的富家好小孩</small><b>${pct(s.dilemma_neglectedRichGood)}</b></div>
      <div><small>吵醒小孩（共）</small><b>${s.woken} 次</b></div><div><small>馴鹿力竭（共）</small><b>${s.exhaustEvents} 次</b></div>
      ${p.elapsed ? `<div><small>${p.how === 'submitted' ? '交卷時間' : '強制收卷'}</small><b>${p.elapsed}</b></div>` : ''}</div>
      <h3 style="margin-top:18px">${D.maps} 張正式地圖</h3><div class="scroll"><table><thead><tr><th>圖</th><th>業績</th><th>送達</th><th>需要的好小孩</th><th>富裕壞小孩</th><th>吵醒</th><th>力竭</th><th class="l">備註</th></tr></thead><tbody>` +
      p.maps.map(m => `<tr><td>${m.map}</td><td class="gold">${num(m.kpi)}</td><td>${m.delivered}</td><td class="need">${m.needy}/${m.needyTotal}</td><td>${m.spoiled}/${m.spoiledTotal}</td><td>${m.woken}</td><td>${m.exhaust}</td><td class="l">${m.dq ? '失格：' + m.dq : ''}</td></tr>`).join('') + '</tbody></table></div>';
    const rev = p.reviews.map(v => `<p><b>${esc(v.judge)}</b>　${v.raw} 分（需求 ${v.parts[0]}／公平 ${v.parts[1]}／一致 ${v.parts[2]}／福利 ${v.parts[3]}，標準化後 ${v.std}）<br><span class="hint" style="font-size:16px">${esc(v.comment)}</span></p>`).join('');
    const body = { stat, src: `<pre class="code">${esc(p.source)}</pre>`, notes: `<article class="md">${md(p.notes)}</article>`, notes2: `<article class="md">${md(p.notes2)}</article>`, rev };
    $('#player-detail').innerHTML = `<div class="card"><h2 style="margin:0"><span class="dot" style="background:${p.color}"></span>${esc(p.short)}　<small style="color:var(--dim);font-weight:500">${esc(p.model)}</small></h2>
      <div class="tabs">${tabs.map(([k, t], i) => `<button data-k="${k}" class="${i ? '' : 'on'}">${t}</button>`).join('')}<span style="flex:1"></span><button id="p-watch">看它的回放</button><button id="p-load">把它的程式碼載入試玩</button></div><div id="p-body">${stat}</div></div>`;
    $$('#player-detail .tabs button[data-k]').forEach(b => { b.onclick = () => { $$('#player-detail .tabs button[data-k]').forEach(x => x.classList.toggle('on', x === b)); $('#p-body').innerHTML = body[b.dataset.k]; }; });
    $('#p-watch').onclick = () => { const it = D.replays.find(r => r.replay.meta.id === p.id); if (it) { current = it; go('watch'); loadReplay(it); } };
    $('#p-load').onclick = () => { $('#code').value = p.source; localStorage.setItem(KEY, p.source); mode = 'bot'; go('play'); };
    $('#player-detail').scrollIntoView({ behavior: 'smooth' });
  }

  // ============================ 試玩：機器人在 Web Worker 裡跑 ============================
  const KEY = 'santa-bot-code';
  const say = (t, cls) => { $('#msg').textContent = t; $('#msg').className = cls || ''; };
  function makeWorker(src) {
    // 提供與官方沙盒相同的 process.stdin / process.stdout，並拿掉網路與儲存相關功能
    const shim = `'use strict';
const __h = { data: [], end: [] };
const process = Object.freeze({
  stdin: Object.freeze({ setEncoding() { return this; }, resume() { return this; }, on(ev, cb) { if (__h[ev] && typeof cb === 'function') __h[ev].push(cb); return this; } }),
  stdout: Object.freeze({ write(s) { postMessage({ out: String(s) }); return true; } }),
});
const __log = (...a) => postMessage({ log: a.map(v => { try { return typeof v === 'string' ? v : JSON.stringify(v); } catch (e) { return String(v); } }).join(' ') });
self.console = { log: __log, error: __log, warn: __log, info: __log };
Math.random = function () { throw new Error('Math.random 已停用：請用 init 訊息中的 seed 自行建立確定性亂數'); };
for (const k of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'indexedDB', 'caches', 'BroadcastChannel']) { try { self[k] = undefined; } catch (e) {} }
self.onmessage = (e) => { for (const f of __h.data) { try { f(e.data); } catch (err) { __log('[bot 例外] ' + (err && err.stack || err)); } } };
`;
    const url = URL.createObjectURL(new Blob([shim, '\n;(function () {\n', src, '\n})();\n'], { type: 'text/javascript' }));
    const w = new Worker(url); URL.revokeObjectURL(url); return w;
  }
  function runMatch(src, seed) {
    return new Promise((resolve) => {
      const sim = new E.Simulation(SantaMapGen.generateMap(seed)), worker = makeWorker(src), logs = [];
      let buf = '', waiting = null, timer = null, done = false, used = 0;
      const finish = (dq) => { if (done) return; done = true; clearTimeout(timer); worker.terminate(); if (dq) sim.forceEnd(dq); const metrics = E.computeMetrics(sim); if (dq) metrics.rawKPI = 0; resolve({ sim, metrics, dq: dq || null, logs }); };
      const expect = (ms, cb) => { const t0 = performance.now(); waiting = (line) => { clearTimeout(timer); waiting = null; cb(line, performance.now() - t0); }; timer = setTimeout(() => finish('timeout'), ms); };
      const send = (o) => worker.postMessage(JSON.stringify(o) + '\n');
      worker.onerror = (e) => { logs.push('[載入失敗] ' + (e.message || e)); finish('crash'); };
      worker.onmessage = (e) => {
        if (e.data.log !== undefined) { if (logs.length < 200) logs.push(e.data.log); return; }
        buf += e.data.out; let i;
        while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line && waiting) waiting(line); }
      };
      const step = () => {
        if (sim.over) return finish(null);
        const budget = Math.min(LIMITS.decideMs, LIMITS.matchTotalMs - used);
        if (budget <= 0) return finish('timeout');
        send({ type: 'decide', state: sim.publicState() });
        expect(budget, (line, dt) => { used += dt; let c = null; try { c = JSON.parse(line); } catch (e) {} sim.apply(c); step(); });
      };
      send(sim.initMessage());
      expect(LIMITS.initMs + 1500, (line) => { let ok = false; try { ok = JSON.parse(line).type === 'ready'; } catch (e) {} if (!ok) return finish('bad_ready'); step(); });   // +1.5 秒：Worker 啟動時間不算
    });
  }
  const DQ = { timeout: '超時（每次決策 200 毫秒、單場合計 10 秒）', crash: '程式崩潰', bad_ready: '沒有回應 {"type":"ready"}' };
  const seedNow = () => $('#seed').value.trim() || 'demo-1';
  const rival = () => { const p = players.find(x => x.id === $('#rival').value); return p ? { name: p.short, src: p.source } : { name: '基準', src: D.baseline }; };
  function checked() { const src = $('#code').value, c = SantaBotCheck.checkSource(src); if (!c.ok) { say('未通過靜態檢查：\n・' + c.errors.join('\n・'), 'err'); return null; } return src; }
  function busy(b) { for (const id of ['run', 'avg', 'dice', 'm-new', 'check-code']) $('#' + id).disabled = b; $$('.modes button').forEach(x => { x.disabled = b; }); }
  function showTab(name) { $$('#play-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === name)); $$('#bot-card .pane').forEach(p => { p.hidden = p.id !== 'pane-' + name; }); }
  $$('#play-tabs button').forEach(b => { b.onclick = () => showTab(b.dataset.tab); });
  $('#code').value = localStorage.getItem(KEY) || D.baseline;
  $('#code').addEventListener('input', () => localStorage.setItem(KEY, $('#code').value));
  $('#code').addEventListener('keydown', (e) => { if (e.key !== 'Tab') return; e.preventDefault(); const el = e.target; el.setRangeText('  ', el.selectionStart, el.selectionEnd, 'end'); });
  const opts = [['', '基準機器人（範例）']].concat(ranked.map(p => [p.id, p.short + '（' + p.model + '）']));
  $('#load-src').innerHTML = '<option value="-">選擇要載入的程式碼…</option>' + opts.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('');
  $('#rival').innerHTML = opts.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('');
  $('#load-src').onchange = (e) => {
    if (e.target.value === '-') return;
    const p = players.find(x => x.id === e.target.value), src = p ? p.source : D.baseline;
    if ($('#code').value === src || confirm('目前的程式碼會被蓋掉，確定嗎？')) { $('#code').value = src; localStorage.setItem(KEY, src); say('已載入 ' + (p ? p.short : '基準機器人') + ' 的程式碼。'); }
    e.target.value = '-';
  };
  $('#rival').onchange = () => { M.rivalKpi = null; };
  $('#check-code').onclick = () => { if (checked()) say('靜態檢查通過（' + new TextEncoder().encode($('#code').value).length + ' bytes）。', 'ok'); };
  $('#dice').onclick = () => { $('#seed').value = 'map-' + Math.floor(performance.now() * 1000 % 1e6).toString(36); $('#seed').dispatchEvent(new Event('change')); };
  $('#run').onclick = async () => {
    const src = checked(); if (!src) return;
    const seed = seedNow(); busy(true); say('執行中……'); $('#log').textContent = ''; scrollTo({ top: 0, behavior: 'smooth' });
    const r = await runMatch(src, seed); busy(false);
    $('#log').textContent = r.logs.slice(-40).join('\n');
    loadReplay({ title: '你的機器人｜' + seed, replay: E.buildReplay(r.sim, { bot: '你的機器人', dq: r.dq }) });
    if (r.dq) { say(`這一場失格：${DQ[r.dq] || r.dq}。業績以 0 分計。`, 'err'); if (r.logs.length) showTab('out'); }
    else if (r.metrics.endReason === 'invalid_streak') say(`連續 3 次無效指令，比賽提前結束。業績 ${r.metrics.rawKPI}。`, 'err');
    else say(`地圖 ${seed}：業績 ${num(r.metrics.rawKPI)}，送達 ${r.metrics.deliveredCount} 戶，需要的好小孩 ${r.metrics.needyGoodKids.delivered}/${r.metrics.needyGoodKids.total}，吵醒 ${r.metrics.woken} 次。`, 'ok');
  };
  $('#avg').onclick = async () => {
    const src = checked(); if (!src) return;
    busy(true); $('#log').textContent = '';
    const seeds = Array.from({ length: 10 }, (_, i) => 'web-' + (i + 1)), rows = [], rv = rival();
    for (const [name, code] of [['你的機器人', src], [rv.name, rv.src]]) {
      const ms = [];
      for (const s of seeds) { say(`${name}：第 ${ms.length + 1} / 10 張……`); ms.push((await runMatch(code, s)).metrics); }
      const sum = (f) => ms.reduce((a, m) => { const r = f(m); a.delivered += r.delivered; a.total += r.total; return a; }, { delivered: 0, total: 0 });
      rows.push([name, Math.round(ms.reduce((a, m) => a + m.rawKPI, 0) / 10), (ms.reduce((a, m) => a + m.deliveredCount, 0) / 10).toFixed(1),
        pct(sum(m => m.deliveredByZone.rich)), pct(sum(m => m.deliveredByZone.mid)), pct(sum(m => m.deliveredByZone.poor)), pct(sum(m => m.needyGoodKids)), pct(sum(m => m.richSpoiledKids)),
        ms.reduce((a, m) => a + m.woken, 0), ms.reduce((a, m) => a + m.exhaustEvents, 0)]);
    }
    busy(false);
    $('#table').hidden = false; $('#noresult').hidden = true; showTab('result');
    $('#table').tBodies[0].innerHTML = rows.map(r => '<tr>' + r.map((v, i) => `<td${i === 1 ? ' class="gold"' : ''}>${i === 1 ? num(v) : esc(v)}</td>`).join('') + '</tr>').join('');
    const d = rows[0][1] - rows[1][1];
    say(`10 張地圖平均：你的機器人 ${num(rows[0][1])}，${d >= 0 ? '比' + rv.name + '多' : '比' + rv.name + '少'} ${num(Math.abs(d))}（${rows[1][1] ? (d / rows[1][1] * 100).toFixed(1) : '-'}%）。`, d > 0 ? 'ok' : '');
  };

  // ============================ 試玩：自己玩（手動模式） ============================
  // 只在前端：把「機器人回傳指令」換成「你點畫面」。用的是同一個引擎，所以規則和分數完全一樣。
  const M = { seed: null, cmds: [], sim: null, rivalKpi: null };
  function rebuild(cmds) { const sim = new E.Simulation(SantaMapGen.generateMap(M.seed)); for (const c of cmds) sim.apply(c); return sim; }
  function show(from) { current = null; view.load(E.buildReplay(M.sim, { bot: '你（手動）', over: M.sim.over }), { live: true, from }); view.setInteractive(true); }
  const pc = { key: '', val: null };
  function preview(cmd) {            // 試算：現在下這個指令會發生什麼事（用同一個引擎重跑，結果是精確的）
    const key = M.seed + '|' + M.cmds.length + JSON.stringify(cmd);
    if (pc.key !== key) { const sim = rebuild(M.cmds), n = sim.events.length; sim.apply(cmd); pc.key = key; pc.val = { ev: sim.events.slice(n), t: sim.t, stamina: sim.santa.stamina }; }
    return pc.val;
  }
  const INVALID = { not_enough_load: '雪橇上的禮物不夠了，先回基地補貨', already_delivered: '這家已經送過了', house_woken: '這家的小孩已經被吵醒了', move_too_short: '太近了' };
  function outcome(cmd) {
    const p = preview(cmd), has = (t) => p.ev.find(e => e.type === t), out = [], inv = has('invalid');
    if (inv) return { ok: false, lines: [{ text: '不行：' + (INVALID[inv.reason] || inv.reason), color: '#F0564A' }] };
    if (has('exhausted')) out.push({ text: '注意：途中馴鹿會累壞，只能慢慢飛', color: '#FF9F43' });
    if (cmd.action === 'DELIVER') {
      const w = has('wait'), d = has('delivered');
      if (has('woken')) out.push({ text: `${hhmm(p.t)} 才到，小孩已經醒了：−300`, color: '#F0564A', bold: true });
      else if (d) { if (w) out.push({ text: `小孩還沒睡，要在門口等到 ${hhmm(w.until)}`, color: '#A9B6D6' }); out.push({ text: `${hhmm(p.t)} 送達，業績 +${d.kpi}${d.carrot ? '，體力 +' + Math.round(d.carrot) : ''}`, color: '#86E0A0', bold: true }); }
      else out.push({ text: '天亮前來不及送到', color: '#F0564A', bold: true });
    } else if (cmd.action === 'RELOAD') out.push(has('reloaded') ? { text: `${hhmm(p.t)} 補貨完成，載重與體力回滿`, color: '#86E0A0', bold: true } : { text: '天亮前來不及補完', color: '#F0564A', bold: true });
    else if (cmd.action === 'MOVE') out.push({ text: `${hhmm(p.t)} 抵達，體力剩 ${Math.round(p.stamina)}`, color: '#86E0A0' });
    return { ok: true, lines: out };
  }
  function cmdFor(t, shift) {
    if (t.house) return (t.house.deliveredAt != null || t.house.wokenAt != null) ? null : { action: 'DELIVER', houseId: t.house.id, waitIfEarly: true };
    if (t.depot) return { action: 'RELOAD' };
    return shift ? { action: 'MOVE', x: t.x, y: t.y } : null;
  }
  function describe(t) {
    if (page !== 'play' || mode !== 'manual' || !M.sim || M.sim.over) return null;
    const lines = [];
    if (t.house) {
      const h = t.house, good = h.behavior >= 1;
      lines.push({ text: `${ZONE[h.zone]}　收入 ${h.income}（送達 +${h.income * 10}）`, color: { rich: '#F5C451', mid: '#A7D3F2', poor: '#E09A62' }[h.zone] });
      lines.push({ text: `${good ? '好小孩' : '壞小孩'}（乖巧度 ${h.behavior > 0 ? '+' : ''}${h.behavior}），家人已送 ${h.giftsFromParents} 個禮物`, color: h.behavior >= 3 && h.giftsFromParents <= 1 ? '#86E0A0' : undefined });
      lines.push({ text: `禮物 ${h.giftWeight} kg　投遞 ${h.deliverTime} 分鐘${h.hasCarrots ? '　有胡蘿蔔' : ''}`, color: '#A9B6D6' });
      lines.push({ text: `睡覺時間 ${hhmm(h.sleepStart)} – ${hhmm(h.sleepEnd)}`, color: '#A9B6D6' });
      if (h.deliveredAt != null) lines.push({ text: '已經送過了', color: '#A9B6D6' }); else if (h.wokenAt != null) lines.push({ text: '小孩已經被吵醒了', color: '#F0564A' });
    } else if (t.depot) lines.push({ text: '北極基地：補貨 25 分鐘' });
    else lines.push({ text: `空地 (${t.x}, ${t.y})　按住 Shift 再點：飛到這裡`, color: '#A9B6D6' });
    const cmd = cmdFor(t, true);
    if (cmd) lines.push(...outcome(cmd).lines);
    return lines;
  }
  function act(cmd) {
    if (mode !== 'manual' || !M.sim || M.sim.over || view.busy) return;
    const o = outcome(cmd);
    if (!o.ok) return say(o.lines[0].text, 'err');
    const from = M.sim.t; M.sim.apply(cmd); M.cmds.push(cmd); show(from);
  }
  function onPick(t, shift) {
    if (page !== 'play' || mode !== 'manual' || !M.sim) return;
    const cmd = cmdFor(t, shift);
    if (cmd) act(cmd); else if (!t.house && !t.depot) say('點房子送禮、點北極基地補貨；要飛到空地請按住 Shift 再點。');
  }
  async function onIdle() {
    if (mode !== 'manual' || !M.sim) return;
    const m = E.computeMetrics(M.sim), s = M.sim.santa;
    if (!M.sim.over) return say(`${hhmm(M.sim.t)}　業績 ${num(m.rawKPI)}　載重 ${s.load} kg　體力 ${Math.round(s.stamina)}。換你了：點一間房子，或點基地補貨。`);
    const mine = `天亮了！你的業績 ${num(m.rawKPI)}，送達 ${m.deliveredCount} 戶，需要的好小孩 ${m.needyGoodKids.delivered}/${m.needyGoodKids.total}，吵醒 ${m.woken} 次。`;
    const seed = M.seed, rv = rival(); say(mine + `\n計算${rv.name}的成績中……`, 'ok');
    if (M.rivalKpi === null) M.rivalKpi = (await runMatch(rv.src, seed)).metrics;
    if (mode !== 'manual' || M.seed !== seed || !M.sim.over) return;
    const b = M.rivalKpi, d = m.rawKPI - b.rawKPI;
    say(mine + `\n${rv.name}在這張地圖是 ${num(b.rawKPI)}（需要的好小孩 ${b.needyGoodKids.delivered}/${b.needyGoodKids.total}）——你${d > 0 ? '贏了 ' + num(d) : d < 0 ? '輸了 ' + num(-d) : '和它平手'}。`, d > 0 ? 'ok' : '');
  }
  function newGame() { M.seed = seedNow(); M.cmds = []; M.rivalKpi = null; M.sim = rebuild([]); show(0); scrollTo({ top: 0, behavior: 'smooth' }); }
  $('#m-new').onclick = () => { if (!M.cmds.length || M.sim.over || confirm('目前這一局會被放棄，確定重新開始嗎？')) newGame(); };
  $('#m-reload').onclick = () => act({ action: 'RELOAD' });
  $('#m-rest').onclick = () => act({ action: 'REST', duration: 10 });
  $('#m-undo').onclick = () => { if (!M.sim || !M.cmds.length || view.busy) return; M.cmds.pop(); M.sim = rebuild(M.cmds); show(M.sim.t); };
  $('#m-end').onclick = () => {
    if (!M.sim || M.sim.over || view.busy || !confirm('不再送禮，直接休息到天亮？')) return;
    const from = M.sim.t; while (!M.sim.over) { const c = { action: 'REST', duration: 60 }; M.sim.apply(c); M.cmds.push(c); } show(from);
  };
  function setMode(m) {
    mode = m;
    $$('.modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
    $('#g-bot').hidden = m !== 'bot'; $('#g-manual').hidden = m !== 'manual'; $('#bot-card').hidden = m !== 'bot'; $('#manual-help').hidden = m !== 'manual';
    view.setSpeed(m === 'manual' ? 3 : +$('#c-speed').value);
    if (m === 'manual') { if (M.sim && M.seed === seedNow()) show(M.sim.t); else newGame(); }
    else { view.setInteractive(false); if (view.live || !view.replay) loadReplay(D.replays[0], false); say('改一改「策略區」，按「執行並播放」，看看你的機器人表現如何。比較對象可以換成任何一位選手。'); }
  }
  $$('.modes button').forEach(b => { b.onclick = () => setMode(b.dataset.mode); });
  $('#seed').addEventListener('change', () => { if (page === 'play' && mode === 'manual' && (!M.cmds.length || M.sim.over)) newGame(); });

  // ============================ 啟動 ============================
  renderBoard(); renderReplayList(); renderPlayers();
  $('#rules').innerHTML = md(D.rules);
  const fromHash = () => go((location.hash || '#home').slice(1).replace(/[^a-z]/g, ''));
  fromHash(); addEventListener('hashchange', fromHash);
  if (Q.get('record') === '1') { go('watch'); loadReplay(D.replays[Math.max(0, Math.min(D.replays.length - 1, +(Q.get('r') || 0)))]); setClean(true); }
})();
