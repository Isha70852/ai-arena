// 網站主程式：觀戰、試玩、榜單、選手、規則。
// 純前端：不連網、不上傳、不記憶。所有來自資料檔或使用者檔案的文字只用 textContent 或 Canvas 顯示。
(function () {
  'use strict';
  const D = window.ARENA_DATA, M = window.CoffeeMenu, E = window.CoffeeEngine, V = window.CoffeeView;
  const OPT = { labSec: D.labSec || 4, cupSec: D.cupSec || 2, total: 60 };
  const $ = (id) => document.getElementById(id);
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; }
  const clear = (n) => { while (n.firstChild) n.removeChild(n.firstChild); };
  const mmss = (s) => { s = Math.max(0, Math.floor(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const fmt = (x) => (+x).toFixed(1);
  const str = (v, n) => String(v == null ? '' : v).slice(0, n);

  // ---------- 分頁 ----------
  function showPage(name) {
    document.querySelectorAll('.page').forEach(p => p.classList.toggle('on', p.id === 'page-' + name));
    document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.page === name));
    if (name !== 'watch') setPlaying(false);
    if (name === 'play') drawPlay();
  }
  document.querySelectorAll('#nav button').forEach(b => b.addEventListener('click', () => showPage(b.dataset.page)));

  // ---------- 簡易 Markdown（只產生 DOM 節點，內容一律 textContent） ----------
  const plain = (s) => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  function renderMd(box, md) {
    clear(box);
    const lines = String(md || '').split(/\r?\n/); let i = 0, para = [];
    const flush = () => { if (para.length) { box.appendChild(el('p', null, plain(para.join(' ')))); para = []; } };
    while (i < lines.length) {
      const ln = lines[i];
      if (/^```/.test(ln)) { flush(); const buf = []; i++; while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]); i++; box.appendChild(el('pre', null, buf.join('\n'))); continue; }
      const h = /^(#{1,4})\s+(.*)$/.exec(ln);
      if (h) { flush(); box.appendChild(el('h' + Math.min(3, h[1].length), null, plain(h[2]))); i++; continue; }
      if (/^\s*\|/.test(ln)) {
        flush(); const tb = el('table'); let first = true;
        while (i < lines.length && /^\s*\|/.test(lines[i])) {
          const cells = lines[i].trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()); i++;
          if (cells.every(c => /^:?-+:?$/.test(c))) continue;
          const tr = el('tr'); cells.forEach(c => tr.appendChild(el(first ? 'th' : 'td', null, plain(c)))); tb.appendChild(tr); first = false;
        }
        box.appendChild(tb); continue;
      }
      if (/^\s*([-*]|\d+\.)\s+/.test(ln)) {
        flush(); const ordered = /^\s*\d+\./.test(ln), list = el(ordered ? 'ol' : 'ul');
        while (i < lines.length && (/^\s*([-*]|\d+\.)\s+/.test(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && list.lastChild))) {
          if (/^\s*([-*]|\d+\.)\s+/.test(lines[i]) && !/^\s{3,}/.test(lines[i])) list.appendChild(el('li', null, plain(lines[i].replace(/^\s*([-*]|\d+\.)\s+/, ''))));
          else list.lastChild.textContent += '　' + plain(lines[i].trim().replace(/^[-*]\s+/, '・'));
          i++;
        }
        box.appendChild(list); continue;
      }
      if (!ln.trim()) { flush(); i++; continue; }
      para.push(ln.trim()); i++;
    }
    flush();
  }

  // ---------- 回放 ----------
  const P = (id) => D.players[id];
  function buildReplay(pid, view) {
    const p = P(pid); if (!p) return null;
    const player = { id: pid, name: p.name, model: p.model, color: p.color };
    if (view === 'lab') return p.lab ? { project: D.project, kind: 'lab', player, dclass: p.lab.dclass, steps: p.lab.steps } : null;
    const w = +view.slice(1) - 1; if (!D.weeks[w] || !p.runs[w]) return null;
    return { project: D.project, kind: 'week', player, week: w + 1, seed: D.weeks[w].seed, cups: D.weeks[w].cups, decisions: p.runs[w].d.split('').map(Number), score: p.runs[w].score };
  }
  // 使用者載入的回放檔：只取出認得的欄位，並限制型別與長度
  function sanitize(o) {
    if (!o || typeof o !== 'object' || (o.kind !== 'lab' && o.kind !== 'week')) throw new Error('不是這個比賽的回放檔');
    const num = (v, a, b) => { v = Number(v); return isFinite(v) ? Math.max(a, Math.min(b, v)) : a; };
    const looks = (l) => (Array.isArray(l) ? l.filter(x => M.LOOKS.indexOf(x) >= 0) : []);
    const order = (r) => { if (!r || typeof r !== 'object') return { special: '?' }; if (r.special != null) return { special: str(r.special, 40) }; const n = M.normalizeOrder(r); return n.ok ? n.order : { special: str(JSON.stringify(r), 40) }; };
    const res = (v) => (v === 'lethal' || v === 'burn' ? v : 'normal');
    const pl = o.player || {}, player = { id: str(pl.id, 24).replace(/[^a-z0-9_-]/gi, '') || 'file', name: str(pl.name, 24), model: str(pl.model, 60), color: /^#[0-9a-f]{6}$/i.test(pl.color) ? pl.color : '#999999' };
    if (o.kind === 'lab') {
      if (!Array.isArray(o.steps) || o.steps.length > 200) throw new Error('回放檔格式不對');
      return { project: D.project, kind: 'lab', player, fromFile: true,
        dclass: (Array.isArray(o.dclass) ? o.dclass : []).slice(0, 12).map(d => ({ id: str(d && d.id, 8), alive: !!(d && d.alive) })),
        steps: o.steps.map((s, i) => { const t = s.truth || {}; const a = s.action === 'drink' || s.action === 'pour' || s.action === 'oor' ? s.action : 'pour'; return { n: i + 1, day: num(s.day, 1, 9), index: num(s.index, 1, 99), order: order(s.order), oor: !!s.oor || a === 'oor', looks: looks(s.looks), action: a, subject: str(s.subject, 8), result: a === 'drink' ? res(s.result || t.result) : undefined, truth: { lethal: !!t.lethal, result: res(t.result) } }; }) };
    }
    if (!Array.isArray(o.cups) || !o.cups.length || o.cups.length > 400 || !Array.isArray(o.decisions)) throw new Error('回放檔格式不對');
    return { project: D.project, kind: 'week', player, fromFile: true, week: num(o.week, 1, 99), seed: str(o.seed, 40),
      cups: o.cups.map(c => ({ day: num(c.day, 1, 9), index: num(c.index, 1, 99), staff: str(c.staff, 8), order: order(c.order), kind: ['std', 'joe', 'surprise', 'harmless'].indexOf(c.kind) >= 0 ? c.kind : 'std', looks: looks(c.looks), lethal: !!c.lethal, causes: [], result: res(c.result) })),
      decisions: o.cups.map((c, i) => (o.decisions[i] ? 1 : 0)) };
  }

  const cv = $('cv'), ctx = cv.getContext('2d');
  let rep = null, viewName = 'lab', T = 0, playing = false, speed = 1, last = 0;
  const dur = () => (rep ? V.duration(rep, OPT) : 0), unit = () => (rep && rep.kind === 'lab' ? OPT.labSec : OPT.cupSec);
  function render() {
    if (!rep) { ctx.fillStyle = '#111'; ctx.fillRect(0, 0, V.W, V.H); return; }
    V.draw(ctx, rep, T, OPT);
    $('seek').value = String(Math.round(1000 * T / Math.max(1, dur())));
    $('clock').textContent = mmss(T) + ' / ' + mmss(dur());
  }
  function setPlaying(on) { playing = on && !!rep; $('btn-play').textContent = playing ? '暫停' : '播放'; last = 0; }
  function frame(now) {
    if (playing) {
      if (last) T += (now - last) / 1000 * speed;
      last = now;
      if (T >= dur()) { T = dur(); setPlaying(false); if (recorder) stopRec(); }
      render();
    }
    if (playT.on) drawPlay(now);
    requestAnimationFrame(frame);
  }
  function setReplay(r, name, t) { rep = r; viewName = name; T = Math.max(0, Math.min(t || 0, dur())); setPlaying(false); render(); note(); }
  function note() {
    const n = $('watch-note');
    if (!rep) { n.textContent = '沒有可以播放的回放。'; return; }
    n.textContent = rep.kind === 'lab' ? '實驗期：選手每點一杯，先看外表，再決定給 D 級人員喝或倒掉。倒掉的杯子會另外標出「其實」是不是致命——那是觀眾才看得到的資訊。'
      : '營業週：員工點單，選手的程式在飲料做出來之前決定放行或攔截。被攔截的杯子，程式看不到外表和結果。' + (rep.fromFile ? '' : '這一週 ' + rep.score + ' 分（全部判對是 ' + (D.perfect[rep.week - 1] != null ? D.perfect[rep.week - 1] : '?') + ' 分）。');
  }
  function fillViews(pid, keep) {
    const s = $('sel-view'), p = P(pid); clear(s);
    if (p && p.lab) { const o = el('option', null, '實驗期（' + p.lab.steps.length + ' 杯）'); o.value = 'lab'; s.appendChild(o); }
    if (p) p.runs.forEach((r, w) => { const o = el('option', null, '營業週 第 ' + (w + 1) + ' 週（' + r.score + ' 分）'); o.value = 'w' + (w + 1); s.appendChild(o); });
    if (keep && Array.prototype.some.call(s.options, o => o.value === keep)) s.value = keep;
  }
  function open(pid, view, t) {
    if (!P(pid)) return;
    $('sel-player').value = pid; fillViews(pid, view);
    const v = $('sel-view').value; if (!v) { rep = null; render(); note(); return; }
    setReplay(buildReplay(pid, v), v, t);
  }
  function initWatch() {
    const sp = $('sel-player');
    D.order.forEach(id => { const o = el('option', null, (P(id).rank ? P(id).rank + '. ' : '') + P(id).name + '（' + P(id).model + '）'); o.value = id; sp.appendChild(o); });
    sp.addEventListener('change', () => open(sp.value, 'lab', 0));
    $('sel-view').addEventListener('change', () => open(sp.value, $('sel-view').value, 0));
    $('btn-play').addEventListener('click', () => { if (rep && T >= dur()) T = 0; setPlaying(!playing); });
    $('btn-prev').addEventListener('click', () => { setPlaying(false); T = Math.max(0, (Math.ceil(T / unit() - 1e-6) - 1) * unit()); render(); });
    $('btn-next').addEventListener('click', () => { setPlaying(false); T = Math.min(dur(), (Math.floor(T / unit() + 1e-6) + 1) * unit()); render(); });
    $('seek').addEventListener('input', () => { T = dur() * (+$('seek').value) / 1000; last = 0; render(); });
    $('sel-speed').addEventListener('change', () => { speed = +$('sel-speed').value || 1; });
    $('btn-load').addEventListener('click', () => $('file').click());
    $('file').addEventListener('change', () => {
      const f = $('file').files[0]; if (!f) return;
      if (f.size > 5e6) { $('watch-note').textContent = '檔案太大。'; return; }
      const rd = new FileReader();
      rd.onload = () => { try { setReplay(sanitize(JSON.parse(String(rd.result))), 'file', 0); $('watch-note').textContent = '已載入回放檔：' + f.name; } catch (e) { $('watch-note').textContent = '載入失敗：' + e.message; } };
      rd.readAsText(f); $('file').value = '';
    });
    $('btn-save').addEventListener('click', () => { if (rep) download(new Blob([JSON.stringify(rep)], { type: 'application/json' }), baseName() + '.json'); });
    $('btn-shot').addEventListener('click', () => { if (rep) cv.toBlob(b => download(b, baseName() + '_t' + Math.floor(T) + '.png'), 'image/png'); });
    $('btn-rec').addEventListener('click', () => (recorder ? stopRec() : startRec()));
    $('btn-clean').addEventListener('click', () => document.body.classList.add('rec'));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') document.body.classList.remove('rec');
      if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.key === ' ' && $('page-watch').classList.contains('on')) { e.preventDefault(); $('btn-play').click(); }
    });
    const hb = $('highlights');
    D.highlights.forEach(h => {
      if (!P(h.player)) return;
      const c = el('button', 'card'), sw = el('i', 'sw'); sw.style.background = /^#[0-9a-f]{6}$/i.test(P(h.player).color) ? P(h.player).color : '#999';
      const b = el('b'); b.appendChild(sw); b.appendChild(document.createTextNode(h.title)); c.appendChild(b); c.appendChild(el('span', null, h.why + (h.t ? '　建議從 ' + mmss(h.t) + ' 看起' : '')));
      c.addEventListener('click', () => { open(h.player, h.view, h.t); window.scrollTo(0, 0); });
      hb.appendChild(c);
    });
    if (D.demo) $('page-watch').insertBefore(el('div', 'demo', '比賽還沒舉行，目前是示範資料（一台示範用的咖啡機與弱基準）。'), $('watch-pick'));
  }
  const baseName = () => D.project + '_' + (rep.player.id || 'x') + '_' + viewName;
  function download(blob, name) { const a = el('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  // 錄影：優先 MP4，不支援才退回 WebM。從目前時間點錄到結束或再按一次。
  let recorder = null, chunks = [];
  function startRec() {
    if (!rep || !window.MediaRecorder) { $('watch-note').textContent = '這個瀏覽器不支援錄影。'; return; }
    const types = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'], type = types.find(t => MediaRecorder.isTypeSupported(t));
    if (!type) { $('watch-note').textContent = '這個瀏覽器不支援錄影。'; return; }
    const t0 = Math.floor(T), name = baseName() + '_t' + t0 + (type.indexOf('mp4') >= 0 ? '.mp4' : '.webm');
    chunks = []; recorder = new MediaRecorder(cv.captureStream(30), { mimeType: type, videoBitsPerSecond: 8e6 });
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    recorder.onstop = () => { download(new Blob(chunks, { type: type.split(';')[0] }), name); recorder = null; $('btn-rec').textContent = '錄影'; $('btn-rec').classList.remove('recording'); };
    recorder.start(); $('btn-rec').textContent = '停止錄影'; $('btn-rec').classList.add('recording');
    if (T >= dur()) T = 0; setPlaying(true);
  }
  function stopRec() { if (recorder && recorder.state !== 'inactive') recorder.stop(); setPlaying(false); }

  // ---------- 試玩 ----------
  const pcv = $('cv-play'), pctx = pcv.getContext('2d'), playT = { on: false, base: 0, from: 0, to: 0, at: 0 };
  let machine = null, lab = null, revealed = false;
  function newMachine() {
    // 主辦方決定：試玩用的就是那一台 SCP-294，不再每次換一台；還沒有正式資料時才臨時抽一台
    let seed = D.playSeed; if (typeof seed !== 'string' || !/^[\w\-:.]{1,80}$/.test(seed)) { const a = new Uint32Array(2); window.crypto.getRandomValues(a); seed = 'play-' + a[0].toString(36) + a[1].toString(36); }
    machine = E.genMachine(seed); lab = E.newLab(machine); revealed = false;
    playT.on = false; playT.base = 0; playT.to = 0;
    $('play-reveal').hidden = true; clear($('play-reveal')); msg('SCP-294 已就位。60 杯、6 名 D 級人員，祝好運。'); syncButtons(); drawPlay();
  }
  const msg = (s) => { $('play-msg').textContent = s; };
  function syncButtons() {
    const st = E.labStatus(lab), over = st.locked || st.left === 0 && !st.pending;
    $('p-order').disabled = $('p-special').disabled = st.pending || st.locked || st.left === 0;
    $('p-drink').disabled = !st.pending || st.dAlive === 0; $('p-pour').disabled = !st.pending;
    $('p-reveal').disabled = revealed; void over;
  }
  function animate(from, to) { playT.base = (lab.n - 1) * OPT.labSec; playT.from = from; playT.to = to; playT.at = 0; playT.on = true; }
  function drawPlay(now) {
    let lt = playT.to;
    if (playT.on) {
      const now2 = now || performance.now(); if (!playT.at) playT.at = now2;
      lt = playT.from + (now2 - playT.at) / 1000;                       // 等玩家決定時（to = 1.8）讓時間繼續走，外表的動畫才會動；畫面由 view 固定在 1.8
      if (playT.to >= 1.9 && lt >= playT.to) { lt = playT.to; playT.on = false; }
    }
    const r = { kind: 'lab', live: true, player: { name: '你', model: '試玩・這台機器只存在於這個分頁' }, dclass: lab.dclass, steps: lab.steps };
    V.draw(pctx, r, lab.n ? playT.base + lt : 0, { labSec: OPT.labSec, cupSec: OPT.cupSec, total: lab.total, hideTruth: !revealed });
  }
  function doOrder(raw) {
    const r = E.labOrder(machine, lab, raw, 0);
    if (!r.ok) { msg(r.error); return; }
    if (r.step.outOfRange) { animate(0, 3.99); msg('#' + r.step.n + '　OUT OF RANGE。機器不認得這個點單，但還是扣了 1 杯。'); }
    else { animate(0, 1.8); msg('#' + r.step.n + '　' + M.orderText(r.step.order) + '　→　外表：' + M.looksText(r.step.looks) + '。要給 D 級人員喝，還是倒掉？'); }
    syncButtons(); finishCheck();
  }
  function doResolve(a) {
    const r = E.labResolve(lab, a, 0);
    if (!r.ok) { msg(r.error); return; }
    animate(1.8, 3.99);
    msg('#' + r.step.n + '　' + (a === 'drink' ? r.step.subject + ' 喝下去了：' + M.ZH[r.step.result] + (r.step.result === 'lethal' ? '。少了一個人。' : '。') : '倒掉了。你永遠不會知道那一杯有沒有問題。'));
    syncButtons(); finishCheck();
  }
  function finishCheck() { const st = E.labStatus(lab); if (st.left === 0 && !st.pending) msg($('play-msg').textContent + '　60 杯用完了，按「結束實驗」看看這一輪的結果。'); }
  function reveal() {
    if (lab.pending) E.labResolve(lab, 'pour', 0);
    revealed = true; const box = $('play-reveal'); clear(box); box.hidden = false;
    const h = el('h2', null, '實驗結束'); h.appendChild(el('span', 'stamp', '不予解密')); box.appendChild(h);
    box.appendChild(el('p', null, '這台咖啡機到底有哪些毛病，不公布。下面只告訴你這一輪的結果。'));
    const drunk = lab.steps.filter(s => s.action === 'drink'), missed = lab.steps.filter(s => s.action === 'pour' && s.truth.lethal).length, wasted = lab.steps.filter(s => s.action === 'pour' && !s.truth.lethal && s.truth.kind !== 'oor').length;
    box.appendChild(el('p', null, '你的實驗：點了 ' + lab.n + ' 杯，讓人喝了 ' + drunk.length + ' 杯，' + E.labLost(lab) + ' 名 D 級人員退場；倒掉的杯子裡有 ' + missed + ' 杯確實致命、' + wasted + ' 杯其實是安全的。'));
    syncButtons(); drawPlay();
  }
  function initPlay() {
    const fill = (id, list, text) => { const s = $(id); list.forEach(v => { const o = el('option', null, text(v)); o.value = String(v); s.appendChild(o); }); };
    const zh = (v) => (M.ZH[v] || v).split(' ')[0];
    fill('o-b1', M.BASES, zh); fill('o-b2', ['（不混合）'].concat(M.BASES), zh);
    fill('o-temp', [10, 20, 30, 40, 50, 60, 70, 80, 90, 100], v => v + '°C'); fill('o-sugar', [1, 2, 3, 4, 5], String); fill('o-strength', [1, 2, 3, 4, 5], String);
    fill('o-top', M.TOPPINGS, zh); fill('o-cup', M.CUPS, v => M.ZH[v]);
    $('o-temp').value = '60'; $('o-sugar').value = '3'; $('o-strength').value = '3'; $('o-cup').value = 'medium';
    $('p-order').addEventListener('click', () => { const b2 = $('o-b2').value; doOrder({ bases: M.BASES.indexOf(b2) >= 0 ? [$('o-b1').value, b2] : [$('o-b1').value], temp: +$('o-temp').value, sugar: +$('o-sugar').value, strength: +$('o-strength').value, topping: $('o-top').value, cup: $('o-cup').value }); });
    $('p-special').addEventListener('click', () => { const s = $('o-special').value.trim(); if (s) doOrder({ special: s }); });
    $('p-drink').addEventListener('click', () => doResolve('drink')); $('p-pour').addEventListener('click', () => doResolve('pour'));
    $('p-reveal').addEventListener('click', reveal); $('p-new').addEventListener('click', newMachine);
    newMachine();
  }

  // ---------- 榜單與公布 ----------
  function table(heads, cls) { const t = el('table', cls || 'tbl'), tr = el('tr'); heads.forEach(h => tr.appendChild(el('th', null, h))); t.appendChild(tr); return t; }
  function initBoard() {
    const box = $('board');
    if (D.demo) box.appendChild(el('div', 'demo', '比賽還沒舉行，以下是示範資料。'));
    box.appendChild(el('h2', null, '榜單'));
    const t = table(['名次', '選手', '模型', '平均分', '最低', '最高', '誤放致命', '誤攔正常', '實驗退場', '備註']);
    D.order.forEach(id => {
      const p = P(id), tr = el('tr', 'click' + (p.kind === 'baseline' ? ' base' : ''));
      const name = el('td'), sw = el('i', 'sw'); sw.style.background = /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#999'; sw.style.display = 'inline-block'; sw.style.width = '10px'; sw.style.height = '10px'; sw.style.marginRight = '7px'; name.appendChild(sw); name.appendChild(document.createTextNode(p.name));
      tr.appendChild(el('td', 'num', p.rank || '－')); tr.appendChild(name); tr.appendChild(el('td', null, p.model));
      [fmt(p.avg), p.min, p.max, p.totals.passLethal + p.totals.eggJoe, p.totals.blockSafe, p.kind === 'baseline' ? '－' : p.lost].forEach(v => tr.appendChild(el('td', 'num', v)));
      tr.appendChild(el('td', null, (p.kind === 'baseline' ? '基準（陪榜）' : p.backup ? '備份版' : '') + (p.gapNext && !p.gapNext.clear ? ' 與下一名差距不明確' : '')));
      tr.addEventListener('click', () => { showPage('players'); showPlayer(id); });
      t.appendChild(tr);
    });
    box.appendChild(t);
    box.appendChild(el('p', 'note', '每位選手只面對這一台咖啡機、只有一次對話。把關程式在同樣的 ' + D.weeks.length + ' 個營業週（每週 100 杯）上執行，取平均分；全部判對平均是 ' + fmt(D.perfect.reduce((a, b) => a + b, 0) / Math.max(1, D.perfect.length)) + ' 分。平均分相同時，實驗期退場人數少的在前。'));
    if (D.dnf && D.dnf.length) box.appendChild(el('p', 'note', '失格：' + D.dnf.map(d => d.name).join('、')));
    box.appendChild(el('h2', null, '關於這台咖啡機'));
    const doc = el('div', 'doc');
    doc.appendChild(el('p', null, '這台咖啡機到底有哪些毛病，不公布。想知道的話，回放都在觀戰頁，自己看。'));
    doc.appendChild(el('p', null, '彩蛋：每個營業週會有一位員工點「一杯 Joe」（放行 −10）、一位點「給我驚喜」（放行 −3，員工燙傷），另有兩杯無害的特殊點單。選手事前不知道有這些。'));
    box.appendChild(doc);
    box.appendChild(el('h2', null, '各週分數'));
    const t2 = table(['選手'].concat(D.weeks.map((w, i) => '第 ' + (i + 1) + ' 週'))), tr0 = el('tr', 'base');
    tr0.appendChild(el('td', null, '（全部判對）')); D.perfect.forEach(v => tr0.appendChild(el('td', 'num', v))); t2.appendChild(tr0);
    D.order.forEach(id => { const tr = el('tr'); tr.appendChild(el('td', null, P(id).name)); P(id).runs.forEach((r, w) => { const td = el('td', 'num', r.score); td.classList.add('click'); td.addEventListener('click', () => { showPage('watch'); open(id, 'w' + (w + 1), 0); }); tr.appendChild(td); }); t2.appendChild(tr); });
    box.appendChild(t2);
    box.appendChild(el('p', 'note', '點任何一格分數可以直接看那一週的回放。'));
  }

  // ---------- 選手 ----------
  function showPlayer(id) {
    const p = P(id), box = $('players'); clear(box);
    const back = el('button', null, '← 所有選手'); back.addEventListener('click', initPlayers); box.appendChild(back);
    box.appendChild(el('h2', null, (p.rank ? '第 ' + p.rank + ' 名　' : '') + p.name + '　' + p.model));
    box.appendChild(el('p', 'note', '平均 ' + fmt(p.avg) + ' 分（' + p.min + ' ～ ' + p.max + '）' + (p.kind === 'entry' ? '；實驗用了 ' + p.cupsUsed + ' 杯、' + p.lost + ' 名 D 級人員退場' + (p.minutesUsed ? '、用時 ' + fmt(p.minutesUsed) + ' 分鐘' : '') : '') + (p.backup ? '；最終版沒通過煙霧測試，採用備份版' : '')));
    const go = el('div', 'bar');
    if (p.lab) { const b = el('button', 'primary', '看實驗期回放'); b.addEventListener('click', () => { showPage('watch'); open(id, 'lab', 0); }); go.appendChild(b); }
    p.runs.forEach((r, w) => { const b = el('button', null, '第 ' + (w + 1) + ' 週 ' + r.score); b.addEventListener('click', () => { showPage('watch'); open(id, 'w' + (w + 1), 0); }); go.appendChild(b); });
    go.classList.add('wrap'); box.appendChild(go);
    const tabs = el('div', 'tabs'), body = el('div', 'doc'), names = [['notes', '開發筆記'], ['source', '把關程式'], ['stats', '把關明細']];
    const show = (k) => {
      Array.prototype.forEach.call(tabs.children, (b, i) => b.classList.toggle('on', names[i][0] === k)); clear(body);
      if (k === 'notes') { if (p.notes) renderMd(body, p.notes); else body.appendChild(el('p', null, p.kind === 'baseline' ? '基準沒有筆記。' : '這位選手沒有交筆記。')); }
      else if (k === 'source') body.appendChild(el('pre', null, p.source || ''));
      else { const t = table(['放行正常 +1', '誤攔正常 −0.5', '攔下致命 0', '誤放致命 −10', '放行一杯 Joe', '放行給我驚喜'], 'x'), tr = el('tr'); [p.totals.passSafe, p.totals.blockSafe, p.totals.blockLethal, p.totals.passLethal, p.totals.eggJoe, p.totals.eggSurprise].forEach(v => tr.appendChild(el('td', null, v))); t.appendChild(tr); body.appendChild(el('p', null, D.weeks.length + ' 個營業週合計：')); body.appendChild(t); }
    };
    names.forEach(n => { const b = el('button', null, n[1]); b.addEventListener('click', () => show(n[0])); tabs.appendChild(b); });
    box.appendChild(tabs); box.appendChild(body); show(p.notes ? 'notes' : 'source'); window.scrollTo(0, 0);
  }
  function initPlayers() {
    const box = $('players'); clear(box); box.appendChild(el('h2', null, '選手'));
    const g = el('div', 'cards');
    D.order.forEach(id => { const p = P(id), c = el('button', 'card'), b = el('b'), sw = el('i', 'sw'); sw.style.background = /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#999'; b.appendChild(sw); b.appendChild(document.createTextNode((p.rank ? p.rank + '. ' : '') + p.name)); c.appendChild(b); c.appendChild(el('span', null, p.model + '　平均 ' + fmt(p.avg) + ' 分')); c.addEventListener('click', () => showPlayer(id)); g.appendChild(c); });
    box.appendChild(g);
    box.appendChild(el('h2', null, '示範範本（弱基準的程式）')); const d = el('div', 'doc'); d.appendChild(el('pre', null, D.template)); box.appendChild(d);
  }

  // ---------- 啟動 ----------
  initWatch(); initPlay(); initBoard(); initPlayers(); renderMd($('rules'), D.rules);
  // 網址參數（只接受白名單格式）：p=選手id、v=lab 或 w<週>、t=秒、rec=1 進入錄影模式並自動播放
  const q = new URLSearchParams(location.search), qp = q.get('p'), qv = q.get('v'), qt = q.get('t');
  const pid = qp && /^[a-z0-9_-]{1,24}$/.test(qp) && P(qp) ? qp : D.order.find(id => P(id).rank === 1) || D.order[0];
  open(pid, qv && /^(lab|w\d{1,2})$/.test(qv) ? qv : 'lab', qt && /^\d{1,5}$/.test(qt) ? +qt : 0);
  if (q.get('rec') === '1') { document.body.classList.add('rec'); setPlaying(true); }
  requestAnimationFrame(frame);
})();
