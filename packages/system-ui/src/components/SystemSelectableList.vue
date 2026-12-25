<script setup lang="ts">
import { systemText, type SystemLanguage } from '../system-i18n'

/** 定義列表或格狀模式共用的選項顯示資料 */
export interface SystemSelectableRow {
  key: string | number
  label: string
  note?: string
  image?: string | null
  fallbackText?: string
  count?: number
  available?: boolean
  disabledReason?: string
  /** 只套用在這一項的 class，供主專案標示分類 */
  rowClass?: string
  /** 顯示在項目上的分類文字 */
  tag?: string
}
const props = withDefaults(
  defineProps<{
    rows: readonly SystemSelectableRow[]
    label?: string
    closeLabel?: string
    initialMode?: 'list' | 'grid'
    mode?: 'list' | 'grid'
    gridColumns?: number
    readonly?: boolean
    detailOnly?: boolean
    gridOnly?: boolean
    emptyText?: string
    rowsClass?: string
    rowClass?: string
    missingImageClass?: string
    language?: SystemLanguage
  }>(),
  { initialMode: 'list', readonly: false, detailOnly: false, gridOnly: false, language: 'zh-TW' },
)
const emit = defineEmits<{
  select: [key: string | number]
  close: []
  'update:mode': [mode: 'list' | 'grid']
}>()
const internalMode = ref<'list' | 'grid'>(props.initialMode)
/** 合併受控與內部的檢視模式 */
const mode = computed({
  get: () => props.mode ?? internalMode.value,
  set: (value: 'list' | 'grid') => {
    internalMode.value = value
    emit('update:mode', value)
  },
})
/** 取得列表空資料提示，並採用共用預設值 */
const defaultEmptyText = computed(
  () => props.emptyText ?? systemText(props.language, 'system.status.emptyItems'),
)
/** 取得關閉操作標籤，並採用共用預設值 */
const defaultCloseLabel = computed(
  () => props.closeLabel ?? systemText(props.language, 'system.action.close'),
)
/** 取得列表模式的無障礙標籤 */
const listLabel = computed(() => systemText(props.language, 'system.label.listView'))
/** 取得格狀模式的無障礙標籤 */
const gridLabel = computed(() => systemText(props.language, 'system.action.gridView'))
/** 取得缺失圖片的替代文字 */
const missingImageLabel = computed(() => systemText(props.language, 'system.status.missingImage'))
</script>
<template>
  <section class="system-selectable-list">
    <div
      v-if="!props.gridOnly"
      class="system-selectable-list__toolbar"
    >
      <span>{{ props.label }}</span>
      <div>
        <button
          type="button"
          :aria-pressed="mode === 'list'"
          @click="mode = 'list'"
        >
          {{ listLabel }}
        </button>
        <button
          type="button"
          :aria-pressed="mode === 'grid'"
          @click="mode = 'grid'"
        >
          {{ gridLabel }}
        </button>
      </div>
    </div>
    <div
      class="system-selectable-list__rows"
      :class="[
        `system-selectable-list__rows--${mode}`,
        {
          'system-selectable-list__rows--six': props.gridColumns === 6 && mode === 'grid',
          [props.rowsClass || '']: !!props.rowsClass,
        },
      ]"
    >
      <button
        v-for="row in props.rows"
        :key="row.key"
        type="button"
        class="system-selectable-list__row"
        :class="[props.rowClass, row.rowClass]"
        :disabled="row.available === false || (props.readonly && !props.detailOnly)"
        :title="row.available === false ? row.disabledReason : undefined"
        @click="emit('select', row.key)"
      >
        <span
          v-if="row.tag"
          class="system-selectable-list__tag"
          >{{ row.tag }}</span
        >
        <img
          v-if="row.image"
          :src="row.image"
          alt=""
          aria-hidden="true"
        />
        <span
          v-else
          class="system-selectable-list__missing"
          :class="props.missingImageClass"
          aria-hidden="true"
          >{{ row.fallbackText || missingImageLabel }}</span
        >
        <span class="system-selectable-list__copy"
          ><strong>{{ row.label }}</strong
          ><small v-if="row.note">{{ row.note }}</small></span
        >
        <span
          v-if="row.count !== undefined"
          class="system-selectable-list__count"
          >×{{ row.count }}</span
        >
      </button>
      <p
        v-if="!props.rows.length"
        class="system-selectable-list__empty"
      >
        {{ defaultEmptyText }}
      </p>
    </div>
    <button
      v-if="props.closeLabel !== ''"
      type="button"
      class="system-selectable-list__close"
      @click="emit('close')"
    >
      {{ defaultCloseLabel }}
    </button>
  </section>
</template>
<style>
.system-selectable-list {
  min-width: 260px;
  padding: 10px;
}
.system-selectable-list__toolbar,
.system-selectable-list__toolbar > div {
  display: flex;
  align-items: center;
  gap: 5px;
}
.system-selectable-list__toolbar {
  justify-content: space-between;
  margin-bottom: 9px;
}
.system-selectable-list__toolbar button {
  min-height: 34px;
  padding: 5px 12px;
  font: inherit;
}
.system-selectable-list__rows {
  display: grid;
  align-content: start;
  gap: 6px;
  min-height: 100px;
  max-height: min(60vh, 500px);
  overflow: auto;
}
.system-selectable-list__rows--grid {
  grid-template-columns: repeat(auto-fill, minmax(104px, 112px));
}
.system-selectable-list__rows--six {
  grid-template-columns: repeat(6, minmax(72px, 1fr));
  min-width: 540px;
}
.system-selectable-list__row {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  min-height: 50px;
  padding: 7px;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.system-selectable-list__row img,
.system-selectable-list__missing {
  flex: none;
  width: 34px;
  height: 34px;
  object-fit: contain;
  image-rendering: pixelated;
}
.system-selectable-list__tag {
  flex: none;
  white-space: nowrap;
}
.system-selectable-list__copy {
  display: grid;
  gap: 2px;
  min-width: 0;
}
.system-selectable-list__count {
  margin-left: auto;
  white-space: nowrap;
}
.system-selectable-list__empty {
  margin: 8px;
}
.system-selectable-list__close {
  display: block;
  min-height: 36px;
  margin: 10px 0 0 auto;
}
@media (max-width: 600px) {
  .system-selectable-list__rows--six {
    grid-template-columns: repeat(3, minmax(72px, 1fr));
    min-width: 0;
  }
}
</style>
