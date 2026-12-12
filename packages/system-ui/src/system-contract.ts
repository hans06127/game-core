/** UI transport contracts. Rust remains the authority for every command. */
export const SYSTEM_UI_CONTRACT_VERSION = 1 as const

export interface SystemUiOption<T = unknown> {
  key: string
  label: string
  available: boolean
  disabledReason?: string
  payload?: T
}

export interface SystemUiSnapshot<T = unknown> {
  contractVersion: typeof SYSTEM_UI_CONTRACT_VERSION
  screen: string
  revision: number
  options: readonly SystemUiOption<T>[]
  loading?: boolean
  error?: string
}

export interface SystemUiCommand<T = unknown> {
  contractVersion: typeof SYSTEM_UI_CONTRACT_VERSION
  screen: string
  revision: number
  optionKey: string
  action: string
  payload?: T
}

export type SystemUiResult =
  | { status: 'accepted'; revision: number }
  | { status: 'rejected'; revision: number; reason: string }
  | { status: 'stale'; revision: number; reason: string }

export interface SystemUiTransport<T = unknown> {
  snapshot(): Promise<SystemUiSnapshot<T>>
  submit(command: SystemUiCommand): Promise<SystemUiResult>
}

/** Keeps a display-only client synced after a stale Rust revision. */
export function createSystemUiBridge<T>(transport: SystemUiTransport<T>) {
  let current: SystemUiSnapshot<T> | undefined
  return {
    get snapshot() { return current },
    async refresh() { current = await transport.snapshot(); return current },
    async submit(optionKey: string, action: string): Promise<SystemUiResult> {
      if (!current) current = await transport.snapshot()
      const command: SystemUiCommand = {
        contractVersion: SYSTEM_UI_CONTRACT_VERSION,
        screen: current.screen,
        revision: current.revision,
        optionKey,
        action
      }
      const result = await transport.submit(command)
      if (result.status === 'stale' || result.status === 'accepted') current = await transport.snapshot()
      return result
    }
  }
}
