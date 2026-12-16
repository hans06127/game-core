<script setup lang="ts">
withDefaults(defineProps<{ value: string | number; prefix?: string }>(), { prefix: 'Lv' })
</script>
<template>
  <span class="system-level-badge"
    ><slot>{{ prefix }} {{ value }}</slot></span
  >
</template>
<style>
.system-level-badge {
  display: inline-flex;
  align-items: center;
  flex: none;
  min-height: 22px;
  box-sizing: border-box;
  padding: 1px 7px;
  color: var(--system-level-text, #fff0c1);
  background: var(--system-level-surface, #594225);
  border: 1px solid var(--system-level-border, #a28047);
  font-size: 13px;
  font-weight: 800;
  line-height: 1.2;
  white-space: nowrap;
}
</style>
