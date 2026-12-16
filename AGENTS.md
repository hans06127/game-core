# Core 開發規範

Vue、TypeScript 與 CSS 的跨專案共通撰寫準則見 [`CODING_STYLE.md`](CODING_STYLE.md)。Core 與使用 Core 的主專案都遵守該文件；各主專案可另補本身的工具、目錄與產品例外。

## Core／主專案命名前綴

2026-12-11 使用者決定：Core 相關使用 `system` 前綴，主專案使用 `app` 前綴。後續 Vue UI 的新增與遷移依下表命名；Core 共用元件與主專案功能接線元件都必須能從名稱辨識歸屬。

| 項目 | Core 共用層 | 主專案層 |
|---|---|---|
| Vue 元件名稱與 `.vue` 檔名（PascalCase） | `SystemGameWindow.vue`、`SystemOfficerInfoPanel.vue` | `AppGameRoot.vue`、`AppOfficerInfoFeature.vue` |
| template 使用 kebab-case 時 | `<system-game-window>`、`<system-officer-info-panel>` | `<app-game-root>`、`<app-officer-info-feature>` |
| 配套 UI 模組／樣式檔（kebab-case） | `system-window.scss`、`system-input.ts` | `app-game-theme.scss`、`app-engine-adapter.ts` |
| CSS class／BEM block | `.system-game-window`、`.system-game-window__title` | `.app-battle-hud`、`.app-battle-hud__commands` |
| Vue composable | `useSystemInput` | `useAppEngine` |

- 前綴依程式責任與所有權判定，不依執行時掛載位置或元件父子關係判定。主專案使用 Core 元件時，仍保留 `System`／`system-` 名稱，不以 import alias 改成 `App`；主專案自己的包裝與接線元件使用 `App`／`app-`。
- 共用元件的 props 傳入顯示資料，emits 回傳使用者操作；本專案的資料來源、素材映射與引擎命令接線由 `App` 層承接。不能只改成 `System` 名稱就視為已完成共用化。
- CSS element 與 modifier 沿用所屬 block，例如 `.system-game-window__title`、`.system-game-window--active`；不在同一元件內另起無前綴的自有 block。
- 此處規範 Vue UI 與配套命名；props／emits 欄位、區域變數、第三方 API、既有 Rust／WASM 匯出、遊戲資料 ID、來源檔名與素材路徑不因本規則自動改名。
- 既有歷史程式在本次文件維護中保持原樣；後續實際遷移或重新命名時，需同步更新 import、template 引用與樣式。這項命名決定不表示恢復舊 Temp／TypeScript 遊戲引擎的開發。

## 完成後分支整理

- 主專案或 Core 的任務完成 `finish`，且該 Repo 的任務提交已推送雲端、本機 `main` 與遠端 `main` 同步後，可切回當前環境的主要分支（家裡 `codex/home`、公司 `codex/company`），再移除已完成的任務分支。刪除前須確認環境主要分支已包含該任務提交，並保全工作樹中的既有修改；若任務分支仍有未整合提交、未保存修改或被其他 worktree 使用，先保留分支。環境主要分支不在此清理範圍。
- 已完成任務的 worktree 若不再使用，也可一併清理。清理前逐一確認其 HEAD 已包含於該 Repo 的遠端 `main`、工作樹與子模組均無未提交修改，且未追蹤或忽略檔案沒有需要保留的資料；仍在使用或有未發布內容的 worktree 須保留。使用 Git 的 worktree 清理命令並於事後核對清單；只有確認可安全移除、但 Git 因子模組要求時才對該 worktree 使用 `--force`。保留目前環境主要分支與 `main` 的工作目錄，不直接刪除工作目錄來代替 Git 清理。

## 審查重點

- 新增／遷移的 Vue 元件檔名、使用名稱與 CSS block 前綴是否符合歸屬。
- Core 元件是否仍透過資料與操作接口供主專案使用；主專案專屬接線是否留在 `App` 層。
- 重新命名時，是否完整更新引用並執行受影響的建置與檢查。
