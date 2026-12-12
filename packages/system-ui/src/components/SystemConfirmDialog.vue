<script setup lang="ts">
import { ElDialog, ElButton } from 'element-plus'

withDefaults(defineProps<{ open: boolean; title: string; message?: string; loading?: boolean; error?: string; confirmDisabled?: boolean; disabledReason?: string; confirmLabel?: string; cancelLabel?: string }>(), { loading: false, confirmDisabled: false, confirmLabel: '確認', cancelLabel: '取消' })
const emit = defineEmits<{ confirm: []; cancel: [] }>()
let opener: HTMLElement | null = null
function onOpen() { opener = document.activeElement instanceof HTMLElement ? document.activeElement : null }
function onClosed() { opener?.focus(); opener = null }
</script>

<template>
  <ElDialog :model-value="open" :title="title" class="system-confirm-dialog" width="min(90vw, 20rem)" @open="onOpen" @closed="onClosed" @close="emit('cancel')">
    <p v-if="message">{{ message }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="confirmDisabled && disabledReason">{{ disabledReason }}</p>
    <slot />
    <template #footer>
      <ElButton @click="emit('cancel')">{{ cancelLabel }}</ElButton>
      <ElButton type="primary" :loading="loading" :disabled="confirmDisabled" :title="disabledReason" @click="emit('confirm')">{{ confirmLabel }}</ElButton>
    </template>
  </ElDialog>
</template>
