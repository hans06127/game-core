<script setup lang="ts">
import { systemText, type SystemLanguage } from '../system-i18n'

const props = withDefaults(defineProps<{ language?: SystemLanguage }>(), { language: 'zh-TW' })
</script>

<template>
  <div
    class="system-orientation-hint"
    role="status"
    aria-live="polite"
  >
    {{ systemText(props.language, 'system.orientation.landscapeHint') }}
  </div>
</template>
