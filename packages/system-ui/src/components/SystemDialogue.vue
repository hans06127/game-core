<script setup lang="ts">
import { ElSkeleton } from 'element-plus'
import type { SystemUiOption } from '../system-contract'

withDefaults(defineProps<{ speaker?: string; text?: string; choices?: readonly SystemUiOption[]; loading?: boolean; error?: string; canContinue?: boolean; disabledReason?: string; showContinue?: boolean; showCancel?: boolean }>(), { loading: false, canContinue: true, showContinue: true, showCancel: true, choices: () => [] })
const emit = defineEmits<{ select: [key: string]; continue: []; cancel: [] }>()
function onKeydown(event: KeyboardEvent) { if (event.key === 'Escape') emit('cancel') }
</script>

<template>
  <section class="system-dialogue" aria-label="對話" :aria-busy="loading" @keydown="onKeydown">
    <p v-if="speaker" class="system-dialogue__speaker">{{ speaker }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <ElSkeleton v-else-if="loading" :rows="2" animated />
    <template v-else>
      <p class="system-dialogue__text">{{ text || '沒有對話' }}</p>
      <div v-if="choices.length" class="system-dialogue__choices">
        <button v-for="choice in choices" :key="choice.key" type="button" :disabled="!choice.available" :title="choice.available ? undefined : choice.disabledReason" @click="emit('select', choice.key)">{{ choice.label }}<span v-if="!choice.available && choice.disabledReason">（{{ choice.disabledReason }}）</span></button>
      </div>
      <button v-else-if="showContinue" type="button" :disabled="!canContinue" :title="disabledReason" @click="emit('continue')">繼續</button>
    </template>
    <button v-if="showCancel" class="system-dialogue__cancel" type="button" @click="emit('cancel')">取消</button>
  </section>
</template>
