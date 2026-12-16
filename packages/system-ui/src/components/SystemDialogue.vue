<script setup lang="ts">
import type { SystemUiOption } from '../system-contract'
import { systemText, type SystemLanguage } from '../system-i18n'

const props = withDefaults(defineProps<{ speaker?: string; text?: string; choices?: readonly SystemUiOption[]; loading?: boolean; error?: string; canContinue?: boolean; disabledReason?: string; showContinue?: boolean; showCancel?: boolean; language?: SystemLanguage }>(), { loading: false, canContinue: true, showContinue: true, showCancel: true, choices: () => [], language: 'zh-TW' })
const dialogueLabel = computed(() => systemText(props.language, 'system.dialogue.title'))
const emptyText = computed(() => systemText(props.language, 'system.dialogue.noText'))
const continueLabel = computed(() => systemText(props.language, 'system.action.continue'))
const cancelLabel = computed(() => systemText(props.language, 'system.action.cancel'))
const emit = defineEmits<{ select: [key: string]; continue: []; cancel: [] }>()
function onKeydown(event: KeyboardEvent) { if (event.key === 'Escape') emit('cancel') }
</script>

<template>
  <section class="system-dialogue" :aria-label="dialogueLabel" :aria-busy="props.loading" @keydown="onKeydown">
    <p v-if="props.speaker" class="system-dialogue__speaker">{{ props.speaker }}</p>
    <p v-if="props.error" role="alert">{{ props.error }}</p>
    <ElSkeleton v-else-if="props.loading" :rows="2" animated />
    <template v-else>
      <p class="system-dialogue__text">{{ props.text || emptyText }}</p>
      <div v-if="props.choices?.length" class="system-dialogue__choices">
        <button v-for="choice in props.choices" :key="choice.key" type="button" :disabled="!choice.available" :title="choice.available ? undefined : choice.disabledReason" @click="emit('select', choice.key)">{{ choice.label }}<span v-if="!choice.available && choice.disabledReason">（{{ choice.disabledReason }}）</span></button>
      </div>
      <button v-else-if="props.showContinue" type="button" :disabled="!props.canContinue" :title="props.disabledReason" @click="emit('continue')">{{ continueLabel }}</button>
    </template>
    <button v-if="props.showCancel" class="system-dialogue__cancel" type="button" @click="emit('cancel')">{{ cancelLabel }}</button>
  </section>
</template>
