# 小圈圈分帳（CircleTally）

專為朋友聚餐、團購與國內外旅行設計的純靜態分帳帳本。使用原生 HTML、CSS 與 JavaScript（ES Modules）開發，免編譯、免後端伺服器即可部署於 GitHub Pages；亦可搭配 Supabase Auth 與 PostgreSQL 開啟手機與電腦跨裝置同步。

介面採用繁體中文，統一以新臺幣整元進行群組結算，同時支援多國旅途外幣記帳與匯率換算。版面依 [unslop](https://github.com/heydamir/unslop)（Damir Sokolovsky `@heydamir`, CC BY 4.0）設計方法論打造。

---

## 核心特色

- **多筆支出群組帳本**：一個群組可持續累加多筆不同日期、不同付款人的消費；未登入時呈現引導畫面，登入後即可建立並同步自己的雲端群組帳本。
- **日期分組與即時篩選**：支出列表自動依日期分組並計算當日小計，支援關鍵字搜尋（支出名稱、品項、付款人）與分類／付款人篩選。
- **彈性分攤與尾差處理**：支援「依品項分攤」、「整筆均分」與「自訂金額」；各品項與整筆均分模式均提供「全選」與「取消全選」，折扣可填負數，整元尾差依成員順序自動配平。
- **外幣消費與自動折算台幣**：支援 **TWD、JPY、KRW、USD、EUR、HKD、THB、GBP、SGD、AUD** 10 種常用幣別。輸入外幣與匯率後，系統會精確換算為新臺幣整元參與全團結算，並在明細同時保留原幣金額與當時匯率。
- **AI 多語收據辨識與本機 OCR**：
  - 雲端 AI 辨識支援 **Groq**（預設 `qwen/qwen3.8-27b`）、**OpenRouter**、**Google AI Studio**，可自動偵測收據幣別（例如 `幣別 JPY`），並將日文、韓文、英文品名翻譯為繁體中文且括號保留原文。
  - 無須 API Key 也可使用瀏覽器內建的 **本機 OCR**（Tesseract.js 繁中＋英文模型），或直接貼上文字解析匯入。
- **圖表與消費統計**：
  - **群組總覽**：以零線為中心的雙向長條圖顯示每位成員的應收（綠）與應付（紅）淨額，點選成員可查閱個人墊付、分攤與轉帳明細。
  - **消費統計**：提供各分類花費堆疊長條圖與佔比排行（點分類可直接跳轉篩選），以及所有成員的累計「已墊付 vs 應分攤」對照表。
  - **轉帳結算**：自動計算最少筆數的建議轉帳方案，支援標記已轉帳與撤銷。
- **自訂主題顏色**：側欄「主題顏色」內建 5 組快速配色（含深色模式「深夜石墨」），也能自由選擇主色系與配色系色盤／Hex 色碼，自動調整文字對比並保存於瀏覽器。
- **跨裝置帳號密碼同步**：連接 Supabase 後，只需輸入 **Email 或 3–32 碼帳號 ID** 與密碼即可註冊登入（免收驗證信），並以群組版本號防止雙裝置同時編輯覆寫。

---

## 使用說明

### 1. 訪客引導與雲端帳本
- 未登入時左上／左下角顯示「**訪客模式**」，主畫面顯示產品引導說明，點擊「登入帳號」或「註冊新帳號」即可開始建帳。
- 登入後切換為「**雲端帳本**」，手機與電腦以同一組帳號密碼登入即可跨裝置同步。
- 主題顏色、AI 辨識偏好與個人 API Key、常用外幣匯率與上次選取的帳本會自動記憶在目前瀏覽器。

### 2. 建立群組與新增成員
- 點左側邊欄「我的帳本」旁的 **＋** 按鈕可建立新群組，成員名稱可用換行、頓號或逗號分隔。
- 在「成員收付」面板點 **＋ 成員** 可隨時補加新成員，不會更動過去已儲存的分攤紀錄。

### 3. 新增支出與外幣記帳
1. 點右上角 **＋ 新增支出**。
2. 填寫支出名稱、付款人、消費日期、分類與消費幣別：
   - 若選擇外幣（如 `JPY`、`USD`），會展開「匯率」欄位（預設帶入參考匯率，可手動修改為實際刷卡或換匯匯率），右側即時顯示折合新臺幣金額。
3. 選擇分攤方式：
   - **依品項分攤**：每筆品項可單獨勾選或點右側「取消全選」快速清空，頂部亦提供「全品項選全員」與「取消全選」。數量僅作紀錄，小計請填已含數量的該項總額，折扣填負數。
   - **整筆均分**：可快速「全選 / 取消全選」分攤成員。
   - **自訂金額**：直接輸入每位成員應付金額，合計須等於實付總額。

### 4. 收據辨識（AI 與本機 OCR）
1. 在側欄點「**AI 辨識設定**」（或在新增支出表單內展開「收據辨識」後點「AI 設定」），選擇辨識服務並貼上個人 API Key（設定與金鑰僅保存於目前瀏覽器本機，不會上傳至 Supabase 或 GitHub；共用裝置請記得勾選「清除此金鑰」）。
2. 上傳 JPG、PNG 或 WebP 收據圖片（上限 12 MB）並按下辨識，確認辨識框內的文字後按「**將文字帶入品項**」，系統會自動偵測幣別、切換外幣欄位並建議消費分類。
3. 若暫時不方便上傳圖片，可直接將收據文字貼進文字框試用匯入：

```text
幣別 JPY
天然豚骨拉麵 (天然とんこつラーメン) 980
替玉 (替え玉) 210
生啤酒 (生ビール) 610
合計 1800
```

### 5. 查詢、統計、結算與主題切換
- **搜尋與篩選**：在「支出紀錄」上方輸入關鍵字，或下拉選擇分類與付款人，畫面會即時篩選並顯示篩選合計。
- **消費統計**：切至「消費統計」分頁可查看分類佔比與每位成員的墊付／分攤總額；點擊任一分類列可直接切回總覽篩選該分類。
- **轉帳結算**：切至「轉帳結算」分頁依建議對象完成實際轉帳後，點「記錄已轉帳」即可更新餘額，誤記亦可「撤銷」。
- **主題顏色**：點側欄「主題顏色」可套用預設主題或自訂主色系與配色系（調整時即時預覽，按「套用並儲存」生效）。

---

## 本機啟動與測試

本專案使用瀏覽器原生 ES Modules（`<script type="module">`），因瀏覽器安全性限制，**不可直接雙擊 `index.html`（`file://`）開啟**，請透過本地 HTTP 伺服器預覽：

- **Windows 一鍵啟動**：直接雙擊專案根目錄的 `start-local.bat`，會自動啟動本機伺服器並開啟 `http://127.0.0.1:8000/`（關閉終端機視窗即停止）。
- **指令啟動**：在專案根目錄執行：
  ```powershell
  python -m http.server 8000 --bind 127.0.0.1
  ```
  接著以瀏覽器開啟 `http://127.0.0.1:8000/`。
- **執行單元測試**（需 Node.js 22 以上，不需安裝任何套件）：
  ```powershell
  node --test tests/*.test.mjs
  ```

---

## 部署到 GitHub Pages

1. 在 GitHub 建立公開儲存庫（例如 `CircleTally`），將專案檔案完整上傳至 `main` 分支根目錄：
   - 根目錄須包含 `index.html`、`about.html`、`privacy.html`、`style.css`、`config.js`、`.nojekyll`（若綁定自訂網域需保留 `CNAME`）
   - 須包含完整 `js/` 資料夾（內含 `ads.js`、`ai-settings.js`、`ai.js`、`app.js`、`auth.js`、`editor.js`、`ledger.js`、`store.js`、`theme.js`、`ui.js` 共 10 個檔案）
2. 所有檔案皆使用相對路徑（`./`），無論部署於 `https://<帳號>.github.io/<儲存庫>/` 或根網域（如 `http://circletally.myvnc.com/`）皆可正常載入。
3. 進入儲存庫 **Settings → Pages → Build and deployment**：
   - **Source** 選擇 **Deploy from a branch**
   - **Branch** 選擇 **`main`**、資料夾選擇 **`/ (root)`** → 按 **Save**。

---

## Google AdSense 廣告設定

專案已在桌面左側邊欄下方與主畫面頁尾預留不干擾操作的廣告版位：
1. 於 `index.html` 的 `<head>` 註解處貼上 AdSense 網站驗證碼（若有需要）。
2. 於 `config.js` 的 `adsense` 填入發布商 ID（`ca-pub-...`）與對應的單元 Slot ID（`footerSlot`、`sidebarSlot`），部署後即會自動載入廣告；未填寫時顯示乾淨的預留區塊。

---

## 連接 Supabase 開啟跨裝置同步

若希望手機與電腦登入同一組帳號共用雲端帳本，請依下列步驟設定免費的 Supabase 專案：

1. **建立專案與資料表**：
   - 於 [Supabase](https://supabase.com/) 建立免費專案，進入左側 **SQL Editor → New query**。
   - 貼上本專案 [supabase/schema.sql](supabase/schema.sql) 的完整內容並執行（出現 `Success. No rows returned` 即成功；後續更新版本重跑同一份腳本會安全保留既有資料）。
2. **關閉驗證信並設定網址**：
   - 進入 **Authentication → Sign In / Providers → Email**：確認 **Enable Email provider** 開啟，將 **Confirm email** **關閉（OFF）** 後儲存，即可支援「Email 或帳號 ID ＋密碼」註冊後直接登入，免收驗證信。
   - 進入 **Authentication → URL Configuration**：將 **Site URL** 設為你的完整 GitHub Pages 網址（例如 `https://<你的帳號>.github.io/CircleTally/`）並儲存。
3. **填入公開連線設定**：
   - 進入 **Project Settings → Data API / API Keys**（或上方 **Connect**），複製 **Project URL** 與 **Publishable key**（或舊版 `anon` public key）。
   - 修改根目錄的 [config.js](config.js) 並推送至 GitHub（切勿將 `service_role`、`sb_secret_` 或資料庫密碼寫入前端檔案）：
     ```js
     window.CIRCLE_CONFIG = {
       supabaseUrl: "https://你的專案代號.supabase.co",
       supabaseKey: "你的公開金鑰"
     };
     ```
4. **多人帳號共同記帳與分享代碼**：
   - 每個群組帳本頁面頂部都會顯示專屬的 8 碼**分享代碼**（例如 `K7M4-P9X2`），可一鍵複製或於「共用設定」重新產生代碼。
   - 朋友各自註冊帳號並登入後，從左側「我的帳本 → **加入**」輸入該分享代碼，即可加入同一本帳共同查看與記帳。
   - 無論自己跨裝置同步或多位朋友同時編輯同一群組，後儲存者皆會收到版本衝突提示以避免資料被覆蓋。
   - *(若先前已跑過舊版 SQL，更新後請至 Supabase SQL Editor 重新執行一次最新版 [supabase/schema.sql](supabase/schema.sql) 即可升級啟用分享代碼功能。)*

---

## 專案檔案結構

| 路徑 | 說明 |
|---|---|
| `index.html`、`style.css` | 側邊欄應用框架、響應式介面、表單視窗與主題變數 |
| `about.html`、`privacy.html` | 關於我們（Side Project 介紹）與隱私權政策（含 AdSense Cookie 聲明） |
| `config.js` | Supabase 公開連線設定與 AdSense 版位設定 |
| `CNAME` | GitHub Pages 自訂網域設定（`circletally.myvnc.com`） |
| `start-local.bat` | Windows 本機一鍵啟動 HTTP 預覽伺服器腳本 |
| `js/ads.js` | Google AdSense 廣告腳本載入與版位渲染 |
| `js/app.js` | 訪客引導、群組切換、日期分組、搜尋篩選、統計與結算操作流程 |
| `js/auth.js` | Email 或帳號 ID 驗證、格式化與錯誤訊息對應 |
| `js/editor.js` | 新增／編輯支出、外幣匯率試算、全選／取消全選與 OCR 匯入 |
| `js/ledger.js` | 分攤演算法、外幣換算配平、多語收據解析、餘額與統計計算 |
| `js/store.js` | 本機 `localStorage` 與 Supabase RPC（`circle_read` / `circle_save`）讀寫 |
| `js/theme.js` | 主題顏色預設組、自動對比演算與主題設定視窗 |
| `js/ai.js`、`js/ai-settings.js` | Groq / OpenRouter / Google 視覺辨識呼叫與金鑰設定視窗 |
| `js/ui.js` | 共用 DOM 工具、線性圖示、提示吐司與彈窗控制 |
| `supabase/schema.sql` | PostgreSQL 資料表定義（含外幣欄位）、RLS 政策與交易型 RPC |
| `tests/` | 分攤邏輯、外幣換算、帳號驗證、主題對比、AI 與儲存層單元測試 |
| `samples/` | 聚餐收據示範圖片 |

---

## 常見問題排除

| 現象 | 排查方式 |
|---|---|
| 雙擊 `index.html` 後畫面空白或顯示「載入帳本中」 | 瀏覽器禁止在 `file://` 下執行 ES Modules；請改用 `start-local.bat` 或 `python -m http.server 8000` 開啟 |
| GitHub Pages 畫面卡在「載入帳本中」且出現 404 | 檢查 GitHub 儲存庫根目錄是否已完整上傳 `js/` 資料夾內的全部 9 個檔案 |
| 左下角顯示「帳號設定」而不是「登入」 | 確認 `config.js` 的 `supabaseUrl` 與 `supabaseKey` 皆已填寫並部署完成，再按 `Ctrl + F5` 強制重整 |
| 註冊後無法直接登入或提示 `Confirm email` | 確認已在 Supabase → **Authentication → Providers → Email** 關閉 **Confirm email** 並按下儲存 |
| 登入後讀寫帳本失敗 | 確認已在同一 Supabase 專案完整執行最新 `supabase/schema.sql`，並確認專案狀態為 `Healthy` |
| 編輯儲存時出現版本衝突 | 另一裝置或分頁剛更新過同一群組；關閉編輯視窗、按側欄重新整理後再套用修改 |
| AI 或本機 OCR 辨識失敗 | 雲端模式請檢查金鑰與模型存取權限；本機模式首次需連網下載繁中與英文語言資料，也可直接貼上文字解析匯入 |
