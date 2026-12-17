<script setup lang="ts">
/** 描述生命、精神或其他狀態列的顯示資料 */
export interface SystemVitalRow {
  key: string
  label: string
  value: number
  max: number
  icon?: string | null
  fallback?: string
  text?: string
  display?: 'ratio' | 'value'
}
defineProps<{ rows: readonly SystemVitalRow[] }>()
/** 將目前值換算為百分比寬度，並限制結果在 0 到 100% */
function width(value: number, max: number) {
  return `${Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100))}%`
}
</script>
<template>
  <div class="system-vitals">
    <div
      v-for="row in rows"
      :key="row.key"
      class="system-vitals__row"
      :class="`system-vitals__row--${row.key}`"
    >
      <img
        v-if="row.icon"
        :src="row.icon"
        alt=""
        aria-hidden="true"
      /><span
        v-else
        class="system-vitals__fallback"
        aria-hidden="true"
        >{{ row.fallback || row.label }}</span
      >
      <div
        class="system-vitals__meter"
        :class="`system-vitals__meter--${row.key}`"
        role="meter"
        :aria-label="row.label"
        :aria-valuenow="Math.max(0, Math.min(row.value, row.max))"
        aria-valuemin="0"
        :aria-valuemax="row.max"
      >
        <i :style="{ width: width(row.value, row.max) }" /><strong>{{
          row.text ?? (row.display === 'value' ? String(row.value) : `${row.value}/${row.max}`)
        }}</strong>
      </div>
    </div>
  </div>
</template>
<style>
.system-vitals {
  display: grid;
  gap: 3px;
  box-sizing: border-box;
  padding: 5px;
  font-variant-numeric: tabular-nums;
}
.system-vitals__row {
  display: grid;
  grid-template-columns: var(--system-vitals-icon-size, 20px) minmax(0, 1fr);
  align-items: center;
  gap: 5px;
  min-height: var(--system-vitals-row-height, 24px);
}
.system-vitals__row img,
.system-vitals__row--exp .system-vitals__fallback {
  display: grid;
  place-items: center;
  width: var(--system-vitals-icon-size, 20px);
  height: var(--system-vitals-icon-size, 20px);
  object-fit: contain;
  image-rendering: pixelated;
}
.system-vitals__fallback {
  overflow: hidden;
  font: 700 10px/1 system-ui, sans-serif;
  white-space: nowrap;
}
.system-vitals__meter {
  position: relative;
  height: var(--system-vitals-track-height, 18px);
  overflow: hidden;
  background: var(--system-vitals-track, #333);
}
.system-vitals__meter i {
  display: block;
  height: 100%;
  background: var(--system-vitals-fill, #888);
}
.system-vitals__meter strong {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: #fff;
  font:
    700 12px/1 system-ui,
    sans-serif;
  text-shadow:
    -1px -1px 1px #211c17,
    1px -1px 1px #211c17,
    -1px 1px 1px #211c17,
    1px 1px 1px #211c17;
  white-space: nowrap;
}
</style>
