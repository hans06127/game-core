<script setup lang="ts">
import { systemText, type SystemLanguage } from '../system-i18n'

const props = withDefaults(defineProps<{ title: string; loading?: boolean; error?: string; disabled?: boolean; disabledReason?: string; language?: SystemLanguage }>(), { loading: false, disabled: false, language: 'zh-TW' })
const closeLabel = computed(() => systemText(props.language, 'system.action.close'))
const emptyText = computed(() => systemText(props.language, 'system.status.noContent'))
const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <section class="system-game-window" :aria-label="title" :aria-busy="loading" tabindex="-1">
    <header class="system-game-window__header">
      <h2 class="system-game-window__title">{{ title }}</h2>
      <button class="system-game-window__close" type="button" :disabled="disabled || loading" :title="disabled ? disabledReason : closeLabel" :aria-label="closeLabel" @click="emit('close')">×</button>
    </header>
    <p v-if="error" class="system-game-window__error" role="alert">{{ error }}</p>
    <ElSkeleton v-else-if="loading" :rows="3" animated />
    <div v-else class="system-game-window__body"><slot><p class="system-game-window__empty">{{ emptyText }}</p></slot></div>
    <p v-if="disabled && disabledReason" class="system-game-window__reason">{{ disabledReason }}</p>
  </section>
</template>
