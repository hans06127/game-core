<script setup lang="ts">
import { computed } from 'vue'
import { systemText, type SystemLanguage } from '../system-i18n'
const props = withDefaults(
  defineProps<{
    src?: string | null
    alt?: string
    missingText?: string
    decorative?: boolean
    language?: SystemLanguage
  }>(),
  { alt: '', decorative: true, language: 'zh-TW' },
)
/** 取得圖片缺失時的替代文字 */
const missingText = computed(
  () => props.missingText ?? systemText(props.language, 'system.status.missingImage'),
)
</script>
<template>
  <img
    v-if="props.src"
    class="system-image"
    :src="props.src"
    :alt="props.decorative ? '' : props.alt"
    :aria-hidden="props.decorative ? 'true' : undefined"
  /><span
    v-else
    class="system-image__missing"
    role="img"
    :aria-label="props.decorative ? undefined : props.alt || missingText"
    >{{ missingText }}</span
  >
</template>
<style>
.system-image {
  object-fit: contain;
}
.system-image__missing {
  display: inline-grid;
  place-items: center;
  min-width: 2em;
  min-height: 2em;
  border: 1px dashed var(--system-image-border, #888);
  font-size: 0.75em;
}
</style>
