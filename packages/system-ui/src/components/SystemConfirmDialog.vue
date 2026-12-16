<script setup lang="ts">
import { systemText, type SystemLanguage } from '../system-i18n'

const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    message?: string
    loading?: boolean
    error?: string
    confirmDisabled?: boolean
    disabledReason?: string
    confirmLabel?: string
    cancelLabel?: string
    language?: SystemLanguage
  }>(),
  { loading: false, confirmDisabled: false, language: 'zh-TW' },
)
/** 取得確認按鈕文字 */
const confirmText = computed(
  () => props.confirmLabel ?? systemText(props.language, 'system.action.accept'),
)
/** 取得取消按鈕文字 */
const cancelText = computed(
  () => props.cancelLabel ?? systemText(props.language, 'system.action.cancel'),
)
const emit = defineEmits<{ confirm: []; cancel: [] }>()
let opener: HTMLElement | null = null
/** 記錄對話框開啟前的焦點元素，供關閉後還原 */
function onOpen() {
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
}
/** 對話框關閉後將焦點還給原觸發元素 */
function onClosed() {
  opener?.focus()
  opener = null
}
</script>

<template>
  <ElDialog
    :model-value="open"
    :title="title"
    class="system-confirm-dialog"
    width="min(90vw, 20rem)"
    @open="onOpen"
    @closed="onClosed"
    @close="emit('cancel')"
  >
    <p v-if="message">{{ message }}</p>
    <p
      v-if="error"
      role="alert"
    >
      {{ error }}
    </p>
    <p v-if="confirmDisabled && disabledReason">{{ disabledReason }}</p>
    <slot />
    <template #footer>
      <ElButton @click="emit('cancel')">{{ cancelText }}</ElButton>
      <ElButton
        type="primary"
        :loading="loading"
        :disabled="confirmDisabled"
        :title="disabledReason"
        @click="emit('confirm')"
        >{{ confirmText }}</ElButton
      >
    </template>
  </ElDialog>
</template>
