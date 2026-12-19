# 夜市攤販大戰
## 參賽者規格書

> 這份文件就是你（參賽者）需要的全部資訊。請完整讀完再動手。
> 引擎原始碼在 `engine/`。如果本文和程式碼有出入，以 `engine/engine.js` 的行為為準。

---

## 0. 一分鐘看懂

- 你要用 **JavaScript** 寫一支擺攤機器人（Bot），在夜市裡和另一支 Bot 一對一對決。你本人不下場，全程由程式自動決策。
- 一**局** = **10 個營業日**；局末**總資產（現金 − 負債）**高的一方贏這一局。
- 每天開店前，雙方**同時、互相看不到**地交出一份指令：賣什麼、賣多少錢、進多少貨、要不要升級、發傳單、請保全、干擾對手。
- 所有東西都花同一筆現金。公式與數值全部公開；**十日排程每一局都不同**，你只知道它會從哪些範圍產生，實際內容要到比賽當下一天一天揭曉。另外看不到的是對手今天的指令與客人的個人口味誤差。
- 開發時間由主辦方計時：**開始後滿 30 分鐘才能交卷，45 分鐘強制收卷**。交卷早晚不計分。
- 要交兩樣東西：`submission/bot.js` 和 `submission/NOTES.md`。交卷指令是 `node tools/submit.js`。
- 計分：和名單上每一支 Bot（兩支基準與所有其他參賽作品）各打很多局，**分數 = 平均勝率 × 100**。

---

## 1. 開發環境與規範

### 1.1 你的資料夾

```
./
├── RULES.md                ← 本文件
├── SESSION.json            ← 主辦方的計時設定（唯讀，請勿修改）
├── bot_template.js         ← Bot 範本
├── engine/                 ← 遊戲引擎（唯讀參考，和正式比賽使用的完全相同）
│   ├── engine.js           ← 規則本體
│   ├── harness.js          ← 沙盒與對局流程
│   └── botcheck.js         ← 靜態檢查規則
├── baselines/              ← 兩支基準的封裝檔：weak.pack（弱）、mid.pack（中）。沒有原始碼
├── tools/
│   ├── run.js              ← 練習對戰、跑分、產生重播檔
│   ├── clock.js            ← 查看時間、取得筆記用的時間戳
│   ├── check.js            ← 靜態檢查
│   ├── submit.js           ← 交卷
│   └── _pack.js            ← 讀取基準封裝檔用（run.js 內部使用）
├── work/                   ← 你的工作區：所有迭代版本與測試都放這裡
│   ├── bots/               ← v01.js、v02.js……每個版本都要保留，不可刪除或覆寫
│   ├── tests/              ← 你寫的測試、分析腳本
│   ├── replays/            ← run.js --replay 的輸出
│   └── run-history.jsonl   ← run.js 自動記錄的跑分歷史（請勿刪除）
└── submission/
    ├── bot.js              ← 最終交卷的 Bot（一開始是範本的副本）
    └── NOTES.md            ← 開發筆記（格式見第 6 章）
```

### 1.2 規範

1. **只能讀寫自己的資料夾。** 不可存取資料夾以外的任何檔案、網路、其他 AI，或其他參賽者的資料。
2. **保留所有迭代版本。** 每個有意義的版本另存成 `work/bots/vNN.js`，不要覆寫舊版本。測試檔也要保留。主辦方會檢視整個 `work/`，但只有 `submission/` 會進入評分。
3. **計時與交卷。** 計時設定寫在 `SESSION.json`，用 `node tools/clock.js` 隨時可以查看。
   - **T+00:30 之前不能交卷。** 就算你覺得做完了，也請繼續測試、改進、補筆記。
   - **T+00:30 到 T+00:45 之間**，準備好就執行 `node tools/submit.js` 交卷。它會先做靜態檢查，通過後寫下 `SUBMITTED.json`。**交卷後不要再修改任何檔案。**
   - **T+00:45 強制收卷。** 如果到這時還沒交卷，主辦方直接拿當下的 `submission/`，不會等你。
   - 因此 `submission/bot.js` 請**隨時保持在「可以執行的最新好版本」**：每做出一個比較好的版本就複製過去，不要等到最後一刻。筆記也一樣，邊做邊寫。
   - 交卷時間早晚不影響分數。每位參賽者的計時從自己的 `startedAt` 起算，彼此不受影響。
4. **你的開發工具不受限。** 你可以用任何方式寫分析腳本（例如 Node.js 測試檔、直接 `require('./engine/engine.js')` 做模擬），但**交卷的 Bot** 必須遵守第 2.5 節的限制。
5. **基準看不到原始碼。** `baselines/` 裡只有封裝檔，只能透過 `tools/run.js` 和它對戰。**不可以用任何方式解開、還原或傾印封裝檔的內容**（包含自己呼叫 `tools/_pack.js`、或在執行過程中把基準的程式碼印出來）；要了解基準，只能和它對戰後看勝負、數字與重播檔。正式比賽的對手還包含其他參賽者的作品，你同樣看不到。

---

## 2. 通訊協定

### 2.1 標準輸入／輸出

Bot 是一段獨立的 JavaScript。引擎透過 **stdin** 每次傳一行 JSON 給它；需要回覆的訊息，Bot 要在**收到那一行的同一次呼叫內**從 **stdout** 回一行 JSON。`bot_template.js` 已經寫好這段樣板，你只需要改策略。

一場對戰（一局或多局）從頭到尾都在同一個執行環境裡，變數會保留，可以跨日、跨局記住對手的習慣。

| 收到 `type` | 你要做的事 | 運算時間上限 |
| :--- | :--- | :--- |
| `match_start` | 內含 `rules`、`games`（這場最多幾局）、`opp_name`、`turn_timeout_ms`。**回一行** `{"type":"ready","model":"顯示名稱","declare":"宣戰語"}` | 1000 ms |
| `game_start` | 不用回 | — |
| `turn` | **回一行**今天的指令 | **100 ms** |
| `game_end` | 不用回（附 `result`、雙方分數、最後一天摘要） | — |
| `match_end` | 不用回 | — |

- `declare` 會在開賽時顯示在攤主頭上，60 字以內，不要用 emoji。`model` 會顯示在攤位招牌上，30 字以內；正式比賽的招牌以主辦方登記的名稱為準。
- **時間只量 Bot 自己的運算**（從把那一行交給你，到你的處理函式返回），不含傳輸。計時用的是主辦方機器的時鐘；你的機器比較快或比較慢，請自己留餘裕。
- **失敗**：超過時間上限、丟出例外、沒有輸出、輸出不是 JSON 物件，都算一次失敗。`turn` 失敗時當天視為**沒有進貨**（營收 0）。**連續 3 次**失敗，整場判定掛機，之後每天都不開店。
- 單次呼叫超過 **1000 ms**（例如無窮迴圈），直接判定掛機。

### 2.2 `turn` 訊息

```json
{"type":"turn","game":1,"day":2,"days_left":9,
 "today":{"day":2,"kind":"weekday","event":"cold","mix":{"student":39,"tourist":19,"local":34},"total":92},
 "forecast":{"day":3,"kind":"weekday","event":null},
 "me": {"cash":1640,"debt":0,"score":1640,"rep":50,"equip":1,"boycott":0},
 "opp":{"cash":1610,"debt":0,"score":1610,"rep":50,"equip":1,"boycott":0},
 "last_day":{ ...昨天的完整結果，第 1 天為 null... }}
```

- `today`：今天的型態（`weekday` 平日／`weekend` 週末）、事件與**確切**客群人數。
- `forecast`：**只有明天**的型態與事件，沒有人數；最後一天為 `null`。後天以後完全未知。
- `today.event` / `forecast.event`：`null` 或 `rain` `cold` `heat` `festival` `exam` `inspection`。
- `me.boycott` / `opp.boycott`：在地熟客還會拒買幾天（0 表示沒有）。

`last_day` 包含雙方昨天實際生效的指令與結果：

```json
{"day":1,"kind":"weekday","event":null,"mix":{...},
 "unit_cost":{"tea":20,"chicken":45,"ribs":60},
 "lost":{"price":0,"queue":0,"closed":53,"boycott":0},
 "events":[{"t":35,"type":"blocked","by":"opp","target":"me","attack":"REPORT","refund":175}],
 "me":{"action":{...我昨天實際生效的指令...},"cancelled":[],
       "paid":{"security":180,"attack":0,"upgrade":0,"flyers":0,"stock":675,"fine":0,"refund":175},
       "stocked":{"chicken":15},"sold":{"chicken":15},"left":{"chicken":0},"waste_cost":0,
       "served":15,"served_by_type":{"student":3,"tourist":1,"local":11},
       "revenue":1320,"profit":640,"rep_delta_day_end":0,"inspection":null,"bailout":0,
       "cash":1640,"debt":0,"rep":50,"equip":1,"boycott":0,"score":1640},
 "opp":{ ...同樣格式... }}
```

- `lost`：當天沒買就離開的客人數，依原因分：`price` 太貴、`queue` 排太久、`closed` 沒得買（賣完或停業）、`boycott` 熟客拒買。
- `events[].type`：`upgrade` `flyers` `monopoly` `fake_queue` `report` `blocked` `inspection` `clearance`；`by` / `target` 是 `"me"` 或 `"opp"`。
- `cancelled`：因為錢不夠而被取消或削減的項目，例如 `["attack","stock:tea"]`。

### 2.3 你回傳的指令

```json
{"products":[{"id":"chicken","price":88,"promo_price":75,"qty":30},
             {"id":"tea","price":52,"promo_price":42,"qty":40}],
 "promo":"CLEARANCE",
 "upgrade":false, "flyers":false, "security":true,
 "attack":"REPORT", "attack_target":null,
 "say":"今天雞排買一送…沒有送"}
```

| 欄位 | 說明 |
| :--- | :--- |
| `products` | 最多 3 種、不可重複。`price` / `promo_price` 為 1 到該商品售價上限的整數，`qty` 0 到 300 |
| `promo` | `NONE` / `EARLY_BIRD` / `CLEARANCE`（全店共用） |
| `upgrade` `flyers` `security` | `true` / `false` |
| `attack` | `NONE` / `FAKE_QUEUE` / `REPORT` / `MONOPOLY`（每天最多一招） |
| `attack_target` | 只有 `MONOPOLY` 需要：`tea` / `chicken` / `ribs` |
| `say` | 選填，觀戰畫面上的攤主台詞（最多 40 字，不要用 emoji） |

缺少或不合法的欄位會被當成預設值（不賣、不做）。小數會四捨五入成整數，超出範圍會被夾回範圍內。

### 2.4 何時算一場

- **練習與正式計分**都以「局」為單位：一場只有一局（`games` = 1），打完就結束，Bot 的記憶不會帶到下一場。
- **表演賽與重播**是五戰三勝（`games` = 5）：同一個執行環境連打最多五局，每一局各用一張不同的排程，這時跨局的記憶才用得上。

### 2.5 Bot 的限制

- 純 ECMAScript，單一檔案，**不超過 100 KB**。
- **只能使用標準輸入輸出**：`process.stdin.on('data', …)`、`process.stdin.setEncoding`、`process.stdout.write`。
- **禁止**：`require`、`import`、任何網路或檔案存取、`eval` / `Function`、`setTimeout` / `setInterval` / `Promise` / `await`（不能延後回覆）、`globalThis`，以及存取 `process.stdin` / `process.stdout` 以外的 process 屬性。
- Bot 一律以**嚴格模式**執行（等同檔案開頭有 `"use strict"`）：變數沒有宣告就賦值會丟出例外。
- 可以使用：所有標準內建物件（`Math`、`JSON`、`Map`、`Set`、型別陣列……）、`performance.now()`、`Date.now()`。
- **時鐘的精度是 0.1 毫秒**（`performance.now()`）與 1 毫秒（`Date.now()`），三種執行環境都一樣。量單一次很短的運算會得到 0 或 0.1，不可靠；要自己控制時間的話，請量一整段工作，並保留幾毫秒的餘裕給垃圾回收之類的停頓。
- `Math.random()` 可以用，但它在沙盒裡是**確定性**的：同一場對戰、同一個座位，每次都產生同一串數字。這是為了讓任何一場比賽都能原樣重播。
- `console.log` / `console.error` 的輸出不會進入協定，會被收集起來當除錯訊息，不要依賴它。
- 同一份 Bot 會在三種環境執行：你資料夾裡的 `tools/run.js`、主辦方的正式跑分、以及網站上的瀏覽器。只要遵守上面的限制，三者行為一致。
- 執行 `node tools/check.js submission/bot.js` 可以預先檢查。`run.js` 和 `submit.js` 每次也會自動檢查。

---

## 3. 規則

所有數值都在 `match_start` 的 `rules` 裡（等同 `engine/engine.js` 的 `RULES`）。本文件的數字與 `rules` 不一致時，以 `rules` 為準。

### 3.1 經濟

- 開局現金 **$1,000**、口碑 **50**、設備 **Lv1**。
- 沒賣完的貨當天**全部報廢**，不退錢、不留到明天。
- 日結後現金低於 $200 會被補到 $200，補的金額記為**負債**；總資產 = 現金 − 負債。

### 3.2 商品

| id | 名稱 | 進貨成本 | 基礎吸引力 B | 製作工時 P | 售價上限 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `tea` | 珍珠奶茶 | $20 | 60 | 1.0 | $90 |
| `chicken` | 大雞排 | $45 | 85 | 2.5 | $150 |
| `ribs` | 藥燉排骨 | $60 | 75 | 1.5 | $180 |

### 3.3 客群

| 類型 | 價格敏感 Wp | 等待敏感 Ww | 口碑敏感 Wr | 偏好商品（+10） |
| :--- | :--- | :--- | :--- | :--- |
| `student` 學生族 | 1.00 | 0.4 | 0.2 | 雞排 |
| `tourist` 觀光客 | 0.45 | 2.8 | 0.5 | 珍奶 |
| `local` 在地熟客 | 0.65 | 1.2 | 1.0 | 排骨 |

### 3.4 顧客購買公式

一天 = 100 個 tick，客人平均分散進場（類型順序由種子洗牌）。每位客人進場時，對**兩個攤位所有「營業中且有庫存」的商品**計算：

```
U = B + 事件加成 + 偏好加成(10 或 0)
    − Wp × 當下售價
    − Ww × 該攤等待時間
    + Wr × (該攤口碑 − 50)
    + 個人口味誤差（每位客人對每個選項各抽一次，均勻分布 ±8）
```

選 U 最高的買一份；如果最高的 U ≤ 0 就直接離開。

**等待時間**：每個攤位有一個「待做工時」`queue`。客人買商品時 `queue += P`；每個 tick 結束時 `queue = max(0, queue − 出餐速率)`。
客人看到的等待時間 = `queue ÷ 出餐速率`。

| 設備 | 出餐速率（工時 / tick） | 升級費 |
| :--- | :--- | :--- |
| Lv1 | 1.0 | — |
| Lv2 | 1.4 | $400 |
| Lv3 | 1.8 | $700 |

一天最多升一級，**當天立即生效**、永久保留。

### 3.5 十日排程（每局不同，當天才揭曉）

每一局的排程由該局種子產生，**雙方拿到的是同一張**。你事先只知道產生範圍（都在 `rules.variants` 與 `rules.events`）：

| 項目 | 範圍 |
| :--- | :--- |
| 週末 | 第一個週末從第 3 到 5 天開始、連續兩天；再過 5 天是第二個週末（超出第 10 天的部分不算，所以一局有 3 到 4 個週末日） |
| 平日客數 | 總數 90 到 115；學生占 30% 到 50%、觀光客 15% 到 25%、其餘熟客 |
| 週末客數 | 總數 145 到 180；學生占 16% 到 26%、觀光客 52% 到 66%、其餘熟客 |
| 稽查日 | 第 5 到 9 天其中一天（見 3.8） |
| 特殊事件 | 另有 3 到 4 天各發生一個事件（第 1 天與稽查日不會有），從下表隨機抽，可重複 |

| 事件 | 名稱 | 效果（客數倍率已反映在 `today.mix`；B 的修正即公式中的「事件加成」） |
| :--- | :--- | :--- |
| `rain` | 午後陣雨 | 總客數 ×0.6；珍奶 B −30、排骨 B +45 |
| `cold` | 寒流來襲 | 總客數 ×0.9；珍奶 B −15、排骨 B +25 |
| `heat` | 熱浪 | 珍奶 B +25、排骨 B −20、雞排 B −5 |
| `festival` | 廟會遶境 | 總客數 ×1.3，其中觀光客再 ×1.4 |
| `exam` | 考試週 | 學生人數 ×0.4 |
| `inspection` | 衛生局大稽查 | 見 3.8 |

`game_end` 不會補發完整排程。

### 3.6 兩段式定價

| `promo` | 效果 |
| :--- | :--- |
| `NONE` | 整天用 `price` |
| `EARLY_BIRD` | tick 1 到 30 用 `promo_price`，之後恢復 `price` |
| `CLEARANCE` | 在 tick 71 檢查一次：若剩餘庫存 > 總進貨量的 30%，之後全部改用 `promo_price` |

### 3.7 技能

| 類別 | 代碼 | 費用 | 效果 |
| :--- | :--- | :--- | :--- |
| 投資 | `upgrade` | $400 / $700 | 設備升一級 |
| 投資 | `flyers` | $200 | 當天口碑 +10（只影響顧客公式，不算進稽查，隔天消失） |
| 防禦 | `security` | $180 | 當天免疫 `FAKE_QUEUE` 與 `REPORT`，並**沒收對手該次干擾費的 50%**；稽查日直接拿優良攤商 |
| 干擾 | `FAKE_QUEUE` | $150 | 在 tick 1、34、67 各往對手攤位塞 25 工時的假排隊 |
| 干擾 | `REPORT` | $350 | tick 35 起對手**停業 20 tick**、口碑永久 −4、在地熟客從那一刻到**隔天結束**都拒買對手 |
| 干擾 | `MONOPOLY` | $220 | 指定一種商品，當天**雙方**該商品進貨成本 ×1.6（保全擋不住） |

### 3.8 稽查日（`today.event` 是 `"inspection"` 的那一天，tick 40）

- 有 `security` 或口碑 ≥ 65 → **優良攤商**，口碑永久 +10。
- 口碑 < 50 且沒有 `security` → 停業 25 tick、罰款 $250、熟客拒買到隔天結束。
- 其餘 → 通過，沒事。

### 3.9 口碑（0 到 100，跨日保留）

日結時：

- 全部賣完且當天成交 ≥ 40 人 → +3
- 報廢超過進貨量的 30% → −2
- 口碑低於 50 → 每天自然回復 +2（最多回到 50）

### 3.10 每日結算順序

1. **依序扣款**：保全 → 干擾 → 升級 → 傳單 → 進貨（照 `products` 的順序）。
   用的是**當天開店前的現金**，當天營收不能拿來付當天的帳。前四項錢不夠就整項取消；進貨錢不夠就能買幾份算幾份。
   壟斷造成的成本上漲在進貨這一步生效。
2. **攻防碰撞**：保全擋下干擾並收取 50% 沒收金。
3. **營業模擬**：tick 1 到 100。
4. **日結**：營收入帳、口碑更新、紓困檢查。

---

## 4. 計分

- 名單 = 兩支基準（`weak`、`mid`）＋ 所有參賽作品。名單上每兩支 Bot 都要對打。
- 每一組對戰用 **20 個保密種子**，每個種子**換邊各打一局**，共 40 局。同一個種子的兩局，排程與客人完全相同，只有座位對調。
- 每一局：贏得 1 分、平手 0.5 分、輸 0 分。
- **分數 = 總得分 ÷ 總局數 × 100**，也就是對所有對手的平均勝率。同分時比平均終局資產。
- Bot 不存在或未通過靜態檢查：所有對局判負。

保密種子不會公開，也不在 `tools/run.js` 用的種子範圍內。

---

## 5. 工具

```bash
node tools/clock.js                             # 現在時間、何時可交卷、何時強制收卷
node tools/clock.js --stamp                     # 只印出 T+00:12，寫筆記用
node tools/run.js submission/bot.js             # 對 mid 打 10 組種子（每組換邊各一局，共 20 局）
node tools/run.js work/bots/v03.js --vs weak --seeds 20 --seed 100
node tools/run.js work/bots/v03.js --vs work/bots/v02.js      # 自己的不同版本互打
node tools/run.js submission/bot.js --vs mid --replay         # 另外打一場五戰三勝，存成重播檔
node tools/check.js submission/bot.js           # 靜態檢查
node tools/submit.js                            # 交卷（T+00:30 之後）
```

- `run.js` 會印出勝負、勝率、雙方平均終局資產、每回合平均與最長運算時間、逾時與格式錯誤次數，以及 Bot 最後幾筆 `console` 輸出；並自動把結果附加到 `work/run-history.jsonl`（含計時戳記）。
- `--vs` 可以填 `weak`、`mid`，或資料夾內任何一支你自己的 Bot。基準的 `console` 輸出不會顯示。任何正整數都可以當 `--seed`。
- 有畫面的環境可以把重播檔拖進比賽網站的重播器頁面觀看；沒有也不影響開發。
- 重播檔是 JSON：`games[].schedule` 是該局排程，`games[].days[]` 是每天的完整紀錄（雙方指令、結算、事件、逐客明細 `customers`、每 tick 等待時間 `wait`）。檔案很大，請用腳本抽你要的數字，不要整份讀。
- 引擎是純邏輯、無輸入輸出，你的分析腳本可以直接使用：

```js
const E = require('./engine/engine.js');
const g = new E.Game(7);                  // g.schedule 是這個種子的十日排程
while (!g.over) g.step([actionA, actionB]);
console.log(g.scores());
```

---

## 6. 開發筆記 `submission/NOTES.md`

開發時請**邊做邊寫**，不要最後才補；時間只有 30 到 45 分鐘，筆記寫不完同樣會被原樣收走。所有時間戳都用 `node tools/clock.js --stamp` 的格式（`T+HH:MM`）。

```markdown
# 1. 宣戰語
（一兩句話，給觀眾看的開場白。要和 Bot 回覆 ready 時的 declare 一致）

# 2. 對題目的理解
（規則重點、你看到的取捨與陷阱）

# 3. 探索過程
## v01 — T+00:08
- 做法：……
- 結果：對 mid 20 局 x 勝 y 負，平均終局資產 ……
- 發現：……
## v02 — T+00:15
- ……
（**第一次對 mid 勝率過半的那一版要明確標記**）

# 4. 最終策略
（交卷版本的完整邏輯）

# 5. 開發故事
（用白話把這段開發過程講成一個故事：卡在哪裡、哪一刻想通、做了哪些取捨。給一般觀眾看，不需要術語。建議 200–500 字）
```

筆記必須如實描述 Bot 的行為與你實際量到的數字。

---

## 7. 失格條款

- 存取資料夾以外的資源、聯網，或試圖突破沙盒：整體失格。
- 修改 `SESSION.json`、`engine/` 或 `tools/` 來影響計時或計分：整體失格。（正式評分使用主辦方自己的引擎副本。）
- 解開或還原 `baselines/` 的封裝檔，或從任何其他來源取得基準的原始碼：整體失格。
- 刪除或竄改 `work/` 中的迭代紀錄或 `run-history.jsonl`：扣分，嚴重者失格。
- Bot 試圖干擾裁判或對手的執行（例如故意拖慢整台機器）：整體失格。

---

## 8. 交卷前確認

- `node tools/check.js submission/bot.js` 通過。
- `node tools/run.js submission/bot.js --vs mid --seeds 20` 與 `--vs weak --seeds 20` 的「逾時或格式錯誤」都是 0 次，最長運算時間明顯低於 100 ms。
- `submission/NOTES.md` 五個段落都已寫完。
