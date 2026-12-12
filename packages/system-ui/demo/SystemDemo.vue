<script setup lang="ts">
import { computed, ref } from 'vue'
import { SystemGameWindow, SystemTabs, SystemOptionList, SystemConfirmDialog, SystemValueBar, SystemNotification, SystemDialogue } from '../src/index'
import type { SystemUiOption } from '../src/index'
import SystemOfficerSample from './SystemOfficerSample.vue'

type State = 'empty' | 'loading' | 'ready' | 'disabled' | 'error'
const state = ref<State>('ready')
const selected = ref('first')
const dialog = ref(false)
const notice = ref(true)
const tabs = computed<readonly SystemUiOption[]>(() => state.value === 'empty' ? [] : [
  { key: 'first', label: '第一頁', available: state.value !== 'disabled', disabledReason: '此頁目前不可選' },
  { key: 'second', label: '第二頁', available: true }
])
const options = computed<readonly SystemUiOption[]>(() => state.value === 'empty' ? [] : [
  { key: 'first', label: '第一項', available: state.value !== 'disabled', disabledReason: '條件尚未滿足' },
  { key: 'second', label: '第二項', available: true }
])
const loading = computed(() => state.value === 'loading')
const error = computed(() => state.value === 'error' ? '示範錯誤資料' : undefined)
</script>

<template>
  <main class="system-demo-shell">
    <header class="system-demo-header">
      <h1>共用介面元件</h1>
      <nav aria-label="示範選單"><span>檔案</span><span>功能</span><span>情報</span></nav>
    </header>
    <section class="system-demo-example"><h2>已實作樣式 · 武將情報</h2><p>樣式依遊戲中的視窗、分頁與數值條整理；數值為示範資料。</p><SystemOfficerSample name="武將" :level="5" :hp="120" :mp="30" :stats="[{label:'攻擊力',value:75},{label:'精神力',value:57},{label:'防禦力',value:67},{label:'爆發力',value:47},{label:'士氣',value:59}]" /></section>
    <div class="system-demo-controls"><label>元件狀態 <select v-model="state"><option value="empty">空</option><option value="loading">載入</option><option value="ready">可用</option><option value="disabled">停用</option><option value="error">錯誤</option></select></label><span>隔離示範 · 非遊戲資料</span></div>
    <div class="system-demo-grid">
      <SystemGameWindow title="共用視窗" :loading="loading" :error="error" :disabled="state === 'disabled'" disabled-reason="目前不可關閉" @close="notice = false"><p v-if="state === 'empty'">沒有內容</p><template v-else>可由主專案 slot 放入內容。</template></SystemGameWindow>
      <SystemTabs :tabs="tabs" :selected-key="selected" :loading="loading" :error="error" @select="selected = $event">目前：{{ selected }}</SystemTabs>
      <SystemOptionList :options="options" :selected-key="selected" :loading="loading" :error="error" @select="selected = $event" @cancel="selected = ''" />
      <div><button type="button" @click="dialog = true">開啟確認框</button><SystemConfirmDialog :open="dialog" title="確認操作" message="是否繼續？" :loading="loading" :error="error" :confirm-disabled="state === 'disabled'" disabled-reason="目前不可確認" @confirm="dialog = false" @cancel="dialog = false" /></div>
      <div class="system-demo-meters">
        <SystemValueBar label="HP" :value="70" :max="100" :loading="loading" :error="error" :disabled="state === 'disabled'" disabled-reason="目前不可變更" style="--system-bar-fill:#20cf3c" />
        <SystemValueBar label="MP" :value="40" :max="70" :loading="loading" :error="error" :disabled="state === 'disabled'" disabled-reason="目前不可變更" style="--system-bar-fill:#f4d900" />
      </div>
      <SystemNotification v-if="notice" title="通知" :message="state === 'empty' ? '' : '操作完成'" :loading="loading" :error="error" :disabled="state === 'disabled'" disabled-reason="目前不可關閉" @dismiss="notice = false" />
      <SystemDialogue speaker="角色" :text="state === 'empty' ? '' : '請選擇下一步。'" :choices="options" :loading="loading" :error="error" :can-continue="state !== 'disabled'" disabled-reason="目前不可繼續" @select="selected = $event" @cancel="selected = ''" />
    </div>
  </main>
</template>

<style>
body { margin: 0; background: #a8aaa2; color: #171717; font: 14px/1.45 SimSun, PMingLiU, 'Microsoft JhengHei', sans-serif; }
.system-demo-shell { max-width: 1040px; min-height: 100vh; box-sizing: border-box; margin: auto; background: #d4d5cf; border-inline: 1px solid #777; box-shadow: 0 0 0 2px #ecece8; }
.system-demo-header { background: #f9f9f6; border-bottom: 1px solid #777; }
.system-demo-header h1 { margin: 0; padding: 7px 12px 5px; font-size: 15px; font-weight: 600; }
.system-demo-header nav { display: flex; gap: 24px; padding: 3px 12px; border-top: 1px solid #deded9; }
.system-demo-controls { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 14px; border-bottom: 1px solid #aaa; background: #e7e8e2; }
.system-demo-controls select { min-height: 40px; padding: 4px 8px; background: #fff; color: #171717; border: 1px solid #888; border-radius: 0; font: inherit; }
.system-demo-controls span { color: #575752; }
.system-demo-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 310px), 1fr)); align-items: start; gap: 14px; padding: 18px 14px; }
.system-demo-example { padding: 16px; background: #c4c5bb; }
.system-demo-example h2 { margin: 0; font-size: 17px; }
.system-demo-grid > div > button { min-height: 44px; padding: 6px 14px; border: 1px solid #999; border-radius: 0; background: linear-gradient(#fff, #eeede8); font: inherit; }
.system-demo-meters { display: grid; gap: 14px; padding: 12px; background: #fbfaf6; border: 1px solid #999; box-shadow: 1px 1px #686868; }
@media (max-width: 420px) { .system-demo-controls { flex-wrap: wrap; } .system-demo-grid { padding: 12px; } }
</style>
