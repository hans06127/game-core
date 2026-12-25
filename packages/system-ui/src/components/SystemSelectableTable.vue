<script setup lang="ts">
import { systemText, type SystemLanguage } from '../system-i18n'

/** 定義可選取表格欄位的識別、標題及顯示設定 */
export interface SystemSelectableTableColumn {
  key: string
  label: string
}
/** 提供可選取表格列的 key、內容及可用狀態 */
export interface SystemSelectableTableRow {
  key: string | number
  label: string
  image?: string | null
  cells: Readonly<Record<string, string | number | null | undefined>>
  available?: boolean
  disabledReason?: string
  /** 只套用在這一列的 class，供主專案標示分類 */
  rowClass?: string
}
const props = withDefaults(
  defineProps<{
    columns: readonly SystemSelectableTableColumn[]
    rows: readonly SystemSelectableTableRow[]
    emptyText?: string
    language?: SystemLanguage
  }>(),
  { language: 'zh-TW' },
)
/** 取得目前元件的空資料提示 */
const emptyText = computed(
  () => props.emptyText ?? systemText(props.language, 'system.status.emptyData'),
)
const emit = defineEmits<{ select: [key: string | number] }>()
</script>
<template>
  <div
    class="system-selectable-table__scroll"
    tabindex="0"
  >
    <table class="system-selectable-table">
      <thead>
        <tr>
          <th
            v-for="column in props.columns"
            :key="column.key"
            scope="col"
          >
            {{ column.label }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="row in props.rows"
          :key="row.key"
          :class="row.rowClass"
          :tabindex="row.available === false ? -1 : 0"
          :aria-disabled="row.available === false"
          :aria-label="row.label"
          :title="row.available === false ? row.disabledReason : undefined"
          @click="row.available !== false && emit('select', row.key)"
          @keydown.enter="row.available !== false && emit('select', row.key)"
          @keydown.space.prevent="row.available !== false && emit('select', row.key)"
        >
          <td
            v-for="(column, index) in props.columns"
            :key="column.key"
          >
            <template v-if="index === 0"
              ><img
                v-if="row.image"
                :src="row.image"
                alt=""
                aria-hidden="true"
              /><strong>{{ row.label }}</strong></template
            >
            <slot
              v-else
              :name="`cell-${column.key}`"
              :row="row"
              >{{ row.cells[column.key] ?? '—' }}</slot
            >
          </td>
        </tr>
        <tr v-if="!props.rows.length">
          <td :colspan="Math.max(props.columns.length, 1)">{{ emptyText }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
<style>
.system-selectable-table__scroll {
  min-width: 0;
  overflow: auto;
}
.system-selectable-table {
  width: max-content;
  min-width: 100%;
  border-collapse: separate;
  border-spacing: 0;
}
.system-selectable-table th,
.system-selectable-table td {
  white-space: nowrap;
}
.system-selectable-table tbody tr {
  cursor: pointer;
}
.system-selectable-table tbody tr[aria-disabled='true'] {
  cursor: not-allowed;
  opacity: 0.55;
}
.system-selectable-table tbody tr:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: -2px;
}
</style>
