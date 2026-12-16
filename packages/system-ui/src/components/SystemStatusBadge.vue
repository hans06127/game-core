<script setup lang="ts">
withDefaults(
  defineProps<{
    label: string
    tone?: 'neutral' | 'positive' | 'negative' | 'warning'
    disabled?: boolean
  }>(),
  { tone: 'neutral', disabled: false },
)
</script>
<template>
  <span
    class="system-status-badge"
    :class="[`system-status-badge--${tone}`, { 'system-status-badge--disabled': disabled }]"
    ><slot>{{ label }}</slot></span
  >
</template>
<style>
.system-status-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border: 1px solid var(--system-badge-border, #888);
  border-radius: 3px;
  font-size: 0.85em;
  line-height: 1.3;
}
.system-status-badge--positive {
  color: var(--system-positive, #267744);
}
.system-status-badge--negative {
  color: var(--system-negative, #a5342d);
}
.system-status-badge--warning {
  color: var(--system-warning, #93631b);
}
.system-status-badge--disabled {
  opacity: 0.55;
}
</style>
