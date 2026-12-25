import assert from 'node:assert/strict'
import test from 'node:test'
import { createSystemUiBridge, SYSTEM_UI_CONTRACT_VERSION } from '@ekd5/system-ui'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

function fakeRust() {
  let revision = 4
  let state = 'idle'
  let options = [
    { key: 'alpha', label: '甲', available: true },
    { key: 'beta', label: '乙', available: false, disabledReason: '未開放' }
  ]
  return {
    get state() { return state },
    snapshot: async () => ({ contractVersion: SYSTEM_UI_CONTRACT_VERSION, screen: 'menu', revision, options: structuredClone(options) }),
    submit: async command => {
      if (command.revision !== revision) return { status: 'stale', revision, reason: '修訂已過期' }
      const option = options.find(item => item.key === command.optionKey)
      if (command.screen !== 'menu' || command.action !== 'select' || !option?.available) return { status: 'rejected', revision, reason: '操作不可用' }
      state = option.key
      return { status: 'accepted', revision }
    },
    reorder() { options.reverse() },
    changeAvailability() { options = options.map(item => item.key === 'beta' ? { ...item, available: true } : item); revision++ }
  }
}

test('accepted, rejected, stale commands preserve Rust authority and stable keys', async () => {
  const rust = fakeRust()
  const ui = createSystemUiBridge(rust)
  const first = await ui.refresh()
  rust.reorder()
  const reordered = await rust.snapshot()
  assert.equal(reordered.revision, first.revision)
  assert.deepEqual(reordered.options.map(x => x.key), ['beta', 'alpha'])

  assert.equal((await ui.submit('alpha', 'select')).status, 'accepted')
  assert.equal(rust.state, 'alpha')
  assert.equal((await ui.submit('beta', 'select')).status, 'rejected')
  assert.equal(rust.state, 'alpha')

  rust.changeAvailability()
  const current = await rust.snapshot()
  assert.equal(current.revision, first.revision + 1)
  assert.deepEqual(current.options.map(x => x.key), ['beta', 'alpha'])
  assert.equal((await ui.submit('beta', 'select')).status, 'stale')
  assert.equal(rust.state, 'alpha')
  assert.equal(ui.snapshot.revision, current.revision)
  assert.equal((await ui.submit('beta', 'select')).status, 'accepted')
  assert.equal(rust.state, 'beta')
})

test('selectable rows can opt in to per-row marking without changing other rows', () => {
  const read = (name) => readFileSync(resolve(import.meta.dirname, `../src/components/${name}.vue`), 'utf8')
  const table = read('SystemSelectableTable'), list = read('SystemSelectableList')
  for (const source of [table, list]) assert.match(source, /rowClass\?: string/)
  assert.match(table, /:class="row\.rowClass"/)
  assert.match(table, /:name="`cell-\$\{column\.key\}`"[\s\S]*?row\.cells\[column\.key\] \?\? '—'/)
  assert.match(list, /:class="\[props\.rowClass, row\.rowClass\]"/)
  assert.match(list, /tag\?: string/)
  assert.match(list, /v-if="row\.tag"/)
})

test('shared presentation controls are publicly exported with System names', () => {
  const source = readFileSync(resolve(import.meta.dirname, '../src/index.ts'), 'utf8')
  for (const name of ['SystemModalWindow', 'SystemVitals', 'SystemLevelBadge', 'SystemSelectableList', 'SystemItemDetails', 'SystemOfficerInfoPanel', 'SystemQuantityInput', 'SystemValueComparison', 'SystemStatusBadge', 'SystemImage']) assert.match(source, new RegExp(`export \\{ default as ${name} \\}`))
})
