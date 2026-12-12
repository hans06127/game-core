<script setup lang="ts">
import { ElSkeleton } from 'element-plus'
import type { SystemUiOption } from '../system-contract'

withDefaults(defineProps<{ options: readonly SystemUiOption[]; selectedKey?: string; loading?: boolean; error?: string; emptyText?: string; cancelLabel?: string }>(), { loading: false, emptyText: '沒有可選項目', cancelLabel: '取消' })
const emit = defineEmits<{ select: [key: string] ; cancel: [] }>()
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('cancel')
}
</script>

<template>
  <div class="system-option-list" :aria-busy="loading" @keydown="onKeydown">
    <p v-if="error" role="alert">{{ error }}</p>
    <ElSkeleton v-else-if="loading" :rows="3" animated />
    <ul v-else-if="options.length" class="system-option-list__items">
      <li v-for="option in options" :key="option.key">
        <button class="system-option-list__option" type="button" :aria-pressed="selectedKey === option.key" :disabled="!option.available" :title="option.available ? undefined : option.disabledReason" @click="emit('select', option.key)">
          {{ option.label }}<span v-if="!option.available && option.disabledReason" class="system-option-list__reason">{{ option.disabledReason }}</span>
        </button>
      </li>
    </ul>
    <p v-else class="system-option-list__empty">{{ emptyText }}</p>
    <button class="system-option-list__cancel" type="button" @click="emit('cancel')">{{ cancelLabel }}</button>
  </div>
</template>
