// 肉搜大作戰 — 網站主程式（純前端）。不上傳、不儲存、不改網址；網友的程式碼只在 Worker 裡執行。
// 所有不可信的字串（機器人名稱、回傳值、錯誤訊息、貼上的原始碼、筆記、載入的回放檔）一律只用 textContent 或 Canvas 顯示。
(function () {
  'use strict';
  const E = window.DOXX, V = window.DOXX_VIEW, WK = window.DOXX_WORKER, CHK = window.DOXX_CHECK;
  const D = window.ARENA_DATA || { bots: [], replays: [], rules: '', template: '', results: null, project: 'doxx', title: '肉搜大作戰' };
  const $ = (id) => document.getElementById(id);
  function el(tag, props, kids) {
    const n = document.createElement(tag);
    for (const k in (props || {})) { const v = props[k]; if (k === 'text') n.textContent = v; else if (k === 'class') n.className = v; else if (k === 'on') for (const ev in v) n.addEventListener(ev, v[ev]); else if (k === 'bg') n.style.background = v; else n[k] = v; }
    (kids || []).forEach(c => { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  const clear = (n) => { while (n.firstChild) n.removeChild(n.firstChild); };
  const pct = (x) => (x * 100).toFixed(0) + '%';
  const botById = {}; D.bots.forEach(b => { botById[b.id] = b; });
  const ME_COLOR = '#f2c94c', HUMAN_COLOR = '#ff4fa3';
  const validColor = (c) => (typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c) ? c : '#888888');
  function lighten(c, t) { const p = (i) => parseInt(c.substr(1 + i * 2, 2), 16); return '#' + [0, 1, 2].map(i => Math.round(p(i) + (255 - p(i)) * t).toString(16).padStart(2, '0')).join(''); }
  // 座位的代表色與頭像：同一支機器人坐多個座位時，後面的分身顏色調淡以便分辨
  function styleSeats(seats) {
    const seen = {}, colors = [], avatars = [];
    seats.forEach(s => {
      const b = botById[s.id], base = s.kind === 'human' ? HUMAN_COLOR : s.kind === 'me' ? ME_COLOR : b ? validColor(b.color) : '#888888', n = seen[s.id] = (seen[s.id] || 0) + 1;
      colors.push(n > 1 ? lighten(base, Math.min(0.6, 0.22 * (n - 1))) : base);
      avatars.push(s.kind === 'human' ? 'human' : s.kind === 'me' ? 'custom' : /^[a-z0-9_-]+$/.test(s.id) ? s.id : '');
    });
    return { colors: colors, avatars: avatars };
  }
  function download(blob, name) { const u = URL.createObjectURL(blob), a = el('a', { href: u, download: name }); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
  const safe = (s) => String(s).replace(/[^\w一-鿿-]+/g, '').slice(0, 16) || 'x';

  // ============================ Markdown → DOM（只產生文字節點） ============================
  function inline(parent, s) {
    const re = /(`[^`]+`|\*\*[^*]+\*\*)/g; let last = 0, m;
    while ((m = re.exec(s))) {
      if (m.index > last) parent.appendChild(document.createTextNode(s.slice(last, m.index)));
      parent.appendChild(m[0][0] === '`' ? el('code', { text: m[0].slice(1, -1) }) : el('strong', { text: m[0].slice(2, -2) }));
      last = m.index + m[0].length;
    }
    if (last < s.length) parent.appendChild(document.createTextNode(s.slice(last)));
    return parent;
  }
  function md(src) {
    const out = document.createDocumentFragment(), lines = String(src || '').replace(/\r/g, '').split('\n');
    let i = 0;
    const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map(s => s.trim());
    while (i < lines.length) {
      const l = lines[i];
      if (/^```/.test(l)) { const buf = []; i++; while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]); i++; out.appendChild(el('pre', { text: buf.join('\n') })); continue; }
      const h = /^(#{1,4})\s+(.*)$/.exec(l);
      if (h) { out.appendChild(inline(el('h' + h[1].length), h[2])); i++; continue; }
      if (/^\s*\|/.test(l) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
        const tb = el('table'), hr = el('tr'); cells(l).forEach(c => hr.appendChild(inline(el('th'), c))); tb.appendChild(el('thead', {}, [hr]));
        const body = el('tbody'); i += 2;
        while (i < lines.length && /^\s*\|/.test(lines[i])) { const tr = el('tr'); cells(lines[i]).forEach(c => tr.appendChild(inline(el('td'), c))); body.appendChild(tr); i++; }
        tb.appendChild(body); out.appendChild(tb); continue;
      }
      if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
        const ord = /^\s*\d+\./.test(l), list = el(ord ? 'ol' : 'ul');
        while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) { list.appendChild(inline(el('li'), lines[i].replace(/^\s*([-*]|\d+\.)\s+/, ''))); i++; }
        out.appendChild(list); continue;
      }
      if (/^>\s?/.test(l)) { const buf = []; while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, '')); out.appendChild(inline(el('blockquote'), buf.join(' '))); continue; }
      if (!l.trim()) { i++; continue; }
      const buf = []; while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|\s*\||\s*([-*]|\d+\.)\s|>)/.test(lines[i])) buf.push(lines[i++]);
      if (!buf.length) buf.push(lines[i++]);
      out.appendChild(inline(el('p'), buf.join(' ')));
    }
    return out;
  }

  // ============================ 播放舞台 ============================
  function Stage(root, cfg) {
    const self = this; cfg = cfg || {};
    const canvas = el('canvas', { class: 'stage', width: V.W, height: V.H }), ctx = canvas.getContext('2d');
    const st = { X: null, T: 0, playing: false, speed: 1, view: 'god', brain: -1, layout: 'live', cam: -1, human: -1, pins: [], colors: [], avatars: [], title: D.title, name: 'replay', live: false, target: 0, rec: null, raw: null, cursor: null };
    this.state = st; this.canvas = canvas;
    const TPS = 2.5;                                       // 1× 時每秒播放幾回合
    const btn = (text, fn, title) => el('button', { type: 'button', text: text, title: title || '', on: { click: fn } });
    const bPlay = btn('播放', () => self.toggle()), bPrev = btn('上一步', () => self.stepBy(-1)), bNext = btn('下一步', () => self.stepBy(1)), bHead = btn('回到開頭', () => self.seek(0));
    const tl = el('input', { type: 'range', className: 'timeline', min: 0, max: 180, step: 1, value: 0 }), tlabel = el('span', { class: 'tlabel' });
    tl.addEventListener('input', () => { st.playing = false; st.T = +tl.value; sync(); });
    const speed = el('select', { title: '播放速度' }); ['0.5', '1', '2', '4', '8'].forEach(s => speed.appendChild(el('option', { value: s, text: s + '×' }))); speed.value = '1';
    speed.addEventListener('change', () => { st.speed = +speed.value; });
    const view = el('select', { title: '視角（快捷鍵 1 / 2）' }); [['god', '上帝視角'], ['data', '大數據視角']].forEach(v => view.appendChild(el('option', { value: v[0], text: v[1] })));
    view.addEventListener('change', () => { st.view = view.value; sync(); });
    const brain = el('select', { title: 'AI 大腦圖層（快捷鍵 D）' });
    brain.addEventListener('change', () => { st.brain = +brain.value; sync(); });
    const layout = el('select', { title: '版面（快捷鍵 V）' }); [['live', '版面：現場＋資訊'], ['clean', '版面：只有現場'], ['panel', '版面：地圖＋面板']].forEach(v => layout.appendChild(el('option', { value: v[0], text: v[1] })));
    layout.addEventListener('change', () => { st.layout = layout.value; sync(); });
    const cam = el('select', { title: '鏡頭（快捷鍵 C）' });
    cam.addEventListener('change', () => { st.cam = +cam.value; sync(); });
    const bShot = btn('截圖', () => self.screenshot()), bRec = btn('錄影', () => self.toggleRec(), '錄下播放中的畫面（優先 MP4，不支援才用 WebM）'), bClean = btn('錄影模式', () => self.setRecMode(true), '隱藏所有按鈕與游標；空白鍵播放、R 錄影、Esc 離開');
    const file = el('input', { type: 'file', accept: '.json,application/json', className: 'hidden' });
    const bLoad = btn('載入回放檔', () => file.click()), bSave = btn('下載回放', () => { if (st.raw) download(new Blob([JSON.stringify(st.raw)], { type: 'application/json' }), self.fileBase() + '.json'); });
    file.addEventListener('change', () => {
      const f = file.files && file.files[0]; if (!f) return;
      const rd = new FileReader();
      rd.onload = () => { try { if (String(rd.result).length > 8e6) throw new Error('檔案太大'); const raw = JSON.parse(String(rd.result)); self.loadReplay(raw, { title: '自行載入的回放' }); if (cfg.onLoadFile) cfg.onLoadFile(null); } catch (e) { if (cfg.onLoadFile) cfg.onLoadFile('無法載入：' + String(e.message || e).slice(0, 200)); } file.value = ''; };
      rd.readAsText(f);
    });
    const bar = el('div', { class: 'controls' }, [bHead, bPrev, bPlay, bNext, tl, tlabel, speed, el('span', { class: 'sep' }), view, brain, layout, cam, el('span', { class: 'sep' }), bShot, bRec, bClean].concat(cfg.noFile ? [] : [bLoad, bSave, file]));
    root.appendChild(canvas); root.appendChild(bar);
    this.bar = bar;

    function draw() {
      if (!st.X) { ctx.fillStyle = '#0c0f17'; ctx.fillRect(0, 0, V.W, V.H); ctx.fillStyle = '#8ea0c0'; ctx.font = '600 34px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.fillText(cfg.empty || '尚未載入對局', V.W / 2, V.H / 2); return; }
      V.render(ctx, st.X, st.T, { view: st.human >= 0 && st.live ? 'data' : st.view, brain: st.brain, layout: st.layout, cam: st.cam, human: st.human, pins: st.live ? st.pins : [], colors: st.colors, avatars: st.avatars, title: st.title, live: st.live, cursor: st.live ? st.cursor : null });
    }
    function sync() {
      const nF = st.X ? st.X.frames.length - 1 : 0;
      tl.max = nF; tl.value = Math.floor(st.T); tlabel.textContent = '回合 ' + Math.min(nF, Math.floor(st.T)) + ' / ' + nF;
      bPlay.textContent = st.playing ? '暫停' : '播放'; view.value = st.view; brain.value = String(st.brain); layout.value = st.layout; cam.value = String(st.cam); speed.value = String(st.speed);
      [bPlay, bPrev, bNext, bHead, tl, view, brain, bSave].forEach(b => { b.disabled = st.live || !st.X; }); bShot.disabled = bRec.disabled = !st.X;
      draw(); if (cfg.onTime) cfg.onTime(st.T);
    }
    this.sync = sync; this.draw = draw;
    let last = 0;
    function tick(now) {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (st.X) {
        const nF = st.X.frames.length - 1;
        if (st.live) { if (st.T < st.target) { st.T = Math.min(st.target, st.T + dt * Math.max(4, (st.target - st.T) * 6)); sync(); } }
        else if (st.playing) { st.T = Math.min(nF, st.T + dt * TPS * st.speed); if (st.T >= nF) { st.playing = false; if (st.rec && st.rec.auto) setTimeout(() => self.stopRec(), 800); } sync(); }
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);

    this.fileBase = () => [D.project, st.X ? st.X.seats.map(s => safe(s.name)).join('-') : '', st.X ? 'seed' + safe(st.X.seed) : '', 't' + String(Math.floor(st.T)).padStart(3, '0')].join('_');
    this.setBrainOptions = () => { clear(cam); cam.appendChild(el('option', { value: '-1', text: '鏡頭：全景' })); if (st.X) st.X.seats.forEach((s, i) => cam.appendChild(el('option', { value: String(i), text: '鏡頭：跟著 p' + i + ' ' + s.name }))); clear(brain); brain.appendChild(el('option', { value: '-1', text: 'AI 大腦：關' })); if (st.X) st.X.seats.forEach((s, i) => brain.appendChild(el('option', { value: String(i), text: 'AI 大腦：p' + i + ' ' + s.name }))); };
    this.loadExpanded = (X, meta) => {
      meta = meta || {}; const sty = styleSeats(X.seats);
      st.X = X; st.colors = sty.colors; st.avatars = sty.avatars; st.T = meta.t || 0; st.playing = !!meta.autoplay; st.live = !!meta.live; st.human = meta.human >= 0 ? meta.human : -1; st.pins = []; st.target = 0; st.title = meta.title || D.title; st.raw = meta.raw || null;
      if (st.brain >= X.seats.length) st.brain = -1; if (st.cam >= X.seats.length) st.cam = -1;
      self.setBrainOptions(); sync();
    };
    this.loadReplay = (raw, meta) => { const X = E.expand(raw); self.loadExpanded(X, Object.assign({ raw: raw }, meta || {})); return X; };
    this.toggle = () => { if (!st.X || st.live) return; if (st.T >= st.X.frames.length - 1) st.T = 0; st.playing = !st.playing; sync(); };
    this.stepBy = (d) => { if (!st.X || st.live) return; st.playing = false; st.T = Math.max(0, Math.min(st.X.frames.length - 1, (d > 0 ? Math.floor(st.T) : Math.ceil(st.T)) + d)); sync(); };
    this.seek = (t) => { if (!st.X) return; st.playing = false; st.T = Math.max(0, Math.min(st.X.frames.length - 1, t)); sync(); };
    this.set = (o) => { Object.assign(st, o); sync(); };
    this.screenshot = () => { if (st.X) canvas.toBlob(b => { if (b) download(b, self.fileBase() + '.png'); }, 'image/png'); };
    this.toggleRec = () => (st.rec ? self.stopRec() : self.startRec());
    this.startRec = () => {
      if (!st.X || st.rec || !window.MediaRecorder || !canvas.captureStream) { if (!window.MediaRecorder) tlabel.textContent = '這個瀏覽器不支援錄影'; return; }
      const mime = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m));
      if (!mime) { tlabel.textContent = '這個瀏覽器不支援錄影'; return; }
      const stream = canvas.captureStream(60), rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 16000000 }), chunks = [], base = self.fileBase();
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = () => { stream.getTracks().forEach(t => t.stop()); download(new Blob(chunks, { type: mime.split(';')[0] }), base + (mime.indexOf('mp4') >= 0 ? '.mp4' : '.webm')); };
      rec.start(250); st.rec = { rec: rec, auto: true }; bRec.textContent = '停止錄影'; bRec.classList.add('recording');
      if (!st.playing && !st.live) { if (st.T >= st.X.frames.length - 1) st.T = 0; st.playing = true; sync(); }
    };
    this.stopRec = () => { if (!st.rec) return; try { st.rec.rec.stop(); } catch (e) {} st.rec = null; bRec.textContent = '錄影'; bRec.classList.remove('recording'); };
    this.setRecMode = (on) => { document.body.classList.toggle('rec', !!on); Stage.recStage = on ? self : null; };
    sync();
  }
  Stage.recStage = null;

  // ============================ 分頁 ============================
  const TABS = ['watch', 'play', 'board', 'players', 'rules'];
  let curTab = 'watch';
  function showTab(t) {
    if (TABS.indexOf(t) < 0) return; curTab = t;
    TABS.forEach(x => { $('tab-' + x).classList.toggle('on', x === t); });
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  }
  document.querySelectorAll('#tabs button').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));

  // ============================ 觀戰 ============================
  const watch = new Stage($('watchStage'), { empty: '從右邊選一局，或載入回放檔', onLoadFile: (err) => { $('watchHint').textContent = err || ''; $('watchHint').className = err ? 'status err' : 'hint'; renderReplayList(-1); renderInfo(null); } });
  let curHl = -1;
  function renderReplayList(active) {
    const box = $('replayList'); clear(box); curHl = active;
    D.replays.forEach((r, i) => box.appendChild(el('div', { class: 'item' + (i === active ? ' on' : ''), on: { click: () => openHighlight(i, {}) } }, [el('div', { class: 't', text: (i + 1) + '. ' + r.title }), el('div', { class: 's', text: r.why || '' })])));
    if (!D.replays.length) box.appendChild(el('p', { class: 'hint', text: '還沒有對局資料。' }));
  }
  function renderInfo(h) {
    const box = $('replayInfo'); clear(box); const X = watch.state.X; if (!X) return;
    X.seats.forEach((s, i) => { const b = botById[s.id]; box.appendChild(el('div', { class: 'seatline' }, [el('span', { class: 'dot', bg: watch.state.colors[i] }), el('span', { text: 'p' + i + '　' + s.name + (b ? '（' + b.model + '）' : '') }), el('span', { class: 'sc', text: X.final.scores[i] + ' 分・第 ' + X.final.places[i] + ' 名' })])); });
    box.appendChild(el('p', { class: 'hint', text: '種子 ' + String(X.seed).slice(0, 40) + (X.complete ? '' : '（未打完的回放）') }));
    const moments = h && h.moments && h.moments.length ? h.moments : [];
    if (!moments.length) { for (const f of X.frames) for (const e of f.events) if (e.type === 'DOX_SUCCESS' || e.type === 'DOX_FAIL') moments.push({ turn: e.turn, text: X.seats[+e.attackerId.slice(1)].name + (e.type === 'DOX_SUCCESS' ? ' 肉搜成功 → ' : ' 肉搜失敗 → ') + X.seats[+e.targetId.slice(1)].name }); }
    if (moments.length) {
      box.appendChild(el('h2', { text: '看點（點一下跳過去）' }));
      const ul = el('ul', { class: 'moments' });
      moments.slice(0, 60).forEach(m => { if (!Number.isInteger(m.turn)) return; ul.appendChild(el('li', { on: { click: () => { watch.seek(Math.max(0, m.turn - 3)); watch.toggle(); } } }, [el('span', { class: 'n', text: '第 ' + (Math.floor(m.turn / 36) + 1) + ' 天 t' + m.turn }), el('span', { text: String(m.text) })])); });
      box.appendChild(ul);
    }
  }
  function openHighlight(i, o) {
    const h = D.replays[i]; if (!h) return;
    try { watch.loadReplay(h.replay, { title: h.title, t: o.t || 0, autoplay: o.autoplay !== false }); } catch (e) { $('watchHint').textContent = '這局回放無法載入：' + String(e.message || e).slice(0, 200); return; }
    renderReplayList(i); renderInfo(h);
  }
  $('watchHint').textContent = D.demo ? '目前還沒有正式賽結果，以下是基準機器人的示範賽。' : '由正式賽挑出的精選對局。';

  // ============================ 榜單 ============================
  function renderBoard() {
    const page = $('boardPage'); clear(page); const R = D.results;
    page.appendChild(el('h2', { text: '榜單' }));
    if (!R) { page.appendChild(el('p', { class: 'hint', text: '尚未舉行正式賽。正式賽結束後，這裡會顯示所有選手的成績。' })); return; }
    page.appendChild(el('p', { class: 'hint', text: '共 ' + R.rounds + ' 輪、' + R.games + ' 局；每輪隨機分桌，每桌 6 席。勝率＝同桌兩兩比較名次。基準機器人陪榜、不佔名次。' }));
    const cols = ['名次', '選手', '模型', '勝率', '平均名次', '平均分數', '任務完成率', '肉搜成功 / 局', '舉報準確率', '被肉搜 / 局', '備註'];
    const tb = el('table'), hr = el('tr'); cols.forEach((c, i) => hr.appendChild(el('th', { text: c, className: i >= 3 && i <= 9 ? 'num' : '' }))); tb.appendChild(el('thead', {}, [hr]));
    const body = el('tbody');
    R.table.forEach(t => {
      const tr = el('tr', { class: t.kind === 'baseline' || t.guest ? 'baseline' : '' });
      const cell = (v, num) => tr.appendChild(el('td', { text: String(v), className: num ? 'num' : '' }));
      cell(t.rank || '－'); tr.appendChild(el('td', {}, [el('span', { class: 'dot', bg: validColor(t.color) }), ' ' + t.name])); cell(t.model);
      cell(pct(t.winRate), 1); cell(t.avgPlace.toFixed(2), 1); cell(Math.round(t.avgScore), 1); cell(pct(t.taskRate), 1); cell(t.doxOk.toFixed(2), 1); cell(t.doxAcc === null ? '-' : pct(t.doxAcc), 1); cell(t.doxxed.toFixed(2), 1);
      cell(t.kind === 'baseline' ? '基準' : t.guest ? '對照組' : t.backup ? '備份版' : '');
      body.appendChild(tr);
    });
    tb.appendChild(body); page.appendChild(tb);
    if (R.dnf && R.dnf.length) page.appendChild(el('p', { class: 'hint', text: '失格：' + R.dnf.map(d => d.name).join('、') }));
  }

  // ============================ 選手 ============================
  const assetSet = {}; (D.assets || []).forEach(a => { if (/^[a-z0-9-]+\.(svg|png|webp|jpg)$/.test(a)) assetSet[a.replace(/\.\w+$/, '')] = a; });
  function avaEl(b) { const n = el('span', { class: 'ava', bg: validColor(b.color) }), f = /^[a-z0-9_-]+$/.test(b.id) && assetSet['avatar-' + b.id]; if (f) { n.style.backgroundImage = 'url(assets/' + f + ')'; n.style.backgroundSize = 'cover'; n.style.backgroundPosition = 'center'; } n.style.borderColor = validColor(b.color); return n; }
  let curBot = null, curSub = 'source';
  function renderPlayers() {
    const list = $('playerList'); clear(list);
    const rows = D.results ? D.results.table : [], rk = {}; rows.forEach(r => { rk[r.id] = r; });
    const sorted = D.bots.slice().sort((a, b) => (a.kind === 'baseline') - (b.kind === 'baseline') || ((rk[a.id] || {}).rank || 99) - ((rk[b.id] || {}).rank || 99));
    list.appendChild(el('h2', { text: '選手與基準' }));
    sorted.forEach(b => {
      const r = rk[b.id];
      list.appendChild(el('div', { class: 'card' + (curBot === b.id ? ' on' : ''), on: { click: () => { curBot = b.id; renderPlayers(); } } }, [avaEl(b), el('div', {}, [el('div', { class: 'nm', text: b.name }), el('div', { class: 'mo', text: b.model })]), el('span', { class: 'rk', text: b.kind === 'baseline' ? '基準' : r && r.rank ? '第 ' + r.rank + ' 名' : '' })]));
    });
    const page = $('playerPage'); clear(page);
    const b = botById[curBot]; if (!b) { page.appendChild(el('p', { class: 'hint', text: '從左邊選一位選手，可以看成績、機器人原始碼與開發筆記。' })); return; }
    page.appendChild(el('h2', { text: b.name + (b.backup ? '（備份版）' : '') })); page.appendChild(el('p', { class: 'hint', text: b.model }));
    const r = rk[b.id];
    if (r) page.appendChild(el('p', { text: (r.rank ? '第 ' + r.rank + ' 名　' : '陪榜　') + '勝率 ' + pct(r.winRate) + '　平均名次 ' + r.avgPlace.toFixed(2) + '　平均分數 ' + Math.round(r.avgScore) + '　任務完成率 ' + pct(r.taskRate) + '　肉搜成功 ' + r.doxOk.toFixed(2) + ' 次 / 局（準確率 ' + (r.doxAcc === null ? '-' : pct(r.doxAcc)) + '）　被肉搜 ' + r.doxxed.toFixed(2) + ' 次 / 局' }));
    const sub = el('div', { class: 'subtabs' });
    [['source', '機器人原始碼'], ['notes', '開發筆記']].forEach(s => sub.appendChild(el('button', { type: 'button', text: s[1], class: curSub === s[0] ? 'on' : '', on: { click: () => { curSub = s[0]; renderPlayers(); } } })));
    sub.appendChild(el('button', { type: 'button', text: '複製到我的編輯器', on: { click: () => { $('code').value = b.source; showTab('play'); setCodeStatus('已把「' + b.name + '」的程式碼放進編輯器，可以從這裡改起。', 'ok'); } } }));
    page.appendChild(sub);
    if (curSub === 'source') page.appendChild(el('pre', { text: b.source }));
    else if (b.notes) { const box = el('div', { class: 'md' }); box.appendChild(md(b.notes)); page.appendChild(box); }
    else page.appendChild(el('p', { class: 'hint', text: b.kind === 'baseline' ? '基準機器人沒有開發筆記。' : '這位選手沒有交筆記。' }));
  }

  // ============================ 試玩 ============================
  const play = new Stage($('playStage'), { empty: '在右邊設定座位後按「開始對戰」', noFile: false, onLoadFile: () => {} });
  const SEATS = 6, seatSel = [];
  (function buildSeats() {
    const box = $('seatConfig'), base = D.bots.filter(b => b.kind === 'baseline'), others = D.bots.filter(b => b.kind !== 'baseline');
    for (let i = 0; i < SEATS; i++) {
      const s = el('select');
      s.appendChild(el('option', { value: '@me', text: '你的程式' })); s.appendChild(el('option', { value: '@human', text: '真人（你自己下場）' }));
      base.concat(others).forEach(b => s.appendChild(el('option', { value: b.id, text: b.name + '（' + b.model + '）' })));
      s.value = i === 0 ? '@me' : base.length ? base[(i - 1) % base.length].id : '@me';
      s.addEventListener('change', () => { if (s.value === '@human') seatSel.forEach(o => { if (o !== s && o.value === '@human') o.value = '@me'; }); });   // 一場最多一位真人
      seatSel.push(s); box.appendChild(el('div', { class: 'seat' }, [el('span', { class: 'tag', text: 'p' + i }), s]));
    }
  })();
  $('code').value = D.template || '';
  function setCodeStatus(s, cls) { $('codeStatus').textContent = s; $('codeStatus').className = 'status ' + (cls || ''); }
  function setPlayStatus(s, cls) { $('playStatus').textContent = s; $('playStatus').className = 'status ' + (cls || ''); }
  function checkCode() { const r = CHK.checkSource($('code').value); setCodeStatus(r.ok ? '格式檢查通過（' + r.bytes + ' bytes）。' : '格式有問題：\n- ' + r.errors.join('\n- '), r.ok ? 'ok' : 'err'); return r.ok; }
  $('btnCheck').addEventListener('click', checkCode);
  $('btnReset').addEventListener('click', () => { $('code').value = D.template || ''; setCodeStatus('已還原成範本（弱基準「隔壁老王」）。', 'ok'); });
  $('code').addEventListener('keydown', (e) => { if (e.key === 'Tab') { e.preventDefault(); const t = e.target, s = t.selectionStart; t.setRangeText('  ', s, t.selectionEnd, 'end'); } });

  let match = null;                                        // 進行中的對戰
  const human = { seat: -1, obs: null, resolve: null, airplane: false, report: null, timer: null, deadline: 0 };
  function humanCtrl(seat) {
    return {
      human: true,
      init() { human.seat = seat; return Promise.resolve({ ok: true }); },
      step(obs) { return new Promise(res => { human.obs = obs; human.airplane = false; human.report = null; human.resolve = res; updatePins(obs); if ($('optTimer').checked) { human.deadline = Date.now() + 10000; human.timer = setTimeout(() => humanAct('STAY'), 10000); } renderHumanBar(); }); },
      terminate() { if (human.timer) clearTimeout(human.timer); human.timer = null; const r = human.resolve; human.resolve = null; if (r) r({ action: { move: 'STAY' }, fault: null }); },
    };
  }
  function humanAct(move) {
    if (!human.resolve) return;
    if (human.timer) clearTimeout(human.timer); human.timer = null;
    const r = human.resolve; human.resolve = null; hidePopup();
    r({ action: { move: move, airplane: human.airplane, report: human.report }, fault: null });
    renderHumanBar();
  }
  // 圖釘：每回合依最近鄰跟著點移動；有兩個以上一樣近的候選就標成虛線（可能跟丟）
  function updatePins(obs) {
    const pins = play.state.pins, keep = [];
    pins.forEach(p => {
      let best = 9, cells = {};
      obs.dots.forEach(d => { const dd = Math.abs(d[0] - p.x) + Math.abs(d[1] - p.y); if (dd <= 1) { if (dd < best) { best = dd; cells = {}; } if (dd === best) cells[d[0] + ',' + d[1]] = d; } });
      const ks = Object.keys(cells);
      if (!ks.length) { p.lost = (p.lost || 0) + 1; p.unsure = true; if (p.lost <= 3) keep.push(p); return; }
      p.lost = 0; if (ks.length > 1) p.unsure = true; p.x = cells[ks[0]][0]; p.y = cells[ks[0]][1]; keep.push(p);
    });
    if ($('optAssist').checked) obs.events.forEach(ev => {
      if (ev.type !== 'CHECKIN' || ev.playerId === obs.me.id) return;
      const l = obs.landmarks[ev.landmarkId], n = E.H.countAt(obs.dots, l.x, l.y), i = +ev.playerId.slice(1);
      for (let j = keep.length - 1; j >= 0; j--) if (keep[j].label.indexOf(ev.playerId) === 0) keep.splice(j, 1);
      keep.push({ x: l.x, y: l.y, color: play.state.colors[i], label: ev.playerId + (n > 1 ? '?' : ''), unsure: n > 1, lost: 0 });
    });
    play.state.pins = keep;
  }
  function renderHumanBar() {
    const bar = $('humanBar'); clear(bar);
    if (!match || human.seat < 0 || !human.obs || match.done) { bar.classList.add('hidden'); return; }
    bar.classList.remove('hidden');
    const o = human.obs, me = o.me, waiting = !!human.resolve, L = o.landmarks;
    const info = el('div', { class: 'info' });
    info.appendChild(el('div', { text: '你是 ' + me.id + '　第 ' + o.day + ' 天 ' + (o.isNight ? '夜晚' : '白天') + ' ' + o.turnInDay + ' / 36　電量 ' + me.battery + '　今晚已睡 ' + me.sleepTurnsTonight + ' / 2' + (me.reportCooldown ? '　舉報冷卻 ' + me.reportCooldown : '') }));
    info.appendChild(el('div', { text: '任務：' + me.tasks.map(t => L[t.landmarkId].name + (t.done ? '（已打卡）' : '')).join('、') + '　家：#' + me.homeId + (me.nextHomeId !== null ? '（被肉搜了！明天搬到 #' + me.nextHomeId + '）' : '') }));
    info.appendChild(el('div', { class: 'hint', text: waiting ? '輪到你了' + (human.airplane ? '　本回合開飛航' : '') + (human.report ? '　本回合舉報 ' + human.report.targetId + ' 住 #' + human.report.houseId : '') : '等其他玩家…' }));
    bar.appendChild(info);
    const b = (t, cls, fn) => el('button', { type: 'button', text: t, class: cls, disabled: !waiting, on: { click: fn } });
    bar.appendChild(el('div', { class: 'pad' }, [b('上', 'u', () => humanAct('UP')), b('左', 'l', () => humanAct('LEFT')), b('下', 'd', () => humanAct('DOWN')), b('右', 'r', () => humanAct('RIGHT'))]));
    bar.appendChild(b('停留', '', () => humanAct('STAY')));
    bar.appendChild(b(human.airplane ? '飛航：開' : '飛航：關', human.airplane ? 'on' : '', () => { if (me.battery > 0) { human.airplane = !human.airplane; renderHumanBar(); } }));
    if (human.report) bar.appendChild(b('取消舉報', '', () => { human.report = null; renderHumanBar(); }));
  }
  function hidePopup() { $('popup').classList.add('hidden'); play.state.cursor = null; play.draw(); }
  play.canvas.addEventListener('click', (ev) => {
    if (!match || !human.resolve || !human.obs) return;
    const rc = play.canvas.getBoundingClientRect(), cell = V.cellAt((ev.clientX - rc.left) * V.W / rc.width, (ev.clientY - rc.top) * V.H / rc.height, E.CONFIG.MAP);
    const pop = $('popup'); clear(pop); if (!cell) return hidePopup();
    const o = human.obs, hid = E.H.houseAt(o.houses, cell.x, cell.y), nd = E.H.countAt(o.dots, cell.x, cell.y), others = o.scoreboard.filter(s => s.id !== o.me.id);
    if (hid < 0 && !nd && !play.state.pins.some(p => p.x === cell.x && p.y === cell.y)) return hidePopup();
    const add = (t, fn, dis) => pop.appendChild(el('button', { type: 'button', text: t, disabled: !!dis, on: { click: () => { fn(); hidePopup(); renderHumanBar(); } } }));
    if (nd) { pop.appendChild(el('h3', { text: '這格有 ' + nd + ' 個點：貼圖釘' })); others.forEach(s => add('標記為 ' + s.id + '（' + match.seats[+s.id.slice(1)].name + '）', () => { play.state.pins = play.state.pins.filter(p => p.label.indexOf(s.id) !== 0); play.state.pins.push({ x: cell.x, y: cell.y, color: play.state.colors[+s.id.slice(1)], label: s.id, unsure: nd > 1, lost: 0 }); })); }
    if (play.state.pins.some(p => p.x === cell.x && p.y === cell.y)) add('清除這格的圖釘', () => { play.state.pins = play.state.pins.filter(p => !(p.x === cell.x && p.y === cell.y)); });
    if (hid >= 0) { pop.appendChild(el('h3', { text: '住宅 #' + hid + '：肉搜舉報' + (o.me.reportCooldown ? '（冷卻中，還要 ' + o.me.reportCooldown + ' 回合）' : '') })); others.forEach(s => add('舉報 ' + s.id + '（' + match.seats[+s.id.slice(1)].name + '）住這裡' + (s.immune ? '　免疫中' : ''), () => { human.report = { targetId: s.id, houseId: hid }; }, s.immune || o.me.reportCooldown > 0 || hid === o.me.homeId)); }
    add('取消', () => {});
    pop.classList.remove('hidden'); const pw = pop.offsetWidth, ph = pop.offsetHeight;                     // 先顯示再量大小，貼著游標但不超出視窗
    pop.style.left = Math.max(8, Math.min(window.innerWidth - pw - 8, ev.clientX + 12)) + 'px'; pop.style.top = Math.max(8, Math.min(window.innerHeight - ph - 8, ev.clientY + 12)) + 'px';
    play.state.cursor = cell; play.draw();
  });

  function renderResult(X, errs) {
    const box = $('resultPanel'); clear(box); if (!X) return;
    box.appendChild(el('h2', { text: '結算' }));
    const tb = el('table'), hr = el('tr'); ['名次', '座位', '玩家', '分數', '任務完成率', '沒睡滿', '肉搜成功 / 失敗', '舉報準確率', '被肉搜', '開飛航', '逾時 / 錯誤'].forEach((c, i) => hr.appendChild(el('th', { text: c, className: i >= 3 ? 'num' : '' }))); tb.appendChild(el('thead', {}, [hr]));
    const body = el('tbody'), order = X.seats.map((s, i) => i).sort((a, b) => X.final.places[a] - X.final.places[b]);
    order.forEach(i => {
      const s = X.final.stats[i], seat = X.seats[i], tr = el('tr', { class: seat.kind === 'me' || seat.kind === 'human' ? 'me' : seat.kind === 'baseline' ? 'baseline' : '' });
      const cell = (v, num) => tr.appendChild(el('td', { text: String(v), className: num ? 'num' : '' }));
      cell(X.final.places[i]); cell('p' + i); tr.appendChild(el('td', {}, [el('span', { class: 'dot', bg: play.state.colors[i] }), ' ' + seat.name]));
      cell(X.final.scores[i], 1); cell(pct(s.checkins / (X.config.DAYS * 2)), 1); cell(s.noSleep, 1); cell(s.doxOk + ' / ' + s.doxFail, 1); cell(s.doxOk + s.doxFail ? pct(s.doxOk / (s.doxOk + s.doxFail)) : '-', 1); cell(s.doxxed, 1); cell(s.airplane, 1); cell(s.timeouts + ' / ' + s.errors + (s.disabled ? '（掛機）' : ''), 1);
      body.appendChild(tr);
    });
    tb.appendChild(body); box.appendChild(tb);
    (errs || []).forEach((e, i) => { if (e) box.appendChild(el('p', { class: 'status err', text: 'p' + i + ' ' + X.seats[i].name + ' 的錯誤訊息：' + String(e).slice(0, 300) })); });
    box.appendChild(el('p', { class: 'hint', text: '結果只留在這個分頁裡，關掉就消失。想留存可以按「下載回放」。' }));
  }
  async function startMatch() {
    if (match) return;
    const picks = seatSel.map(s => s.value), usesMe = picks.indexOf('@me') >= 0;
    if (usesMe && !checkCode()) { setPlayStatus('你的程式沒有通過格式檢查，請先修正。', 'err'); return; }
    const code = $('code').value, seedRaw = $('seedInput').value.trim();
    if (seedRaw && !/^[\w.-]{1,32}$/.test(seedRaw)) { setPlayStatus('種子只能用英數、底線、點、連字號（最多 32 字）。', 'err'); return; }
    const seed = seedRaw || 'play-' + Math.floor(Math.random() * 1e9);
    const hSeat = picks.indexOf('@human');
    const seats = picks.map(p => (p === '@me' ? { id: 'me', name: '你的程式', kind: 'me' } : p === '@human' ? { id: 'human', name: '你', kind: 'human' } : { id: p, name: botById[p].name, kind: botById[p].kind === 'baseline' ? 'baseline' : 'bot' }));
    const ctrls = picks.map((p, i) => (p === '@human' ? humanCtrl(i) : WK.makeWorkerBot(p === '@me' ? code : botById[p].source)));
    const m = match = { seats: seats, stop: false, done: false };
    human.seat = -1; human.obs = null; play.state.pins = []; clear($('resultPanel'));
    $('btnStart').disabled = true; $('btnStop').disabled = false; setPlayStatus('對戰中…（種子 ' + seed + '）');
    let live = null;
    const res = await WK.runGameAsync(seed, ctrls, {
      seats: seats, stopped: () => m.stop,
      onStart(g) { if (hSeat >= 0) { live = { seed: seed, config: g.config, houses: g.houses, landmarks: E.LANDMARKS, seats: seats, frames: [Object.assign(g.frame(), { debug: [], faults: [] })], final: g.final(), complete: false }; play.loadExpanded(live, { live: true, human: hSeat, title: '真人對戰' }); } },
      onTurn(g, errs) {
        if (live) { live.frames.push(Object.assign(g.frame(), { debug: [], faults: [] })); play.state.target = live.frames.length - 1; }
        else if (g.turn % 12 === 0) { setPlayStatus('對戰中… 回合 ' + g.turn + ' / ' + g.total); return new Promise(r => setTimeout(r, 0)); }
      },
    }).catch(e => ({ error: e }));
    m.done = true; match = null; $('btnStart').disabled = false; $('btnStop').disabled = true; renderHumanBar(); hidePopup();
    if (res.error) { setPlayStatus('對戰出錯：' + String(res.error.message || res.error).slice(0, 200), 'err'); return; }
    let X; try { X = play.loadReplay(res.replay, { title: hSeat >= 0 ? '真人對戰（上帝視角重播）' : '試玩對戰', autoplay: hSeat < 0, t: hSeat >= 0 ? Math.max(0, res.replay.actions.length - 1) : 0 }); } catch (e) { setPlayStatus('回放展開失敗：' + String(e.message || e).slice(0, 200), 'err'); return; }
    renderResult(X, res.errors);
    setPlayStatus(res.finished ? '對戰結束（種子 ' + seed + '）。下面是結算，可以用上方的控制列重播。' : '對戰已中止。', res.finished ? 'ok' : '');
  }
  $('btnStart').addEventListener('click', startMatch);
  $('btnStop').addEventListener('click', () => { if (match) { match.stop = true; if (human.resolve) humanAct('STAY'); } });
  window.addEventListener('pagehide', () => { if (match) { match.stop = true; if (human.resolve) humanAct('STAY'); } });

  // ============================ 鍵盤 ============================
  document.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT' || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (curTab === 'play' && human.resolve) {
      const mv = { w: 'UP', a: 'LEFT', s: 'DOWN', d: 'RIGHT', ArrowUp: 'UP', ArrowLeft: 'LEFT', ArrowDown: 'DOWN', ArrowRight: 'RIGHT', ' ': 'STAY' }[k];
      if (mv) { e.preventDefault(); return humanAct(mv); }
      if (k === 'c') { const n = play.state.X ? play.state.X.seats.length : 0; play.set({ cam: play.state.cam === human.seat ? -1 : human.seat }); return; }
      if (k === 'f') { if (human.obs.me.battery > 0) { human.airplane = !human.airplane; renderHumanBar(); } return; }
      return;
    }
    const st = Stage.recStage || (curTab === 'watch' ? watch : curTab === 'play' ? play : null); if (!st) return;
    if (k === ' ') { e.preventDefault(); st.toggle(); }
    else if (k === 'ArrowLeft') st.stepBy(-1); else if (k === 'ArrowRight') st.stepBy(1);
    else if (k === '1') st.set({ view: 'god' }); else if (k === '2') st.set({ view: 'data' }); else if (k === '3') st.set({ view: 'god', brain: st.state.brain >= 0 ? st.state.brain : 0 });
    else if (k === 'd') { const n = st.state.X ? st.state.X.seats.length : 0; st.set({ brain: st.state.brain + 1 >= n ? -1 : st.state.brain + 1 }); }
    else if (k === 'v') st.set({ layout: { live: 'clean', clean: 'panel', panel: 'live' }[st.state.layout] });
    else if (k === 'c') { const n = st.state.X ? st.state.X.seats.length : 0; st.set({ cam: st.state.cam + 1 >= n ? -1 : st.state.cam + 1 }); }
    else if (k === 'r' && Stage.recStage) st.toggleRec();
    else if (k === 'Escape' && Stage.recStage) { st.stopRec(); st.setRecMode(false); }
  });

  // ============================ 啟動：素材與網址參數（只接受白名單格式） ============================
  V.onAsset = () => { watch.draw(); play.draw(); };
  V.setAssets(D.assets || []);
  renderBoard(); renderPlayers(); $('rulesPage').appendChild(md(D.rules));
  const q = new URLSearchParams(window.location.search), P = {};
  [['tab', /^(watch|play|board|players|rules)$/], ['hl', /^\d{1,3}$/], ['t', /^\d{1,3}$/], ['view', /^(god|data)$/], ['brain', /^[0-5]$/], ['cam', /^[0-5]$/], ['layout', /^(live|clean|panel)$/], ['speed', /^(0\.5|1|2|4|8)$/], ['rec', /^1$/]].forEach(w => { const v = q.get(w[0]); if (v !== null && w[1].test(v)) P[w[0]] = v; });
  showTab(P.tab || 'watch');
  renderReplayList(-1);
  if (D.replays.length) {
    const i = P.hl !== undefined && +P.hl < D.replays.length ? +P.hl : 0;
    openHighlight(i, { t: P.t !== undefined ? +P.t : 0, autoplay: P.hl !== undefined && !P.rec });
    watch.set({ view: P.view || 'god', brain: P.brain !== undefined ? +P.brain : -1, cam: P.cam !== undefined ? +P.cam : -1, layout: P.layout || 'live', speed: P.speed ? +P.speed : 1 });
    if (P.rec) watch.setRecMode(true);
  }
})();
