/** UI transport contracts. Rust remains the authority for every command. */
export const SYSTEM_UI_CONTRACT_VERSION = 1 as const

/** 提供元件選項的顯示資料與可用狀態 */
export interface SystemUiOption<T = unknown> {
  key: string
  label: string
  available: boolean
  disabledReason?: string
  payload?: T
}

/** Rust 送給 UI 的單一畫面快照；revision 用來辨識狀態新舊 */
export interface SystemUiSnapshot<T = unknown> {
  contractVersion: typeof SYSTEM_UI_CONTRACT_VERSION
  screen: string
  revision: number
  options: readonly SystemUiOption<T>[]
  loading?: boolean
  error?: string
}

/** UI 回傳給 Rust 的操作意圖，並帶回產生操作時讀取的 revision */
export interface SystemUiCommand<T = unknown> {
  contractVersion: typeof SYSTEM_UI_CONTRACT_VERSION
  screen: string
  revision: number
  optionKey: string
  action: string
  payload?: T
}

/** 表示 Rust 對操作的接受、拒絕或版本過期結果 */
export type SystemUiResult =
  | { status: 'accepted'; revision: number }
  | { status: 'rejected'; revision: number; reason: string }
  | { status: 'stale'; revision: number; reason: string }

/** 定義取得 Rust 畫面狀態及提交操作的非同步邊界 */
export interface SystemUiTransport<T = unknown> {
  snapshot(): Promise<SystemUiSnapshot<T>>
  submit(command: SystemUiCommand): Promise<SystemUiResult>
}

/**
 * 建立只負責顯示與轉送操作的 UI bridge；Rust 仍負責驗證命令與遊戲規則。
 * refresh 取得最新快照；提交結果為 stale 或 accepted 時會重新讀取快照，
 * transport 的拒絕與網路錯誤會原樣回傳或拋出
 */
export function createSystemUiBridge<T>(transport: SystemUiTransport<T>) {
  let current: SystemUiSnapshot<T> | undefined
  return {
    get snapshot() {
      return current
    },
    async refresh() {
      current = await transport.snapshot()
      return current
    },
    async submit(optionKey: string, action: string): Promise<SystemUiResult> {
      if (!current) current = await transport.snapshot()
      const command: SystemUiCommand = {
        contractVersion: SYSTEM_UI_CONTRACT_VERSION,
        screen: current.screen,
        revision: current.revision,
        optionKey,
        action,
      }
      const result = await transport.submit(command)
      if (result.status === 'stale' || result.status === 'accepted')
        current = await transport.snapshot()
      return result
    },
  }
}
