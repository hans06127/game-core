<script setup lang="ts">
import { ElSkeleton } from 'element-plus'
import type { SystemUiOption } from '../system-contract'

withDefaults(defineProps<{ tabs: readonly SystemUiOption[]; selectedKey?: string; loading?: boolean; error?: string }>(), { loading: false })
const emit = defineEmits<{ select: [key: string] }>()
function onKeydown(event: KeyboardEvent) {
  if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return
  const buttons = Array.from((event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)'))
  if (!buttons.length) return
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length
  event.preventDefault()
  buttons[next]?.focus()
  buttons[next]?.click()
}
</script>

<template>
  <div class="system-tabs" :aria-busy="loading">
    <p v-if="error" role="alert">{{ error }}</p>
    <ElSkeleton v-else-if="loading" :rows="1" animated />
    <template v-else-if="tabs.length">
      <div class="system-tabs__list" role="tablist" @keydown="onKeydown">
        <button v-for="tab in tabs" :key="tab.key" class="system-tabs__tab" type="button" role="tab" :aria-selected="selectedKey === tab.key" :disabled="!tab.available" :title="tab.available ? undefined : tab.disabledReason" @click="emit('select', tab.key)">{{ tab.label }}<span v-if="!tab.available && tab.disabledReason" class="system-tabs__reason">（{{ tab.disabledReason }}）</span></button>
      </div>
      <div class="system-tabs__panel" role="tabpanel"><slot :selected-key="selectedKey" /></div>
    </template>
    <p v-else class="system-tabs__empty">沒有分頁</p>
  </div>
</template>
