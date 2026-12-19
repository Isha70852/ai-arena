// 夜市攤販大戰 —— 網站用的背景執行緒：所有對戰都在這裡算，畫面不會卡住；
// 機器人卡死時，頁面可以直接把這個執行緒關掉重開。
'use strict';
if (!self.NightEngine) importScripts('engine/engine.js', 'engine/harness.js');   // 由頁面用 blob 啟動時，引擎已經先載入了
const E = self.NightEngine, H = self.NightHarness;
const post = (o) => self.postMessage(o);
const tail = (box) => box.errLog.slice(-3).map((s) => String(s).split('\n').slice(0, 2).join(' ⏎ '));

// 一場 N 戰制，回傳完整重播（record=false 時不含逐日紀錄）。botSeeds 決定雙方 Math.random 的序列。
function match(q) {
  const seeds = q.botSeeds || [q.seed + ':0', q.seed + ':1'];
  const boxes = [q.a, q.b].map((x, i) => H.makeBox(x.src, { name: x.name, seed: seeds[i] }));
  const m = H.runMatch(boxes, { games: q.games || 5, seed: q.seed, record: q.record !== false });
  m.bots.forEach((b, i) => { const x = [q.a, q.b][i]; if (x.model && (x.fixedModel || !b.model)) b.model = x.model; b.stderr = tail(boxes[i]); b.sumMs = boxes[i].totalMs; b.calls = boxes[i].calls; });
  post({ id: q.id, type: 'match', replay: m });
}

// ---------------- 手動對戰：人坐紅方（座位 0），機器人坐藍方（座位 1） ----------------
let M = null;
function mInfo() {
  const d = H.dayInfo(M.game);
  return { game: M.g + 1, games: M.games, wins: M.wins.slice(), day: M.game.day + 1, days: E.RULES.days, today: d.today, forecast: d.forecast,
    me: H.pubState(M.game.states[0]), opp: H.pubState(M.game.states[1]), last: H.viewFor(M.last, 0) };
}
function mReplay() {
  const games = M.done.slice();
  if (M.game.logs.length && !M.game.over) {
    // 進行中的這一局：還沒到的日子不透露（明天只有預報，後天以後完全未知）
    const seen = M.game.day, sch = M.game.schedule.map((d, i) => (i <= seen ? d : i === seen + 1 ? { day: d.day, kind: d.kind, event: d.event } : { day: d.day, kind: 'weekday', event: null, hidden: true }));
    games.push({ seed: 0, schedule: sch, days: M.game.logs, scores: M.game.scores(), winner: -1, live: true });
  }
  return { version: 2, bots: [{ name: '你', model: '你' }, { name: M.opp.name, model: M.opp.model || M.box.model || M.opp.name, declare: M.box.declare }], rules: E.RULES, games, wins: M.wins.slice(), winner: -1 };
}
function mNewGame() {
  M.game = new E.Game(M.seed * 101 + M.g);
  M.last = null;
  M.box.send({ type: 'game_start', game: M.g + 1, wins_me: M.wins[1], wins_opp: M.wins[0] }, false);
}
function mStart(q) {
  const box = H.makeBox(q.opp.src, { name: q.opp.name, seed: q.seed + ':1' });
  M = { box, opp: q.opp, seed: q.seed, games: q.games, g: 0, wins: [0, 0], done: [], game: null, last: null };
  const r = H.judge(box, box.send(H.startMsg(q.games, '你'), true), H.LIMITS.readyMs);
  if (r) { box.model = String(r.model || '').slice(0, 30); box.declare = String(r.declare || '').slice(0, 60); box.strikes = 0; }
  mNewGame();
  post({ id: q.id, type: 'm-day', info: mInfo(), declare: box.declare, botDead: box.dead });
}
function mTurn(q) {
  const box = M.box;
  const r = box.dead ? null : H.judge(box, box.send(H.turnMsg(M.game, 1, M.g + 1, M.last), true), H.LIMITS.turnMs);
  const log = M.game.step([q.action, r || E.emptyAction()]);
  log.say = ['', r && typeof r.say === 'string' ? r.say.slice(0, 40) : ''];
  M.last = log;
  const out = { id: q.id, type: 'm-result', view: H.viewFor(log, 0), dayIndex: M.game.day - 1, gameIndex: M.g, gameOver: null, matchOver: false, botDead: box.dead };
  if (M.game.over) {
    const sc = M.game.scores(), w = M.game.winner();
    if (w >= 0) M.wins[w]++;
    box.send({ type: 'game_end', game: M.g + 1, my_score: sc[1], opp_score: sc[0], result: w < 0 ? 'draw' : (w === 1 ? 'win' : 'lose'), last_day: H.viewFor(log, 1) }, false);
    M.done.push({ seed: M.game.seed, schedule: M.game.schedule, days: M.game.logs, scores: sc, winner: w });
    out.gameOver = { scores: sc, winner: w };
    const need = Math.floor(M.games / 2) + 1;
    out.matchOver = Math.max(M.wins[0], M.wins[1]) >= need || M.g + 1 >= M.games;
    out.replay = mReplay();
    if (!out.matchOver) { M.g++; mNewGame(); out.info = mInfo(); }
    else box.send({ type: 'match_end' }, false);
  } else {
    out.replay = mReplay();
    out.info = mInfo();
  }
  out.wins = M.wins.slice();
  post(out);
}

self.onmessage = (e) => {
  const q = e.data;
  try {
    if (q.type === 'match') match(q);
    else if (q.type === 'm-start') mStart(q);
    else if (q.type === 'm-turn') mTurn(q);
  } catch (err) { post({ id: q.id, type: 'error', message: String((err && err.message) || err) }); }
};
