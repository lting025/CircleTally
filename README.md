# 小圈圈分帳

GitHub Pages 靜態網站搭配 Supabase Auth 與 PostgreSQL。介面使用繁體中文，金額採新臺幣整元。每本帳由一個登入帳號管理，群組中的消費成員可自由命名。手機與電腦以同一帳號登入即可接續記帳。

## ① 先在 GitHub Pages 試用

1. 解壓縮，在 GitHub 建立儲存庫，例如 `circle-split`。將解壓後的**檔案與子資料夾**上傳至 `main` 根目錄。打開儲存庫首頁應直接看到 `index.html`、`config.js`、`js/` 等項目。
2. 進入 **Settings → Pages → Build and deployment**。選 **Deploy from a branch → main → /(root) → Save**。
3. 部署完成後，從 Pages 的 **Visit site** 開啟網站。網址通常是 `https://你的帳號.github.io/circle-split/`。部署使用原生 HTML、CSS 和 JavaScript，沒有套件安裝或編譯步驟。
4. 頁首顯示「本機示範」時，可以直接修改 870 元聚餐帳、建立群組及嘗試 OCR。資料隨瀏覽器保存，清除網站資料會移除本機帳本。這份示範帳與登入後的雲端帳本獨立。

[GitHub Pages 官方部署說明](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## ② 連接自己的 Supabase

1. 建立 Supabase 專案。開啟 **SQL Editor → New query**，貼上 `supabase/schema.sql` 的完整內容並執行。腳本建立六張 `circle_` 開頭的資料表、RLS 政策與兩個 RPC。首次部署可用新的專案，之後重跑同版腳本會保留現有帳目。
2. 在 **Authentication** 啟用 **Email** 登入及新帳號註冊。在 **URL Configuration → Site URL** 填完整 GitHub Pages 網址（含儲存庫路徑）。
3. 在 **Authentication → Email Templates** 將 **Magic Link / Magic link or OTP** 和 **Confirm signup** 兩份範本都加入下列 HTML。已註冊使用者與首次登入使用者會用到不同範本。

   ```html
   <p>你的小圈圈分帳登入驗證碼是 <strong>{{ .Token }}</strong></p>
   ```

4. 自己先測試時，可用 Supabase 專案所屬團隊的電子郵件。若要寄驗證碼給一般同學或朋友，請在 Auth 設定自訂 SMTP。Supabase 預設寄信服務限制收件對象，也有寄信頻率限制。
5. 從專案 **Connect** 或 **Settings → API Keys** 取得 **Project URL** 和 **Publishable key**（舊專案也可使用 `anon` public key）。修改根目錄的 `config.js` 並提交至 GitHub。

   ```js
   window.CIRCLE_CONFIG = {
     supabaseUrl: "https://你的專案代號.supabase.co",
     supabaseKey: "你的公開金鑰"
   };
   ```

   GitHub Pages 的前端設定公開可見。請將 `service_role`、`sb_secret_`、資料庫密碼及 SMTP 密碼留在後端。
6. 等 Pages 部署後重新載入。按右上角「登入」，輸入 Email、寄送驗證碼，再輸入信中的數字。頁首顯示「雲端帳本」後建立群組。手機與電腦各自登入一次，讀取的是同一帳號的帳本。

[Supabase Email OTP](https://supabase.com/docs/guides/auth/auth-email-passwordless) · [寄信服務設定](https://supabase.com/docs/guides/auth/auth-smtp) · [資料列存取政策](https://supabase.com/docs/guides/database/postgres/row-level-security)

## ③ 測試手機與電腦同步

| 操作 | 預期結果 |
|---|---|
| 手機建立「一壺茶測試」，加入小安、小晴、阿哲。新增「茶錢」，小安墊付 60 元；品項只勾小晴及阿哲 | 小安應收 60，小晴應付 30，阿哲應付 30 |
| 電腦登入同一帳號，選取該群組，打開支出明細 | 看得到小晴和阿哲各分攤 30 元 |
| 電腦將茶改成三人均分並儲存，手機按「重新整理」 | 小安應收 40，小晴與阿哲各應付 20 |
| 登記小晴已轉給小安 20 元 | 小晴已結清，小安剩應收 20，群組總支出仍為 60 |
| 撤銷轉帳 | 小晴恢復應付 20 元 |
| 兩台裝置都打開同一筆的編輯畫面，甲先存、乙接著存 | 乙收到版本衝突提示。關閉編輯，重新讀取後再套用修改 |
| 登出後改用另一個測試帳號 | 新帳號只能看到自己的群組 |

雲端資料會在登入、按「重新整理」及頁面重新取得焦點時載入。編輯表單開啟期間會保留草稿。版本檢查以整個群組為單位，因此兩台裝置改了同群組的不同支出，也會要求後儲存者重讀。

## 功能與操作

- **群組與成員**。建立群組、切換帳本、後續加入成員。新增成員不會改動已儲存的分攤結果。
- **新增支出**。輸入名稱、日期、付款人、用途分類與實付總額。每筆支出各自選一位付款人，群組可由不同人輪流墊付。
- **依品項分攤**。各品項可選一人、多人或全員。數量是紀錄，小計請填已乘上數量的整項金額。折扣可以負數輸入，並指定適用成員。若某人成本低於零，請調整折扣分配。
- **整筆均分及自訂金額**。均分 100 元給三人會依成員順序分成 34、33、33 元。自訂金額必須加總到實付總額。
- **圈圈與明細**。綠色顯示應收、磚紅顯示應付、灰色顯示結清。點圈圈看個人的墊付、逐項分攤與轉帳記錄；點支出可編輯或刪除。
- **建議轉帳**。依各人淨額配對待付款及待收款成員。確認實際轉帳後再登記，可撤銷。淨額＝墊付－分攤＋已轉出－已收到。
- **收據辨識**。在「依品項分攤」展開 OCR，選擇 JPG、PNG 或 WebP（上限 12 MB），按「使用本機 OCR 辨識」。核對文字後按「將文字帶入品項」，再勾選各項的分攤人。清晰的單行品名與末尾整元金額最容易匯入，折扣要有負號。本機模式使用 Tesseract.js 的繁中、英文模型在瀏覽器內處理。本機模式的收據照片只供當次核對，資料庫保存確認後的帳目。
- **分類輔助**。匯入文字時會依品名關鍵字建議分類，例如「計程車」歸入交通。可手動修改。本機 OCR 與關鍵字分類可直接使用。

## AI 設定與個人金鑰

1. 點右上角「AI 設定」，或在新增支出的「收據辨識」展開區點「AI 設定」。在支出表單中開啟設定會保留正在編輯的品項。
2. 選擇 Groq、OpenRouter、Google AI Studio 或本機 OCR。三個服務各有自己的 API Key 與視覺模型欄位，選擇一個服務並填入該服務的個人金鑰即可使用。面板內有各家官方金鑰管理連結。
3. 按「儲存設定」。本機會記住服務與模型偏好，金鑰僅保存在當頁記憶體，重新整理、關閉頁面或登出會清除。要單獨移除一把金鑰，可勾選「清除此金鑰」再儲存。金鑰不存入 Supabase、GitHub 或瀏覽器儲存空間。
4. 在「新增支出 → 依品項分攤 → 收據辨識」選取圖片，按「送到〔服務名稱〕辨識」。照片會先在瀏覽器縮圖，再直接送到選取的官方 API；OpenRouter 依其路由處理請求。個人 API 帳戶的額度及費率適用。收到文字後核對，再按「將文字帶入品項」。本機 OCR 模式無須金鑰。
5. 模型可自行換成帳戶可用、支援圖片輸入與文字輸出的模型 ID。若服務回應權限、額度或模型錯誤，請依畫面提示檢查，也可切換本機 OCR。

這個版本讓每位使用者自行輸入個人金鑰。部署者若要提供全站共用付費金鑰，請改由受驗證的後端代呼 API。此次更新沿用既有 Supabase 資料表。更新既有網站時，請保留已填好的 config.js。

[Groq 圖片輸入](https://console.groq.com/docs/vision) · [OpenRouter 圖片輸入](https://openrouter.ai/docs/guides/overview/multimodal/image-understanding) · [Google 圖片理解](https://ai.google.dev/gemini-api/docs/image-understanding)

## 用示範收據驗收

`samples/dinner-receipt.png` 是 870 元測試圖片。可先用它測辨識，若網路無法載入模型，也能把下面的文字直接貼到 OCR 欄位，測試核對與分攤流程。

```text
咖哩飯 220
義大利麵 250
燉飯 190
炸物拼盤 150
一壺茶 60
合計 870
```

依序設定前三道菜給小安、小晴、阿哲。炸物拼盤由三人均分，茶由小晴和阿哲均分。小安先付 870 元，三人分攤應為 270、330、270 元，小安應收 600 元。將茶改成三人均分後，小安應收 580 元。

## 檔案與資料流

| 路徑 | 用途 |
|---|---|
| `index.html`、`style.css` | 手機與桌面版頁面、細胞圈圈、對話框 |
| `config.js` | 公開的 Supabase 專案設定 |
| `js/app.js`、`js/ui.js` | 群組、成員、帳號、明細與結算操作 |
| `js/editor.js` | 手動記帳、OCR、核對與編輯 |
| `js/ai.js`、`js/ai-settings.js` | AI 金鑰設定、服務選擇與圖片辨識呼叫 |
| `js/ledger.js` | 金額分配、驗證、餘額及收據文字解析 |
| `js/store.js` | 本機與雲端資料存取 |
| `supabase/schema.sql` | 正規化資料表、權限、讀寫函式 |
| `tests/` | 分帳計算、OCR 文字解析、儲存介面測試 |
| `samples/` | 聚餐收據測試圖片 |

雲端寫入由 `circle_save` 驗證登入者與群組版本，並在一次資料庫交易中保存群組，避免已更新支出總額、卻漏存品項的半套資料。查詢由 `circle_read` 讀取，套用登入帳號的 RLS。這版採整本小群組讀寫，適用聚餐及短程旅行的帳量。

## 本機開發與故障排除

在根目錄執行 `python -m http.server 8000`，瀏覽 `http://localhost:8000/`。頁面使用 ES modules，請經 HTTP 伺服器開啟。開發測試需 Node.js 22 或更新版本，執行 `npm test` 即可；測試不需安裝外部套件。雲端介面的單元測試使用模擬 RPC，實際寄信、RLS 與雙裝置同步請走上面的線上驗收。

| 現象 | 檢查方式 |
|---|---|
| Pages 顯示 404 | 確認 Pages 的 branch / folder 對應到 `index.html` 所在位置，並確認部署已完成 |
| 右上角顯示「帳號設定」 | 檢查 `config.js` 的兩個欄位是否都已填寫，重新部署並重新載入 |
| 信中只有連結、沒看到數字 | 檢查兩份信件範本都有 `{{ .Token }}` |
| 沒收到驗證碼 | 檢查垃圾郵件、Supabase Auth Logs、SMTP 收件限制與寄送頻率 |
| 已登入但讀取失敗 | 確認已在相同專案執行整份 SQL、啟用 Data API 並開放 public schema，接著按「重新整理」 |
| OCR 下載或辨識失敗 | 第一次使用需要連網載入 jsDelivr 及語言資料。可改用較小、清晰的 JPG，或貼上文字再核對 |
| 看到舊畫面或帳本為空 | 確認右上角是「雲端帳本」、登入 Email 一致，並查看群組下拉選單 |
