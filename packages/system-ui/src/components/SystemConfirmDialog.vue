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
    size?: 'small' | 'medium'
    footerOffset?: string
    fallbackFocusSelector?: string
  }>(),
  { loading: false, confirmDisabled: false, language: 'zh-TW', size: 'small' },
)
const emit = defineEmits<{ confirm: []; cancel: [] }>()
const confirmText = computed(
  () => props.confirmLabel ?? systemText(props.language, 'system.action.confirm'),
)
const cancelText = computed(
  () => props.cancelLabel ?? systemText(props.language, 'system.action.cancel'),
)
const confirming = ref(false)

/** 同一開啟週期只送出一次確認，避免連點重複提交 */
function confirm() {
  if (confirming.value || props.loading || props.confirmDisabled) return
  confirming.value = true
  emit('confirm')
}
/** 將所有關閉途徑轉成取消事件 */
function cancel() {
  if (!props.loading) emit('cancel')
}
watch(
  () => props.open,
  (open) => {
    if (!open) confirming.value = false
  },
)
watch(
  () => props.error,
  (error) => {
    if (error) confirming.value = false
  },
)
</script>

<template>
  <SystemModalWindow
    v-if="open"
    class="system-confirm-dialog"
    :class="`system-confirm-dialog--${size}`"
    :label="title"
    :size="size"
    :footer-offset="footerOffset"
    :fallback-focus-selector="fallbackFocusSelector"
    close-on-backdrop
    screen
    @close="cancel"
  >
    <SystemGameWindow
      class="system-confirm-dialog__window"
      :title="title"
      :language="language"
      :disabled="loading"
      @close="cancel"
    >
      <div class="system-confirm-dialog__layout">
        <div class="system-confirm-dialog__scroll">
          <p
            v-if="message"
            class="system-confirm-dialog__message"
          >
            {{ message }}
          </p>
          <p
            v-if="error"
            class="system-confirm-dialog__error"
            role="alert"
          >
            {{ error }}
          </p>
          <p
            v-if="confirmDisabled && disabledReason"
            class="system-confirm-dialog__reason"
          >
            {{ disabledReason }}
          </p>
          <slot />
        </div>
        <div
          v-if="$slots.summary"
          class="system-confirm-dialog__summary"
        >
          <slot name="summary" />
        </div>
        <footer class="system-confirm-dialog__actions">
          <button
            class="system-confirm-dialog__confirm"
            type="button"
            :disabled="loading || confirmDisabled || confirming"
            :title="confirmDisabled ? disabledReason : undefined"
            @click="confirm"
          >
            {{ confirmText }}
          </button>
          <button
            class="system-confirm-dialog__cancel"
            type="button"
            :disabled="loading"
            @click="cancel"
          >
            {{ cancelText }}
          </button>
        </footer>
      </div>
    </SystemGameWindow>
  </SystemModalWindow>
</template>

<style>
.system-confirm-dialog.system-modal-window {
  --system-modal-content-width: min(400px, calc(100vw - 24px));
  --system-modal-content-height: calc(100dvh - var(--system-modal-footer-offset, 0px) - 12px);
}
.system-confirm-dialog.system-modal-window--medium {
  --system-modal-content-width: min(560px, calc(100vw - 24px));
}
.system-confirm-dialog.system-modal-window--screen > .system-modal-window__content {
  overflow: hidden;
}
.system-confirm-dialog__window {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-height: var(--system-modal-content-height);
}
.system-confirm-dialog__window > .system-game-window__body {
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
  padding: 0;
}
.system-confirm-dialog__layout {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
  width: 100%;
}
.system-confirm-dialog__scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 16px;
}
.system-confirm-dialog__message {
  margin: 0;
}
.system-confirm-dialog__error,
.system-confirm-dialog__reason {
  margin: 8px 0 0;
  color: var(--system-error);
}
.system-confirm-dialog__summary {
  flex: none;
  margin: 0 16px;
  padding: 10px 0;
  border-top: 1px solid var(--system-border);
}
.system-confirm-dialog__actions {
  display: flex;
  flex: none;
  justify-content: space-between;
  gap: 12px;
  margin: 0 16px;
  padding: 12px 0;
  border-top: 1px solid var(--system-border);
}
.system-confirm-dialog__actions button {
  min-width: 96px;
  min-height: 44px;
}
</style>
