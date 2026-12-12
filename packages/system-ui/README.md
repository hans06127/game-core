# @ekd5/system-ui

Vue 3／Element Plus 共用展示層。Rust 保有遊戲規則與操作最終驗證；主專案供給 snapshot、接收 emits 並透過 `SystemUiTransport` 提交命令。

```ts
import { SystemGameWindow, SystemOptionList, createSystemUiBridge } from '@ekd5/system-ui'
import '@ekd5/system-ui/theme'
```

`pnpm --filter @ekd5/system-ui check`、`build`、`test` 可獨立執行。`pnpm --filter @ekd5/system-ui demo` 可啟動隔離示範，切換空、載入、可用、停用及錯誤狀態。CSS 變數 `--system-*` 可由主專案覆寫。

`demo/SystemOfficerSample.vue` 保存依主遊戲武將視窗整理的視覺樣本，展示深色視窗、金色分頁、數值條、裝備與列傳切換、能力與兵種格圖版面；它是示範用途，並非 Rust 遊戲狀態或新遊戲規則。主專案預覽傳入資料表可核實的名稱、等級、HP／MP 上限及戰鬥能力，其餘未接入欄位顯示佔位示意。樣本目前維護獨立樣式，與主遊戲樣式變更時需對照更新。

主專案的原版風格預覽使用 `pnpm run system-ui:demo`，在 `src/app/styles/app-game-theme.css` 套用花紋與顏色。啟動前會從 `rust-engine/game-data/DATA.E5.json`、`R_00.EEX.json` 擷取曹操資料表與開場選項片段，產生 ignored 的 `rust-engine/.local/system-ui-preview-data.json`。此頁只預覽來源資料，不推進 Rust 劇情；資料表的 HP／MP 上限也不是戰場即時剩餘值。Core 的樣式只提供共用視窗結構與變數，不包含本 MOD 素材。
