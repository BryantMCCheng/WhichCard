# 新增 GitHub Actions 每日半自動權益與新卡監控（修訂 ADR-0001 更新機制）

ADR-0001 維持純前端靜態 PWA 與本地個人資料不變，但為了讓內建卡片目錄能每日追蹤銀行權益異動而不致於長時間失真，我們決定新增 **GitHub Actions 每日排程監控（Daily Catalog Watcher）**，定時比對各發卡行官方介紹頁內容雜湊、規則效期倒數（14 天內到期或已逾期）以及新卡連結候選。由於台灣銀行官網常含 PDF、圖片表格與改版風險，偵測到變動時**不會**無人值守自動覆寫規則或部署，而是自動建立或更新 GitHub Issue（標籤 `catalog-update`）列出異動摘要與官方連結，經人工核對確認後再更新資料檔部署上線。

## Consequences

- `CardDefinition` 支援選填 `officialUrl` 欄位，未來新增卡片只需在目錄資料檔補上卡片資料與官方連結即可自動納入引擎、UI 與每日監控，不需修改核心程式。
- 監控狀態快照保存於 `.github/catalog-watch-state.json`，以 `[skip ci]` 提交避免觸發無謂的 GitHub Pages 重新部署。
