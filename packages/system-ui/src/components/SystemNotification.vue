<script setup lang="ts">

withDefaults(defineProps<{ message?: string; title?: string; tone?: 'success' | 'warning' | 'info' | 'error'; loading?: boolean; error?: string; dismissible?: boolean; confirmOnly?: boolean; confirmLabel?: string; disabled?: boolean; disabledReason?: string }>(), { tone: 'info', loading: false, dismissible: true, confirmOnly: false, confirmLabel: '確認', disabled: false })
const emit = defineEmits<{ dismiss: [] }>()
</script>

<template>
  <div class="system-notification" :aria-busy="loading">
    <ElSkeleton v-if="loading" :rows="1" animated />
    <ElAlert v-else-if="error" :title="title || '錯誤'" :description="error" type="error" :closable="dismissible && !disabled && !confirmOnly" show-icon @close="emit('dismiss')" />
    <ElAlert v-else-if="message" :title="title || '通知'" :description="message" :type="tone" :closable="dismissible && !disabled && !confirmOnly" show-icon @close="emit('dismiss')" />
    <ElButton v-if="confirmOnly" class="system-notification__confirm" :disabled="disabled || loading" @click="emit('dismiss')">{{ confirmLabel }}</ElButton>
    <p v-if="!loading && !error && !message && !confirmOnly" class="system-notification__empty">沒有通知</p>
    <p v-if="disabled && disabledReason" class="system-notification__reason">{{ disabledReason }}</p>
  </div>
</template>
