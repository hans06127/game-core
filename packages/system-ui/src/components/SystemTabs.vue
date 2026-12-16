<script setup lang="ts">
import type { SystemUiOption } from '../system-contract'
import { systemText, type SystemLanguage } from '../system-i18n'

const props = withDefaults(
  defineProps<{
    tabs: readonly SystemUiOption[]
    selectedKey?: string
    loading?: boolean
    error?: string
    language?: SystemLanguage
  }>(),
  { loading: false, language: 'zh-TW' },
)
const emit = defineEmits<{ select: [key: string] }>()
/** 取得目前元件的空資料提示 */
const emptyText = computed(() => systemText(props.language, 'system.status.emptyTabs'))
/** 處理目前元件的鍵盤操作與焦點移動 */
function onKeydown(event: KeyboardEvent) {
  if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return
  const buttons = Array.from(
    (event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>(
      '[role="tab"]:not(:disabled)',
    ),
  )
  if (!buttons.length) return
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
  const next =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? buttons.length - 1
        : (index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length
  event.preventDefault()
  buttons[next]?.focus()
  buttons[next]?.click()
}
</script>

<template>
  <div
    class="system-tabs"
    :aria-busy="props.loading"
  >
    <p
      v-if="props.error"
      role="alert"
    >
      {{ props.error }}
    </p>
    <ElSkeleton
      v-else-if="props.loading"
      :rows="1"
      animated
    />
    <template v-else-if="props.tabs.length">
      <div
        class="system-tabs__list"
        role="tablist"
        @keydown="onKeydown"
      >
        <button
          v-for="tab in props.tabs"
          :key="tab.key"
          class="system-tabs__tab"
          type="button"
          role="tab"
          :aria-selected="props.selectedKey === tab.key"
          :disabled="!tab.available"
          :title="tab.available ? undefined : tab.disabledReason"
          @click="emit('select', tab.key)"
        >
          {{ tab.label
          }}<span
            v-if="!tab.available && tab.disabledReason"
            class="system-tabs__reason"
            >（{{ tab.disabledReason }}）</span
          >
        </button>
      </div>
      <div
        class="system-tabs__panel"
        role="tabpanel"
      >
        <slot :selected-key="props.selectedKey" />
      </div>
    </template>
    <p
      v-else
      class="system-tabs__empty"
    >
      {{ emptyText }}
    </p>
  </div>
</template>
