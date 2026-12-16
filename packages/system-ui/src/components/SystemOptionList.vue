<script setup lang="ts">
import type { SystemUiOption } from '../system-contract'
import { systemText, type SystemLanguage } from '../system-i18n'

const props = withDefaults(
  defineProps<{
    options: readonly SystemUiOption[]
    selectedKey?: string
    loading?: boolean
    error?: string
    emptyText?: string
    cancelLabel?: string
    language?: SystemLanguage
  }>(),
  { loading: false, language: 'zh-TW' },
)
/** 取得目前元件的空資料提示 */
const emptyText = computed(
  () => props.emptyText ?? systemText(props.language, 'system.status.emptyOptions'),
)
/** 取得取消操作的無障礙名稱 */
const cancelLabel = computed(
  () => props.cancelLabel ?? systemText(props.language, 'system.action.cancel'),
)
const emit = defineEmits<{ select: [key: string]; cancel: [] }>()
/** 處理目前元件的鍵盤操作與焦點移動 */
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('cancel')
}
</script>

<template>
  <div
    class="system-option-list"
    :aria-busy="props.loading"
    @keydown="onKeydown"
  >
    <p
      v-if="props.error"
      role="alert"
    >
      {{ props.error }}
    </p>
    <ElSkeleton
      v-else-if="props.loading"
      :rows="3"
      animated
    />
    <ul
      v-else-if="props.options.length"
      class="system-option-list__items"
    >
      <li
        v-for="option in props.options"
        :key="option.key"
      >
        <button
          class="system-option-list__option"
          type="button"
          :aria-pressed="props.selectedKey === option.key"
          :disabled="!option.available"
          :title="option.available ? undefined : option.disabledReason"
          @click="emit('select', option.key)"
        >
          {{ option.label
          }}<span
            v-if="!option.available && option.disabledReason"
            class="system-option-list__reason"
            >{{ option.disabledReason }}</span
          >
        </button>
      </li>
    </ul>
    <p
      v-else
      class="system-option-list__empty"
    >
      {{ emptyText }}
    </p>
    <button
      v-if="cancelLabel !== ''"
      class="system-option-list__cancel"
      type="button"
      @click="emit('cancel')"
    >
      {{ cancelLabel }}
    </button>
  </div>
</template>
