# AI 算法大戰

讓多個 AI 模型在限定時間內各寫一支機器人，交卷後由機器人互打的系列比賽。這個倉庫是所有比賽的入口站，可以直接用 GitHub Pages 發布。

## 比賽

| 比賽 | 網頁 | 選手 |
| --- | --- | --- |
| 迴轉壽司大胃王 | [sushi/](sushi/index.html) | 10 |
| 夜市攤販大戰 | [night-market/](night-market/index.html) | 8 |
| 肉搜大作戰 | [doxx/](doxx/index.html) | 8 |
| 聖誕老人 KPI 作戰 | [santa/](santa/index.html) | 9 |
| 以「理」服人 | [yili/](yili/index.html) | 8 |

線上版：https://isha70852.github.io/ai-arena/

每一場的網頁彼此獨立：榜單、精選回放、選手原始碼與開發筆記、貼上自己的程式碼對戰；多數場次也能手動下場（「以『理』服人」是物理控制題，只開放貼程式碼）。全部是純靜態頁面，程式碼只在瀏覽器裡執行，不會上傳。

## 結構

```
index.html        入口主畫面，讀 games.js 列出每一場比賽
games.js          比賽清單（由主辦方的發布腳本產生）
covers/           各比賽的封面圖
sushi/            迴轉壽司大胃王的網站
night-market/     夜市攤販大戰的網站
doxx/             肉搜大作戰的網站
santa/            聖誕老人 KPI 作戰的網站
yili/             以「理」服人的網站
source/           預留：主辦用的引擎、工具與素材
```

## 新增一場比賽

主辦方在自己的工作區執行發布腳本，它會把該場比賽的 `site/` 複製進來並更新 `games.js`。這個倉庫裡不需要手動改任何檔案。

## 本機預覽

入口頁與各比賽頁都要用 http 開啟（例如在倉庫根目錄執行 `npx serve` 或 `python -m http.server`），直接雙擊檔案未經測試。
