// 夜市攤販大戰 —— 網站前端。資料來自 data.js（由 node arena.js site 產生）。
'use strict';
(function () {
  const D = window.NM_DATA || { bots: [], standings: null, limits: { turnMs: 100 }, template: '' };
  const E = window.NightEngine, R = E.RULES;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
  const BOT = Object.fromEntries(D.bots.map((b) => [b.id, b]));
  const label = (b) => (b.kind === 'baseline' ? b.name : b.id + (b.model && b.model !== b.id ? '（' + b.model + '）' : ''));
  const PNAME = { tea: '珍珠奶茶', chicken: '大雞排', ribs: '藥燉排骨' };
  const CNAME = { student: '學生族', tourist: '觀光客', local: '在地熟客' };
  const KIND = { weekday: '平日', weekend: '週末' };
  const ATK = { NONE: '不干擾', FAKE_QUEUE: '假排隊', REPORT: '惡意檢舉', MONOPOLY: '原料壟斷' };
  const randSeed = () => 1 + Math.floor(Math.random() * 999999);

  // ------------------------------------------------------------------ 分頁
  let curTab = 'board';
  function showTab(name) {
    curTab = name;
    for (const b of $('tabs').children) b.classList.toggle('on', b.dataset.tab === name);
    for (const s of document.querySelectorAll('.tab')) s.hidden = s.id !== 'tab-' + name;
    $('stage').hidden = !((name === 'watch' && stageUsed.watch) || (name === 'manual' && stageUsed.manual));
    if (name === 'rules') loadRules();
  }
  $('tabs').onclick = (e) => { if (e.target.dataset.tab) showTab(e.target.dataset.tab); };

  // ------------------------------------------------------------------ 背景執行緒
  // 執行緒一律從 blob 啟動：這樣它會沿用本頁的內容安全政策（index.html 的 CSP），
  // 裡面的程式碼就算繞過靜態檢查，也連不到本站以外的任何地方。
  const BASE = new URL('.', location.href).href;
  const WORKER_URL = URL.createObjectURL(new Blob([`importScripts(${JSON.stringify(BASE + 'engine/engine.js')}, ${JSON.stringify(BASE + 'engine/harness.js')}, ${JSON.stringify(BASE + 'worker.js')});`], { type: 'text/javascript' }));
  let worker = null, nextId = 1;
  const pending = new Map();
  function getWorker() {
    if (worker) return worker;
    worker = new Worker(WORKER_URL);
    worker.onmessage = (e) => { const p = pending.get(e.data.id); if (p) p.on(e.data); };
    worker.onerror = (e) => { for (const p of pending.values()) p.fail(new Error('執行緒錯誤：' + (e.message || '無法載入'))); pending.clear(); };
    return worker;
  }
  function killWorker() { if (worker) worker.terminate(); worker = null; manualLive = false; }
  // 送一個工作給背景執行緒。onMsg 收到每一則訊息；回傳 true 表示工作結束。超過 quietMs 沒有任何訊息就當成卡死。
  function ask(msg, onMsg, quietMs) {
    return new Promise((resolve, reject) => {
      const id = nextId++;
      let timer;
      const arm = () => { clearTimeout(timer); timer = setTimeout(() => { pending.delete(id); killWorker(); reject(new Error('機器人超過 ' + Math.round((quietMs || 12000) / 1000) + ' 秒沒有回應（可能是無窮迴圈），已強制停止。')); }, quietMs || 12000); };
      pending.set(id, {
        on(m) { arm(); if (m.type === 'error') { clearTimeout(timer); pending.delete(id); return reject(new Error(m.message)); } if (onMsg(m)) { clearTimeout(timer); pending.delete(id); resolve(); } },
        fail(err) { clearTimeout(timer); reject(err); },
      });
      arm();
      getWorker().postMessage(Object.assign({ id }, msg));
    });
  }

  // 開一個全新的執行緒打一場，打完就關掉。超過 quietMs 沒回來就當成卡死。
  let gameWorker = null;
  function oneGame(msg, quietMs) {
    return new Promise((resolve, reject) => {
      const w = gameWorker = new Worker(WORKER_URL);
      const timer = setTimeout(() => { w.terminate(); reject(new Error('機器人超過 ' + Math.round((quietMs || 8000) / 1000) + ' 秒沒有回應（可能是無窮迴圈），已強制停止這個執行緒。')); }, quietMs || 8000);
      const end = () => { clearTimeout(timer); w.terminate(); if (gameWorker === w) gameWorker = null; };
      w.onmessage = (e) => { end(); if (e.data.type === 'error') reject(new Error(e.data.message)); else resolve(e.data.replay); };
      w.onerror = (e) => { end(); reject(new Error('執行緒錯誤：' + (e.message || '無法載入'))); };
      w.postMessage(Object.assign({ id: 0, type: 'match' }, msg));
    });
  }

  // ------------------------------------------------------------------ 3D 夜市
  const stageUsed = { watch: false, manual: false };
  let viewerReady = false, viewerQueue = null;
  function showReplay(replay, opt, who) {
    stageUsed[who] = true;
    $('stage').hidden = false;
    const msg = Object.assign({ type: 'nm-replay', replay }, opt || {});
    if (!$('viewer').src) $('viewer').src = 'viewer/index.html?embed=1';
    if (viewerReady) $('viewer').contentWindow.postMessage(msg, '*'); else viewerQueue = msg;
  }
  addEventListener('message', (e) => {
    if (e.data && e.data.type === 'nm-ready') { viewerReady = true; if (viewerQueue) { $('viewer').contentWindow.postMessage(viewerQueue, '*'); viewerQueue = null; } }
  });

  // ------------------------------------------------------------------ 排行榜
  function renderBoard() {
    const st = D.standings;
    if (!st || !st.rows.length) { $('boardMeta').textContent = '還沒有正式成績。'; return; }
    $('boardMeta').textContent = `正式成績：每組對戰 ${st.seeds * 2} 局（${st.seeds} 個保密種子，每個種子換邊各一局）。分數＝對所有對手的平均勝率 × 100，同分比平均終局資產。更新於 ${new Date(st.at).toLocaleDateString('zh-TW')}。`;
    $('board').innerHTML = '<tr><th>名次</th><th>機器人</th><th>分數</th><th>勝-負-平</th><th>平均終局資產</th><th>每回合耗時</th><th>宣戰語</th></tr>' +
      st.rows.map((r) => `<tr data-id="${esc(r.id)}" class="${r.kind}"><td>${r.rank}</td><td><b>${esc(r.kind === 'baseline' ? r.name : r.id)}</b>${r.kind !== 'baseline' && r.model && r.model !== r.id ? '<br><small>' + esc(r.model) + '</small>' : ''}</td>` +
        `<td class="num big">${r.score.toFixed(1)}</td><td class="num">${r.win}-${r.loss}-${r.draw}</td><td class="num">${money(r.avgAsset)}</td><td class="num">${r.avgMs} ms<br><small>最長 ${r.maxMs} ms</small></td><td class="say">${esc(r.declare)}</td></tr>`).join('');
    $('matrix').innerHTML = '<tr><th></th>' + st.rows.map((r) => `<th>${esc(r.id)}</th>`).join('') + '</tr>' + st.rows.map((r) => `<tr><th>${esc(r.id)}</th>` + st.rows.map((c) => {
      if (c.id === r.id) return '<td class="self">—</td>';
      const v = r.vs[c.id]; if (!v) return '<td></td>';
      const p = Math.round(100 * (v.win + v.draw / 2) / (v.win + v.loss + v.draw));
      return `<td class="num" style="background:${heat(p)}">${p}</td>`;
    }).join('') + '</tr>').join('');
    $('board').onclick = (e) => { const tr = e.target.closest('tr[data-id]'); if (tr) showDetail(tr.dataset.id); };
  }
  const heat = (p) => (p >= 50 ? `rgba(96,200,140,${(p - 50) / 70})` : `rgba(240,110,100,${(50 - p) / 70})`);
  function showDetail(id) {
    const b = BOT[id], el = $('botDetail');
    if (!b) return;
    el.hidden = false;
    el.innerHTML = `<h2>${esc(label(b))}</h2><div class="row"><button id="dWatch">看它對中基準</button><button id="dManual">我來跟它打</button><button id="dSrc">下載原始碼</button><button id="dLoad">把原始碼載入測試頁</button></div>` +
      (b.notes ? '<article class="notes">' + md(b.notes) + '</article>' : '<p class="muted">這支機器人沒有附說明文件。</p>');
    $('dWatch').onclick = () => { $('wA').value = id; $('wB').value = id === 'mid' ? 'weak' : 'mid'; showTab('watch'); $('wGo').click(); };
    $('dManual').onclick = () => { $('mOpp').value = id; showTab('manual'); };
    $('dSrc').onclick = () => download(id + '.js', b.src);
    $('dLoad').onclick = () => { $('code').value = b.src; saveCode(); showTab('test'); checked(); };
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function download(name, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/javascript' })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ------------------------------------------------------------------ 觀戰
  const MINE = '__mine__';
  function botOptions(withMine) {
    return (withMine ? `<option value="${MINE}">我的機器人（測試頁的程式碼）</option>` : '') + D.bots.map((b) => `<option value="${esc(b.id)}">${esc(label(b))}</option>`).join('');
  }
  function pick(id) {
    if (id === MINE) {
      const src = $('code').value;
      if (!src.trim()) throw new Error('測試頁還沒有程式碼。');
      const c = window.NightBotCheck.checkSource(src);
      if (!c.ok) throw new Error('我的機器人未通過檢查：' + c.errors.join('；'));
      return { name: '我的機器人', src };
    }
    const b = BOT[id];
    return { name: b.id, src: b.src, model: b.kind === 'baseline' ? b.name : b.model, fixedModel: b.kind === 'baseline' };
  }
  async function watch(aId, bId, seed) {
    $('wMsg').textContent = '計算中…'; $('wGo').disabled = true;
    try {
      const a = pick(aId), b = pick(bId);
      if (a.name === b.name) b.name += '（藍）';
      const replay = await oneGame({ a, b, games: 5, seed });
      const n = replay.bots.map((x) => x.model || x.name);
      $('wMsg').textContent = `${n[0]} ${replay.wins[0]} : ${replay.wins[1]} ${n[1]}` + replay.bots.map((x) => (x.faults ? `　${x.name} 逾時或錯誤 ${x.faults} 次` : '')).join('');
      showReplay(replay, { g: 0, d: 0 }, 'watch');
    } catch (err) { $('wMsg').textContent = '✗ ' + err.message; }
    $('wGo').disabled = false;
  }
  $('wGo').onclick = () => watch($('wA').value, $('wB').value, Math.max(1, Math.floor(+$('wSeed').value) || 1));
  $('wDice').onclick = () => { $('wSeed').value = randSeed(); };

  // ------------------------------------------------------------------ 測試我的機器人
  const KEY = 'night-market-code';
  const saveCode = () => { try { localStorage.setItem(KEY, $('code').value); } catch (e) { /* 忽略 */ } };
  function checked() {
    const src = $('code').value;
    if (!src.trim()) { $('tCheck').textContent = ''; return null; }
    const c = window.NightBotCheck.checkSource(src);
    $('tCheck').textContent = c.ok ? `✓ 通過靜態檢查（${c.bytes} bytes）` : '✗ ' + c.errors.join('；');
    $('tCheck').className = c.ok ? 'ok' : 'bad';
    return c.ok ? src : null;
  }
  $('code').addEventListener('input', () => { saveCode(); checked(); });
  $('tTemplate').onclick = () => { if (!$('code').value.trim() || confirm('要用範本取代目前的程式碼嗎？')) { $('code').value = D.template; saveCode(); checked(); } };
  $('tFile').onchange = async (e) => { const f = e.target.files[0]; if (f) { $('code').value = await f.text(); saveCode(); checked(); } e.target.value = ''; };
  $('tDownload').onclick = () => download('bot.js', $('code').value);
  let running = false, stopFlag = false;
  async function runTest(seeds) {
    const src = checked();
    if (!src) { $('tMsg').textContent = '請先修正上面列出的問題。'; return; }
    const opps = [...$('tOpps').querySelectorAll('input:checked')].map((i) => BOT[i.value]);
    if (!opps.length) { $('tMsg').textContent = '請至少選一個對手。'; return; }
    running = true; stopFlag = false;
    for (const id of ['tQuick', 'tFull']) $(id).disabled = true;
    $('tStop').hidden = false; $('tProg').hidden = false; $('tProg').value = 0; $('tMsg').textContent = '';
    $('tResult').innerHTML = '';
    const seed = Math.max(1, Math.floor(+$('tSeed').value) || 1), rows = [], t0 = performance.now();
    try {
      const total = opps.length * seeds * 2;
      let done = 0;
      for (const opp of opps) {
        const st = { id: opp.id, games: 0, win: 0, loss: 0, draw: 0, asset: 0, oppAsset: 0, faults: 0, dead: 0, maxMs: 0, sumMs: 0, calls: 0, err: [], oppFaults: 0 };
        for (let k = 0; k < seeds; k++) {
          for (const swap of [0, 1]) {
            if (stopFlag) throw new Error('stop');
            const me = { name: 'me', src }, him = { name: opp.id, src: opp.src }, mine = swap ? 1 : 0;
            // 每一局都開一個全新的執行緒：機器人之間、局與局之間完全不共用任何狀態
            const m = await oneGame({ a: swap ? him : me, b: swap ? me : him, games: 1, seed: seed + k, record: false, botSeeds: swap ? [(seed + k) + ':1', (seed + k) + ':0'] : [(seed + k) + ':0', (seed + k) + ':1'] });
            const g = m.games[0], b = m.bots[mine];
            st.games++;
            if (g.winner < 0) st.draw++; else if (g.winner === mine) st.win++; else st.loss++;
            st.asset += g.scores[mine]; st.oppAsset += g.scores[1 - mine];
            st.faults += b.faults; if (b.dead) st.dead++;
            st.maxMs = Math.max(st.maxMs, b.maxMs); st.sumMs += b.sumMs; st.calls += b.calls;
            st.oppFaults += m.bots[1 - mine].faults;
            if (b.dead && st.err.length < 3) st.err.push('掛機：' + b.deadReason);
            for (const e of b.stderr) if (st.err.length < 3 && !st.err.includes(e)) st.err.push(e);
            done++; $('tProg').value = done / total; $('tMsg').textContent = `${done} / ${total} 局`;
          }
        }
        rows.push(st); renderTest(rows, seeds, false);
      }
      renderTest(rows, seeds, true);
      $('tMsg').textContent = `完成，${((performance.now() - t0) / 1000).toFixed(1)} 秒。`;
    } catch (err) {
      $('tMsg').textContent = stopFlag ? '已停止。' : '✗ ' + err.message;
      if (rows.length) renderTest(rows, seeds, false);
    }
    running = false;
    for (const id of ['tQuick', 'tFull']) $(id).disabled = false;
    $('tStop').hidden = true; $('tProg').hidden = true;
  }
  $('tQuick').onclick = () => runTest(3);
  $('tFull').onclick = () => runTest(10);
  $('tStop').onclick = () => { stopFlag = true; };
  function renderTest(rows, seeds, final) {
    const tot = rows.reduce((a, r) => { a.g += r.games; a.w += r.win; a.d += r.draw; a.l += r.loss; a.f += r.faults; a.dead += r.dead; a.max = Math.max(a.max, r.maxMs); a.ms += r.sumMs; a.calls += r.calls; return a; }, { g: 0, w: 0, d: 0, l: 0, f: 0, dead: 0, max: 0, ms: 0, calls: 0 });
    const score = 100 * (tot.w + tot.d / 2) / Math.max(1, tot.g);
    let html = '<table><tr><th>對手</th><th>勝-負-平</th><th>勝率</th><th>我的平均資產</th><th>對手平均資產</th><th>重播</th></tr>' + rows.map((r) => {
      const p = 100 * (r.win + r.draw / 2) / r.games;
      return `<tr><td>${esc(label(BOT[r.id]))}</td><td class="num">${r.win}-${r.loss}-${r.draw}</td><td class="num" style="background:${heat(p)}">${p.toFixed(0)}%</td><td class="num">${money(r.asset / r.games)}</td><td class="num">${money(r.oppAsset / r.games)}</td><td><button data-watch="${esc(r.id)}">看一場</button></td></tr>`;
    }).join('') + '</table>';
    const limit = D.limits.turnMs;
    html += `<p>每回合運算時間：平均 <b>${(tot.ms / Math.max(1, tot.calls)).toFixed(2)} ms</b>、最長 <b class="${tot.max > limit * 0.8 ? 'bad' : ''}">${tot.max.toFixed(1)} ms</b>（上限 ${limit} ms；你的電腦和主辦方的電腦速度不同，請留餘裕）。` +
      `逾時或格式錯誤 <b class="${tot.f ? 'bad' : 'ok'}">${tot.f}</b> 次${tot.dead ? `，掛機 <b class="bad">${tot.dead}</b> 局` : ''}。</p>`;
    const of = rows.reduce((a, r) => a + r.oppFaults, 0);
    if (of) html += `<p class="bad">對手機器人在這次測試中逾時 ${of} 次，代表你的電腦目前太忙或太慢，這次的勝負不準，請關掉其他程式後重跑。</p>`;
    const errs = [...new Set(rows.flatMap((r) => r.err))];
    if (errs.length) html += '<details open><summary>機器人的錯誤訊息與 console 輸出（最後幾筆）</summary><pre>' + esc(errs.join('\n')) + '</pre></details>';
    if (final) {
      const st = D.standings, all = rows.length === D.bots.length;
      let rankTxt = '';
      if (st && st.rows.length) {
        const rank = 1 + st.rows.filter((r) => r.score > score).length;
        rankTxt = `放進目前的排行榜大約是<b>第 ${rank} 名</b>（共 ${st.rows.length + 1} 支）。`;
      }
      html = `<div class="scorebox"><div class="big">${score.toFixed(1)} 分</div><div>${tot.w} 勝 ${tot.l} 負 ${tot.d} 平，共 ${tot.g} 局（每個對手 ${seeds * 2} 局）。${all ? rankTxt : '只選了部分對手，分數不能和排行榜直接比較。'}` +
        `<br><small>這是用公開種子在你的瀏覽器裡估算的；正式成績用保密種子、每組 ${st ? st.seeds * 2 : 40} 局，數字會有出入。</small></div></div>` + html;
    }
    $('tResult').innerHTML = html;
  }
  $('tResult').onclick = (e) => {
    const id = e.target.dataset.watch;
    if (!id) return;
    $('wA').value = MINE; $('wB').value = id; $('wSeed').value = $('tSeed').value;
    showTab('watch'); $('wGo').click();
  };

  // ------------------------------------------------------------------ 手動對戰
  let manualLive = false, mInfo = null, mPrev = null, mBusy = false, mOver = false;
  $('mDice').onclick = () => { $('mSeed').value = randSeed(); };
  $('mStart').onclick = async () => {
    const b = BOT[$('mOpp').value];
    const seed = Math.max(1, Math.floor(+$('mSeed').value) || randSeed());
    $('mSeed').value = seed; $('mMsg').textContent = '';
    try {
      killWorker();
      await ask({ type: 'm-start', opp: { name: b.id, src: b.src, model: b.kind === 'baseline' ? b.name : b.model }, seed, games: +$('mGames').value }, (m) => {
        if (m.type !== 'm-day') return false;
        manualLive = true; mInfo = m.info; mPrev = null; mOver = false;
        $('mPlay').hidden = false;
        $('mLast').innerHTML = `<h3>對手</h3><p><b>${esc(label(b))}</b></p>` + (m.declare ? `<p class="say">「${esc(m.declare)}」</p>` : '') + '<p class="muted">每天早上你和對手同時決定，互相看不到。送出後會播放當天的營業情形，下面會列出結果。</p>';
        renderDay();
        return true;
      });
    } catch (err) { $('mMsg').textContent = '✗ ' + err.message; }
  };
  function evText(ev) {
    if (!ev) return '';
    const s = R.events[ev], parts = [];
    if (s.total_mult !== undefined && s.total_mult !== 1) parts.push(`來客數 ×${s.total_mult}`);
    for (const c in (s.type_mult || {})) parts.push(`${CNAME[c]} ×${s.type_mult[c]}`);
    for (const p in (s.base || {})) parts.push(`${PNAME[p]}吸引力 ${s.base[p] > 0 ? '+' : ''}${s.base[p]}`);
    if (ev === 'inspection') parts.push(`第 ${R.inspection.tick} 刻稽查：有保全或口碑 ≥ ${R.inspection.award_at} 得 +${R.inspection.award_rep} 口碑；口碑 < ${R.inspection.fail_below} 停業 ${R.inspection.close_ticks} 刻、罰 $${R.inspection.fine}、熟客拒買`);
    return `<b>${esc(s.name)}</b>` + (parts.length ? '（' + parts.join('，') + '）' : '');
  }
  const stat = (s) => `現金 <b>${money(s.cash)}</b>${s.debt ? `（負債 ${money(s.debt)}）` : ''}　口碑 <b>${s.rep}</b>　設備 <b>Lv${s.equip}</b>${s.boycott ? '　<span class="bad">熟客拒買中</span>' : ''}`;
  function renderDay() {
    const I = mInfo, t = I.today;
    $('mHead').innerHTML = `<b>第 ${I.game} 局${I.games > 1 ? `（${I.wins[0]} : ${I.wins[1]}）` : ''}　第 ${I.day} / ${I.days} 天</b>　${KIND[t.kind]}　來客 ${t.total} 人`;
    $('mInfo').innerHTML = `<h3>今天</h3><p>${KIND[t.kind]}，共 <b>${t.total}</b> 位客人：` + E.CTYPES.map((c) => `${CNAME[c]} ${t.mix[c]}`).join('、') + '</p>' +
      (t.event ? `<p>事件：${evText(t.event)}</p>` : '<p class="muted">今天沒有特殊事件。</p>') +
      (I.forecast ? `<p>明日預報：${KIND[I.forecast.kind]}${I.forecast.event ? '，' + evText(I.forecast.event) : '，沒有事件'}</p>` : '<p>今天是最後一天。</p>') +
      `<h3>你（紅方）</h3><p>${stat(I.me)}</p><h3>對手（藍方）</h3><p>${stat(I.opp)}</p>` +
      '<details><summary>客人怎麼選</summary><table class="mini"><tr><th></th><th>怕貴</th><th>怕等</th><th>看口碑</th><th>最愛</th></tr>' +
      E.CTYPES.map((c) => { const s = R.customers[c]; return `<tr><td>${CNAME[c]}</td><td>${s.w_price}</td><td>${s.w_wait}</td><td>${s.w_rep}</td><td>${PNAME[s.likes]}</td></tr>`; }).join('') + '</table>' +
      '<p class="muted">客人對每個選項算一個分數：吸引力（含事件與最愛 +' + R.like_bonus + '）− 怕貴×售價 − 怕等×要等的時間 + 看口碑×（口碑−50），再加一點個人口味。分數最高且大於 0 才會買。</p></details>';
    const prev = mPrev || { products: [{ id: 'tea', price: 50, promo_price: 40, qty: 50 }], promo: 'NONE', upgrade: false, flyers: false, security: false, attack: 'NONE', attack_target: 'tea' };
    const pv = Object.fromEntries(prev.products.map((p) => [p.id, p]));
    const upCost = I.me.equip < 3 ? R.equip.upgrade_cost[I.me.equip - 1] : 0;
    $('mForm').innerHTML = '<h3>今天的計畫</h3><table class="mini"><tr><th>賣</th><th>商品</th><th>成本</th><th>售價</th><th>促銷價</th><th>進貨量</th></tr>' +
      E.PRODUCTS.map((p) => { const s = R.products[p], v = pv[p]; return `<tr><td><input type="checkbox" name="on_${p}" ${v ? 'checked' : ''}></td><td>${PNAME[p]}<br><small>吸引力 ${s.base}，工時 ${s.work}</small></td><td class="num">$${s.cost}</td>` +
        `<td><input type="number" name="price_${p}" min="1" max="${s.max_price}" value="${v ? v.price : Math.round(s.cost * 2.2)}"><br><small>上限 ${s.max_price}</small></td>` +
        `<td><input type="number" name="promo_${p}" min="1" max="${s.max_price}" value="${v ? v.promo_price : Math.round(s.cost * 1.8)}"></td>` +
        `<td><input type="number" name="qty_${p}" min="0" max="${R.max_qty}" value="${v ? v.qty : 30}"></td></tr>`; }).join('') + '</table>' +
      `<p><label>促銷 <select name="promo"><option value="NONE">不促銷</option><option value="EARLY_BIRD">早鳥（前 ${R.promo.early_bird_until} 刻用促銷價）</option><option value="CLEARANCE">清倉（第 ${R.promo.clearance_from} 刻起，剩貨超過 ${R.promo.clearance_left_ratio * 100}% 就用促銷價）</option></select></label></p>` +
      `<p><label><input type="checkbox" name="security"> 請保全 $${R.skills.SECURITY.cost}（擋下假排隊與檢舉，沒收對方一半費用；稽查日保證過關加口碑）</label><br>` +
      `<label><input type="checkbox" name="flyers"> 發傳單 $${R.skills.FLYERS.cost}（今天口碑 +${R.skills.FLYERS.rep_bonus}）</label><br>` +
      `<label><input type="checkbox" name="upgrade" ${upCost ? '' : 'disabled'}> ${upCost ? `升級設備到 Lv${I.me.equip + 1} $${upCost}（出餐速度 ${R.equip.rate[I.me.equip - 1]} → ${R.equip.rate[I.me.equip]}）` : '設備已經最高級'}</label></p>` +
      `<p><label>干擾對手 <select name="attack"><option value="NONE">不干擾</option><option value="FAKE_QUEUE">假排隊 $${R.skills.FAKE_QUEUE.cost}（塞 3 次假訂單拖慢對手）</option><option value="REPORT">惡意檢舉 $${R.skills.REPORT.cost}（對手停業 ${R.skills.REPORT.close_ticks} 刻、口碑 −${R.skills.REPORT.rep_loss}、熟客拒買）</option><option value="MONOPOLY">原料壟斷 $${R.skills.MONOPOLY.cost}（指定商品今天雙方進貨成本 ×${R.skills.MONOPOLY.cost_mult}）</option></select></label> ` +
      `<label>壟斷 <select name="attack_target">${E.PRODUCTS.map((p) => `<option value="${p}">${PNAME[p]}</option>`).join('')}</select></label></p>` +
      '<p id="mCost"></p><div class="row"><button type="submit" class="primary" id="mGo">開店</button><span id="mWait" class="muted"></span></div>';
    const f = $('mForm');
    f.promo.value = prev.promo; f.security.checked = prev.security; f.flyers.checked = prev.flyers; f.attack.value = prev.attack; f.attack_target.value = prev.attack_target || 'tea';
    f.oninput = costPreview; costPreview();
  }
  function readForm() {
    const f = $('mForm'), products = [];
    for (const p of E.PRODUCTS) if (f['on_' + p].checked && +f['qty_' + p].value > 0) products.push({ id: p, price: +f['price_' + p].value, promo_price: +f['promo_' + p].value, qty: +f['qty_' + p].value });
    return { products, promo: f.promo.value, upgrade: f.upgrade.checked, flyers: f.flyers.checked, security: f.security.checked, attack: f.attack.value, attack_target: f.attack.value === 'MONOPOLY' ? f.attack_target.value : null };
  }
  function costPreview() {
    const a = E.sanitize(readForm()), I = mInfo, sk = R.skills;
    let fixed = (a.security ? sk.SECURITY.cost : 0) + (a.attack !== 'NONE' ? sk[a.attack].cost : 0) + (a.flyers ? sk.FLYERS.cost : 0) + (a.upgrade && I.me.equip < 3 ? R.equip.upgrade_cost[I.me.equip - 1] : 0), stock = 0, work = 0;
    for (const p of a.products) { stock += p.qty * R.products[p.id].cost * (a.attack === 'MONOPOLY' && a.attack_target === p.id ? sk.MONOPOLY.cost_mult : 1); work += p.qty * R.products[p.id].work; }
    const left = I.me.cash - fixed - stock, cap = R.equip.rate[I.me.equip - 1 + (a.upgrade && I.me.equip < 3 ? 1 : 0)] * R.ticks;
    $('mCost').innerHTML = `預估支出 <b>${money(fixed + stock)}</b>（進貨 ${money(stock)}＋其他 ${money(fixed)}），剩餘現金 <b class="${left < 0 ? 'bad' : ''}">${money(left)}</b>` +
      (left < 0 ? '<br><span class="bad">錢不夠：會依「保全→干擾→升級→傳單→進貨」的順序扣款，買不起的會被取消或減量。</span>' : '') +
      `<br><small>全部賣完需要工時 ${work.toFixed(0)}，你的設備一天最多消化 ${cap.toFixed(0)}。${a.products.length ? '' : '沒有勾選任何商品，今天等於沒開店。'}</small>`;
  }
  $('mForm').onsubmit = async (e) => {
    e.preventDefault();
    if (mBusy || !manualLive || mOver) return;
    mBusy = true; $('mGo').disabled = true; $('mWait').textContent = '營業中…';
    const action = readForm();
    mPrev = Object.assign({}, action, { products: action.products.map((p) => Object.assign({}, p)) });
    try {
      await ask({ type: 'm-turn', action }, (m) => {
        if (m.type !== 'm-result') return false;
        showReplay(m.replay, { g: m.gameIndex, d: m.dayIndex, t: -2, speed: 4 }, 'manual');
        renderResult(m);
        if (m.info) { mInfo = m.info; renderDay(); }
        if (m.matchOver) { mOver = true; $('mForm').innerHTML = '<h3>比賽結束</h3><p>可以在上面的夜市畫面重看每一天，或換個對手、換個種子再來一次。</p>'; }
        return true;
      });
    } catch (err) { $('mWait').textContent = '✗ ' + err.message; }
    mBusy = false;
    if ($('mGo')) $('mGo').disabled = false;
  };
  const cancelName = (c) => ({ security: '保全', attack: '干擾', upgrade: '升級', flyers: '傳單' }[c] || (c.startsWith('stock:') ? PNAME[c.slice(6)] + '進貨' : c));
  function renderResult(m) {
    const v = m.view, side = (s, who) => {
      const a = s.action, items = a.products.map((p) => `${PNAME[p.id]} $${p.price} × ${s.stocked[p.id]}（賣 ${s.sold[p.id] || 0}）`).join('、') || '沒開店';
      const extra = [a.security && '保全', a.flyers && '傳單', a.upgrade && '升級', a.attack !== 'NONE' && ATK[a.attack] + (a.attack_target ? '：' + PNAME[a.attack_target] : ''), a.promo !== 'NONE' && (a.promo === 'EARLY_BIRD' ? '早鳥' : '清倉')].filter(Boolean).join('、');
      return `<tr><th>${who}</th><td>${items}${extra ? '<br><small>' + extra + '</small>' : ''}${s.cancelled.length ? '<br><small class="bad">錢不夠，被取消或減量：' + esc(s.cancelled.map(cancelName).join('、')) + '</small>' : ''}</td>` +
        `<td class="num">${s.served} 人</td><td class="num">${money(s.revenue)}</td><td class="num ${s.profit < 0 ? 'bad' : 'ok'}">${s.profit >= 0 ? '+' : ''}${money(s.profit).replace('$-', '-$')}</td><td class="num">${money(s.waste_cost)}</td><td class="num">${s.rep}</td><td class="num"><b>${money(s.score)}</b></td></tr>`;
    };
    const evs = v.events.map((e) => {
      const who = (x) => (x === 'me' ? '你' : '對手');
      if (e.type === 'blocked') return `${who(e.target)}的保全擋下了${who(e.by)}的${ATK[e.attack]}，沒收 ${money(e.refund)}`;
      if (e.type === 'report') return `${who(e.by)}檢舉了${who(e.target)}，停業到第 ${e.until} 刻`;
      if (e.type === 'fake_queue') return e.t === 1 ? `${who(e.by)}對${who(e.target)}放了假排隊` : '';
      if (e.type === 'monopoly') return `${who(e.by)}壟斷了${PNAME[e.product]}的原料`;
      if (e.type === 'inspection') return `稽查：${who(e.target)}${{ award: '獲得優良攤商', pass: '過關', fail: '不合格，停業並罰款' }[e.result]}`;
      return '';
    }).filter(Boolean);
    let html = `<h3>第 ${v.day} 天的結果</h3><div class="scroll"><table class="mini"><tr><th></th><th>賣了什麼</th><th>客人</th><th>營收</th><th>當日損益</th><th>報廢</th><th>口碑</th><th>總資產</th></tr>${side(v.me, '你')}${side(v.opp, '對手')}</table></div>` +
      `<p>沒買就走的客人：嫌貴 ${v.lost.price}、不想排隊 ${v.lost.queue}、沒東西可買 ${v.lost.closed}、拒買 ${v.lost.boycott}。</p>` + (evs.length ? '<p>' + evs.map(esc).join('；') + '。</p>' : '');
    if (m.gameOver) {
      const g = m.gameOver;
      html = `<div class="scorebox"><div class="big">${g.winner === 0 ? '你贏了這一局' : g.winner === 1 ? '這一局輸了' : '這一局平手'}</div><div>你 ${money(g.scores[0])}　對手 ${money(g.scores[1])}` +
        (m.matchOver ? `<br>最終比分 ${m.wins[0]} : ${m.wins[1]}` : `<br>目前比分 ${m.wins[0]} : ${m.wins[1]}，下一局開始。`) + '</div></div>' + html;
    }
    if (m.botDead) html += `<p class="bad">對手機器人已停止回應（${esc(m.botDead)}），之後每天都不會開店。</p>`;
    $('mLast').innerHTML = html;
  }

  // ------------------------------------------------------------------ 規則（極簡 Markdown）
  function md(src) {
    const inline = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>');
    const lines = String(src).replace(/\r/g, '').split('\n'), out = [];
    let i = 0;
    while (i < lines.length) {
      const l = lines[i];
      if (/^```/.test(l)) { const buf = []; i++; while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]); i++; out.push('<pre>' + esc(buf.join('\n')) + '</pre>'); continue; }
      if (/^\s*\|/.test(l) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
        const row = (s) => s.trim().replace(/^\||\|$/g, '').split('|').map((c) => inline(c.trim()));
        let h = '<div class="scroll"><table><tr>' + row(l).map((c) => '<th>' + c + '</th>').join('') + '</tr>'; i += 2;
        while (i < lines.length && /^\s*\|/.test(lines[i])) h += '<tr>' + row(lines[i++]).map((c) => '<td>' + c + '</td>').join('') + '</tr>';
        out.push(h + '</table></div>'); continue;
      }
      const hd = /^(#{1,4})\s+(.*)$/.exec(l);
      if (hd) { out.push(`<h${hd[1].length + 1}>${inline(hd[2])}</h${hd[1].length + 1}>`); i++; continue; }
      if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
        const ord = /^\s*\d+\./.test(l); let h = ord ? '<ol>' : '<ul>';
        while (i < lines.length && (/^\s*([-*]|\d+\.)\s+/.test(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && lines[i].trim()))) {
          if (/^\s*([-*]|\d+\.)\s+/.test(lines[i])) h += '<li>' + inline(lines[i].replace(/^\s*([-*]|\d+\.)\s+/, '')); else h += '<br>' + inline(lines[i].trim());
          i++;
        }
        out.push(h + (ord ? '</ol>' : '</ul>')); continue;
      }
      if (/^>\s?/.test(l)) { out.push('<blockquote>' + inline(l.replace(/^>\s?/, '')) + '</blockquote>'); i++; continue; }
      if (/^---+\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
      if (!l.trim()) { i++; continue; }
      const p = [];
      while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|\s*\||>|\s*([-*]|\d+\.)\s)/.test(lines[i])) p.push(inline(lines[i++]));
      out.push('<p>' + p.join('<br>') + '</p>');
    }
    return out.join('\n');
  }
  let rulesLoaded = false;
  async function loadRules() {
    if (rulesLoaded) return;
    try { const t = await (await fetch('RULES.md')).text(); $('rules').innerHTML = md(t); rulesLoaded = true; }
    catch (e) { $('rules').textContent = '載入失敗。請直接下載 RULES.md。'; }
  }

  // ------------------------------------------------------------------ 開場
  renderBoard();
  $('wA').innerHTML = botOptions(true); $('wB').innerHTML = botOptions(true);
  const top = D.standings && D.standings.rows.length ? D.standings.rows.map((r) => r.id) : D.bots.map((b) => b.id);
  if (top[0]) $('wA').value = top[0];
  if (top[1]) $('wB').value = top[1];
  $('mOpp').innerHTML = botOptions(false);
  if (BOT.weak) $('mOpp').value = 'weak';
  $('mSeed').value = randSeed();
  $('tOpps').innerHTML = D.bots.map((b) => `<label><input type="checkbox" value="${esc(b.id)}" checked> ${esc(b.kind === 'baseline' ? b.name : b.id)}</label>`).join('');
  try { $('code').value = localStorage.getItem(KEY) || ''; } catch (e) { /* 忽略 */ }
  checked();
  $('foot').textContent = `每回合運算上限 ${D.limits.turnMs} 毫秒。資料產生於 ${D.generatedAt ? new Date(D.generatedAt).toLocaleString('zh-TW') : '—'}。`;
  if (location.hash && document.querySelector(`[data-tab="${location.hash.slice(1)}"]`)) showTab(location.hash.slice(1));
})();
