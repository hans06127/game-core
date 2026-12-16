<script setup lang="ts">
import type { SystemUiOption } from '../src/index'

type State = 'empty' | 'loading' | 'ready' | 'disabled' | 'error'
const state = ref<State>('ready')
const selected = ref('first')
const dialog = ref(false)
const modal = ref(false)
const nestedModal = ref(false)
const quantity = ref(2)
const selectedRow = ref('a')
const demoMode = ref<'list' | 'grid'>('list')
/** 整理供示範列表使用的通用資料列 */
const genericRows = computed(() =>
  state.value === 'empty'
    ? []
    : [
        { key: 'a', label: '示例項目', note: '展示文字', count: 2 },
        { key: 'b', label: '停用項目', available: false, disabledReason: '條件未滿足' },
      ],
)
const genericColumns = [
  { key: 'kind', label: '類別' },
  { key: 'value', label: '數值' },
]
/** 整理供示範表格使用的資料列 */
const genericTableRows = computed(() =>
  state.value === 'empty'
    ? []
    : [
        { key: 'row-a', label: '可選資料', cells: { kind: '一般', value: 10 } },
        {
          key: 'row-b',
          label: '停用資料',
          cells: { kind: '限制', value: '—' },
          available: false,
          disabledReason: '示範停用原因',
        },
      ],
)
const genericItem = {
  name: '通用示例物件',
  category: '類別',
  level: 3,
  levelEffects: [
    { level: 1, effect: '基礎效果' },
    { level: 3, effect: '進階效果' },
  ],
  experience: 45,
  effects: [{ label: '效果', value: '展示用文字' }],
  groups: [{ key: 'sample', label: '適用群組', members: ['成員甲', '成員乙'] }],
  prices: [{ label: '價格', value: '100' }],
  description: '可換行\n長文字示例',
}
const notice = ref(true)
/** 整理示範頁籤及選取狀態 */
const tabs = computed<readonly SystemUiOption[]>(() =>
  state.value === 'empty'
    ? []
    : [
        {
          key: 'first',
          label: '第一頁',
          available: state.value !== 'disabled',
          disabledReason: '此頁目前不可選',
        },
        { key: 'second', label: '第二頁', available: true },
      ],
)
/** 將目前資料轉為元件可呈現的選項 */
const options = computed<readonly SystemUiOption[]>(() =>
  state.value === 'empty'
    ? []
    : [
        {
          key: 'first',
          label: '第一項',
          available: state.value !== 'disabled',
          disabledReason: '條件尚未滿足',
        },
        { key: 'second', label: '第二項', available: true },
      ],
)
/** 取得載入中狀態的顯示內容 */
const loading = computed(() => state.value === 'loading')
/** 取得錯誤狀態的顯示內容 */
const error = computed(() => (state.value === 'error' ? '示範錯誤資料' : undefined))
</script>

<template>
  <main class="system-demo-shell">
    <header class="system-demo-header">
      <h1>共用介面元件</h1>
      <nav aria-label="示範選單"><span>檔案</span><span>功能</span><span>情報</span></nav>
    </header>
    <section class="system-demo-example">
      <h2>已實作樣式 · 武將情報</h2>
      <p>樣式依遊戲中的視窗、分頁與數值條整理；數值為示範資料。</p>
      <SystemOfficerSample
        name="武將"
        :level="5"
        :hp="120"
        :mp="30"
        :stats="[
          { label: '攻擊力', value: 75 },
          { label: '精神力', value: 57 },
          { label: '防禦力', value: 67 },
          { label: '爆發力', value: 47 },
          { label: '士氣', value: 59 },
        ]"
      />
    </section>
    <div class="system-demo-controls">
      <label
        >元件狀態
        <select v-model="state">
          <option value="empty">空</option>
          <option value="loading">載入</option>
          <option value="ready">可用</option>
          <option value="disabled">停用</option>
          <option value="error">錯誤</option>
        </select></label
      ><span>隔離示範 · 非遊戲資料</span>
    </div>
    <div class="system-demo-grid">
      <SystemGameWindow
        title="共用視窗"
        :loading="loading"
        :error="error"
        :disabled="state === 'disabled'"
        disabled-reason="目前不可關閉"
        @close="notice = false"
        ><p v-if="state === 'empty'">沒有內容</p>
        <template v-else>可由主專案 slot 放入內容。</template></SystemGameWindow
      >
      <SystemTabs
        :tabs="tabs"
        :selected-key="selected"
        :loading="loading"
        :error="error"
        @select="selected = $event"
        >目前：{{ selected }}</SystemTabs
      >
      <SystemOptionList
        :options="options"
        :selected-key="selected"
        :loading="loading"
        :error="error"
        @select="selected = $event"
        @cancel="selected = ''"
      />
      <div>
        <button
          type="button"
          @click="dialog = true"
        >
          開啟確認框</button
        ><SystemConfirmDialog
          :open="dialog"
          title="確認操作"
          message="是否繼續？"
          :loading="loading"
          :error="error"
          :confirm-disabled="state === 'disabled'"
          disabled-reason="目前不可確認"
          @confirm="dialog = false"
          @cancel="dialog = false"
        />
      </div>
      <div class="system-demo-meters">
        <SystemValueBar
          label="HP"
          :value="70"
          :max="100"
          :loading="loading"
          :error="error"
          :disabled="state === 'disabled'"
          disabled-reason="目前不可變更"
          style="--system-bar-fill: #20cf3c"
        />
        <SystemValueBar
          label="MP"
          :value="40"
          :max="70"
          :loading="loading"
          :error="error"
          :disabled="state === 'disabled'"
          disabled-reason="目前不可變更"
          style="--system-bar-fill: #f4d900"
        />
      </div>
      <SystemNotification
        v-if="notice"
        title="通知"
        :message="state === 'empty' ? '' : '操作完成'"
        :loading="loading"
        :error="error"
        :disabled="state === 'disabled'"
        disabled-reason="目前不可關閉"
        @dismiss="notice = false"
      />
      <SystemDialogue
        speaker="角色"
        :text="state === 'empty' ? '' : '請選擇下一步。'"
        :choices="options"
        :loading="loading"
        :error="error"
        :can-continue="state !== 'disabled'"
        disabled-reason="目前不可繼續"
        @select="selected = $event"
        @cancel="selected = ''"
      />
      <div>
        <button
          type="button"
          @click="modal = true"
        >
          開啟共用模態窗</button
        ><SystemModalWindow
          v-if="modal"
          label="中性模態示例"
          size="small"
          @close="modal = false"
          ><p>通用 slot 內容</p>
          <button
            type="button"
            @click="nestedModal = true"
          >
            開啟巢狀視窗</button
          ><button
            type="button"
            @click="modal = false"
          >
            關閉</button
          ><SystemModalWindow
            v-if="nestedModal"
            label="巢狀視窗示例"
            size="small"
            @close="nestedModal = false"
            ><p>巢狀 dialog 焦點返回示例</p>
            <button
              type="button"
              @click="nestedModal = false"
            >
              關閉巢狀視窗
            </button></SystemModalWindow
          ></SystemModalWindow
        >
      </div>
      <SystemItemDetails
        :item="genericItem"
        title="物品詳情示例"
        @close="notice = false"
      />
      <SystemOfficerInfoPanel
        title="武將面板容器示例"
        @close="notice = false"
        ><p>資料由消費端 slot 提供。</p>
        <SystemTabs
          :tabs="tabs"
          :selected-key="selected"
          @select="selected = $event"
      /></SystemOfficerInfoPanel>
      <SystemSelectableList
        :rows="genericRows"
        label="通用清單"
        @select="selectedRow = String($event)"
        @close="selectedRow = 'a'"
      />
      <SystemSelectableTable
        :columns="genericColumns"
        :rows="genericTableRows"
        @select="selectedRow = String($event)"
      />
      <SystemViewModeToggle v-model:mode="demoMode" />
      <SystemQuantityInput
        v-model="quantity"
        :min="1"
        :max="8"
        label="示例數量"
      />
      <SystemValueComparison
        label="示例能力"
        :current="12"
        :next="15"
      />
      <SystemStatusBadge
        label="可用"
        tone="positive"
      /><SystemImage
        alt="示例圖片"
        :decorative="false"
      />
    </div>
  </main>
</template>

<style>
body {
  margin: 0;
  background: #a8aaa2;
  color: #171717;
  font:
    14px/1.45 SimSun,
    PMingLiU,
    'Microsoft JhengHei',
    sans-serif;
}
.system-demo-shell {
  max-width: 1040px;
  min-height: 100vh;
  box-sizing: border-box;
  margin: auto;
  background: #d4d5cf;
  border-inline: 1px solid #777;
  box-shadow: 0 0 0 2px #ecece8;
}
.system-demo-header {
  background: #f9f9f6;
  border-bottom: 1px solid #777;
}
.system-demo-header h1 {
  margin: 0;
  padding: 7px 12px 5px;
  font-size: 15px;
  font-weight: 600;
}
.system-demo-header nav {
  display: flex;
  gap: 24px;
  padding: 3px 12px;
  border-top: 1px solid #deded9;
}
.system-demo-controls {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-bottom: 1px solid #aaa;
  background: #e7e8e2;
}
.system-demo-controls select {
  min-height: 40px;
  padding: 4px 8px;
  background: #fff;
  color: #171717;
  border: 1px solid #888;
  border-radius: 0;
  font: inherit;
}
.system-demo-controls span {
  color: #575752;
}
.system-demo-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 310px), 1fr));
  align-items: start;
  gap: 14px;
  padding: 18px 14px;
}
.system-demo-example {
  padding: 16px;
  background: #c4c5bb;
}
.system-demo-example h2 {
  margin: 0;
  font-size: 17px;
}
.system-demo-grid > div > button {
  min-height: 44px;
  padding: 6px 14px;
  border: 1px solid #999;
  border-radius: 0;
  background: linear-gradient(#fff, #eeede8);
  font: inherit;
}
.system-demo-meters {
  display: grid;
  gap: 14px;
  padding: 12px;
  background: #fbfaf6;
  border: 1px solid #999;
  box-shadow: 1px 1px #686868;
}
@media (max-width: 420px) {
  .system-demo-controls {
    flex-wrap: wrap;
  }
  .system-demo-grid {
    padding: 12px;
  }
}
</style>
