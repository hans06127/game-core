<script setup lang="ts">
export interface SystemSelectableTableColumn { key: string; label: string }
export interface SystemSelectableTableRow { key: string | number; label: string; image?: string | null; cells: Readonly<Record<string, string | number | null | undefined>>; available?: boolean; disabledReason?: string }
withDefaults(defineProps<{ columns: readonly SystemSelectableTableColumn[]; rows: readonly SystemSelectableTableRow[]; emptyText?: string }>(), { emptyText: '沒有資料' })
const emit = defineEmits<{ select: [key: string | number] }>()
</script>
<template>
  <div class="system-selectable-table__scroll" tabindex="0">
    <table class="system-selectable-table">
      <thead><tr><th v-for="column in columns" :key="column.key" scope="col">{{ column.label }}</th></tr></thead>
      <tbody>
        <tr v-for="row in rows" :key="row.key" :tabindex="row.available === false ? -1 : 0" :aria-disabled="row.available === false" :aria-label="row.label" :title="row.available === false ? row.disabledReason : undefined" @click="row.available !== false && emit('select', row.key)" @keydown.enter="row.available !== false && emit('select', row.key)" @keydown.space.prevent="row.available !== false && emit('select', row.key)">
          <td v-for="(column, index) in columns" :key="column.key">
            <template v-if="index === 0"><img v-if="row.image" :src="row.image" alt="" aria-hidden="true"><strong>{{ row.label }}</strong></template>
            <template v-else>{{ row.cells[column.key] ?? '—' }}</template>
          </td>
        </tr>
        <tr v-if="!rows.length"><td :colspan="Math.max(columns.length, 1)">{{ emptyText }}</td></tr>
      </tbody>
    </table>
  </div>
</template>
<style>
.system-selectable-table__scroll { min-width: 0; overflow: auto; }
.system-selectable-table { width: max-content; min-width: 100%; border-collapse: separate; border-spacing: 0; }
.system-selectable-table th,.system-selectable-table td { white-space: nowrap; }
.system-selectable-table tbody tr { cursor: pointer; }
.system-selectable-table tbody tr[aria-disabled="true"] { cursor: not-allowed; opacity: .55; }
.system-selectable-table tbody tr:focus-visible { outline: 2px solid currentColor; outline-offset: -2px; }
</style>
