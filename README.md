# WhichCard

專注於**台灣信用卡生態**的 Mobile-First 純前端離線 PWA 回饋查詢工具。結帳當下輸入或點選消費場景，幾秒內找出個人卡包中折合台幣等值回饋最高的 **Top 3 刷卡組合（卡片 × 支付方式）**。

🌐 **線上使用**：https://bryantmccheng.github.io/WhichCard/

---

## 核心特色

- **結帳快查與模糊搜尋**：支援中文、英文與常見別名（例如 `711`、`小七`、`px`、`jp`），內建高頻場景捷徑、**我的最愛（釘選場景）**、**最近查詢（查詢紀錄，最多 10 筆）**，以及查無精選商家時的一鍵分類回退。
- **Top 3 一卡一席推薦**：預設每張卡僅取其最佳刷卡組合，點開可檢視各層規則拆解與同卡其他可用支付方式；支援支付方式快速篩選膠囊。
- **完整台灣刷卡規則引擎**：
  - 雙層規則（基礎層＋加碼層：額外疊加 `+X%`／取代基礎總計 `X%`），各規則獨立計算**回饋上限**與**封頂金額**。
  - 選填**消費金額**即時重算上限截斷、超額溢位基礎層與單筆低消門檻並重排 Top 3。
  - 支援**非一般消費排除**（如全聯、超商、繳費）與**商家收款限制**（過濾全聯不收 LINE Pay／街口、好市多限富邦聯名卡等）。
  - 自動評估**切換方案**（提示「需切換至『X』方案」）、單卡**卡片資格**（等級／任務狀態）。
  - 海外消費依原始帳面折合等值回饋率排序，清楚標示另收 `1.5%` **國外交易手續費**或免手續費。
  - 超過**規則效期**時仍保留計算並掛上「權益已過期／待確認」警示。
- **跨幣別點數估值與哩程換算**：同時支援百分比（`%`）與「每 N 元 1 哩／點」計價，可在設定頁自訂各回饋幣別的台幣估值（即時影響 Top 3 排名）。
- **卡包管理、自訂卡與規則覆寫**：免登入、`localStorage` 本地儲存，支援 **JSON 匯出／匯入備份**（匯入前預覽確認）。內建目錄版本更新時保留個人**規則覆寫**，提示新版並提供一鍵還原。
- **離線 PWA 與高對比深淺主題**：支援加入手機主畫面離線查詢，淺色／深色模式預設跟隨系統並可手動切換。

## 內建資料規模

- **33 張**台灣熱門主力信用卡與簽帳金融卡（涵蓋切換方案、多等級數位帳戶、行動支付、網購、海外旅遊與航空哩程卡）
- **16 個**高頻精選商家（全聯、7-ELEVEN、全家、好市多、星巴克、麥當勞、蝦皮、momo、PChome、Uber Eats、foodpanda、Netflix、日本實體、台灣高鐵、中油直營、水電繳費）
- 所有卡片規則與查核日期定義於 [src/data/seedCatalog.ts](./src/data/seedCatalog.ts)

> 本工具僅供刷卡試算參考，實際回饋資格、登錄名額與計算方式請以各發卡銀行最新官方公告為準。

## 技術棧

- **前端框架**：React 19 + TypeScript（strict mode）+ Vite 8 + Tailwind CSS 4
- **離線支援**：`vite-plugin-pwa`（Web App Manifest + Workbox 預快取）
- **測試**：Vitest + React Testing Library（雙高層 Seam：核心領域純函式介面＋頂層 `<App />` UI）
- **部署與自動化**：GitHub Actions（GitHub Pages 自動部署＋每日權益監控）

## 本地開發

```bash
# 安裝相依套件
npm ci

# 啟動開發伺服器
npm run dev

# 型別檢查
npm run typecheck

# 執行測試
npm test

# 建置正式版（含 PWA Service Worker）
npm run build
```

> Windows PowerShell 若預設阻擋 `npm.ps1`，請改用 `npm.cmd`。

## 自動化工作流

1. **部署至 GitHub Pages**（[.github/workflows/deploy.yml](./.github/workflows/deploy.yml)）
   - 推送至 `main` 時自動執行 `typecheck` → `test` → `build` → 部署。
2. **每日權益監控（Daily Card Rule Watcher）**（[.github/workflows/watch-card-rules.yml](./.github/workflows/watch-card-rules.yml)）
   - 每日台灣時間 **08:00**（UTC `00:00`）自動執行 [scripts/watch-catalog.mjs](./scripts/watch-catalog.mjs)，監控 14 家銀行／17 個來源網址（主網址無法抓取時自動切換至 [scripts/watch-sources.json](./scripts/watch-sources.json) 中的備援來源）。
   - 偵測到頁面內容異動、疑似新卡關鍵字、14 天內到期或已逾期規則時，會自動建立或更新帶有 `catalog-update` 標籤的 GitHub Issue 提醒人工核對，不會無人值守自動覆寫規則。

## 如何更新規則或新增卡片

無需修改核心引擎或介面程式，只需編輯 [src/data/seedCatalog.ts](./src/data/seedCatalog.ts)：

1. 核對最新銀行官方公告後，修改既有卡片規則或新增一筆卡片物件（建議附上 `officialUrl`、`verifiedAt` 與 `validity`）。
2. 提升檔案內的 `CATALOG_VERSION`（確保既有設定過規則覆寫的使用者收到更新提示）。
3. 確認 `npm run typecheck && npm test` 通過後推送至 `main`，網站即會自動重新部署。

## 相關文件

- 領域詞彙表：[GLOSSARY.md](./GLOSSARY.md)
- 架構決策紀錄：[docs/adr/](./docs/adr/)
  - [ADR-0001](./docs/adr/0001-client-only-local-persistence.md)：純前端本地儲存，不做帳號與雲端同步
  - [ADR-0002](./docs/adr/0002-stateless-reward-lookup.md)：無狀態回饋查詢，不追蹤個人消費額度
  - [ADR-0003](./docs/adr/0003-gross-return-rate-ranking-for-foreign-spend.md)：海外消費維持原始帳面回饋率排序＋手續費註記
  - [ADR-0004](./docs/adr/0004-layered-reward-rule-engine.md)：基礎層＋加碼層雙層規則引擎與獨立上限截斷
  - [ADR-0005](./docs/adr/0005-override-preservation-on-catalog-updates.md)：目錄更新保留使用者覆寫與一鍵還原
  - [ADR-0006](./docs/adr/0006-semi-automated-catalog-watcher.md)：GitHub Actions 每日半自動權益與新卡監控
