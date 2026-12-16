<script setup lang="ts">
withDefaults(
  defineProps<{
    label: string
    current: number
    next?: number | null
    format?: (value: number) => string
  }>(),
  { format: (value: number) => String(value) },
)
</script>
<template>
  <div class="system-value-comparison">
    <span>{{ label }}</span><span>{{ format(current) }}</span
    ><span>{{ next === null || next === undefined ? '—' : format(next) }}</span
    ><strong
      v-if="next !== null && next !== undefined"
      :class="{
        'system-value-comparison__up': next > current,
        'system-value-comparison__down': next < current,
      }"
      >{{
        next === current ? '—' : `${next > current ? '+' : ''}${format(next - current)}`
      }}</strong
    ><strong v-else>—</strong>
  </div>
</template>
<style>
.system-value-comparison {
  display: grid;
  grid-template-columns: minmax(80px, 1fr) repeat(3, minmax(48px, auto));
  gap: 8px;
  align-items: center;
}
.system-value-comparison__up {
  color: var(--system-positive, #267744);
}
.system-value-comparison__down {
  color: var(--system-negative, #a5342d);
}
</style>
