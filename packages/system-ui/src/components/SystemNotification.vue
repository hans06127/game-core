<script setup lang="ts">
import { systemText, type SystemLanguage } from '../system-i18n'

const props = withDefaults(
  defineProps<{
    message?: string
    title?: string
    tone?: 'success' | 'warning' | 'info' | 'error'
    loading?: boolean
    error?: string
    dismissible?: boolean
    confirmOnly?: boolean
    confirmLabel?: string
    disabled?: boolean
    disabledReason?: string
    language?: SystemLanguage
  }>(),
  {
    tone: 'info',
    loading: false,
    dismissible: true,
    confirmOnly: false,
    disabled: false,
    language: 'zh-TW',
  },
)
/** 取得確認按鈕文字 */
const confirmText = computed(
  () => props.confirmLabel ?? systemText(props.language, 'system.action.confirm'),
)
/** 依通知狀態取得預設標題 */
const defaultTitle = computed(() => systemText(props.language, 'system.notification.title'))
/** 取得錯誤通知標題 */
const errorTitle = computed(() => systemText(props.language, 'system.notification.error'))
/** 取得目前元件的空資料提示 */
const emptyText = computed(() => systemText(props.language, 'system.notification.empty'))
const emit = defineEmits<{ dismiss: [] }>()
</script>

<template>
  <div
    class="system-notification"
    :aria-busy="loading"
  >
    <ElSkeleton
      v-if="loading"
      :rows="1"
      animated
    />
    <ElAlert
      v-else-if="error"
      :title="title || errorTitle"
      :description="error"
      type="error"
      :closable="dismissible && !disabled && !confirmOnly"
      show-icon
      @close="emit('dismiss')"
    />
    <ElAlert
      v-else-if="message"
      :title="title || defaultTitle"
      :description="message"
      :type="tone"
      :closable="dismissible && !disabled && !confirmOnly"
      show-icon
      @close="emit('dismiss')"
    />
    <ElButton
      v-if="confirmOnly"
      class="system-notification__confirm"
      :disabled="disabled || loading"
      @click="emit('dismiss')"
      >{{ confirmText }}</ElButton
    >
    <p
      v-if="!loading && !error && !message && !confirmOnly"
      class="system-notification__empty"
    >
      {{ emptyText }}
    </p>
    <p
      v-if="disabled && disabledReason"
      class="system-notification__reason"
    >
      {{ disabledReason }}
    </p>
  </div>
</template>
