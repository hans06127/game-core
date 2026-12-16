<script setup lang="ts">
import { computed } from 'vue'
import { systemText, type SystemLanguage } from '../system-i18n'
const props = withDefaults(
  defineProps<{ mode: 'list' | 'grid'; label?: string; language?: SystemLanguage }>(),
  { language: 'zh-TW' },
)
const emit = defineEmits<{ 'update:mode': [mode: 'list' | 'grid'] }>()
/** 取得目前檢視模式的標籤 */
const label = computed(() => props.label ?? systemText(props.language, 'system.label.viewMode'))
/** 取得列表模式的無障礙標籤 */
const listLabel = computed(() => systemText(props.language, 'system.label.listView'))
/** 取得格狀模式的無障礙標籤 */
const gridLabel = computed(() => systemText(props.language, 'system.action.gridView'))
</script>
<template>
  <div
    class="system-view-mode-toggle"
    :aria-label="label"
  >
    <button
      type="button"
      :aria-pressed="props.mode === 'list'"
      @click="emit('update:mode', 'list')"
    >
      {{ listLabel }}</button><button
      type="button"
      :aria-pressed="props.mode === 'grid'"
      @click="emit('update:mode', 'grid')"
    >
      {{ gridLabel }}
    </button>
  </div>
</template>
<style>
.system-view-mode-toggle {
  display: flex;
  align-items: center;
  gap: 5px;
}
.system-view-mode-toggle button {
  min-height: 34px;
  padding: 5px 12px;
  font: inherit;
}
</style>
