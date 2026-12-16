<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    label: string
    value?: number
    max?: number
    loading?: boolean
    error?: string
    disabled?: boolean
    disabledReason?: string
  }>(),
  { value: 0, max: 100, loading: false, disabled: false },
)
/** 將目前數值限制並換算為百分比 */
const percentage = computed(() =>
  props.max > 0 ? Math.max(0, Math.min(100, Math.round((props.value / props.max) * 100))) : 0,
)
</script>

<template>
  <div
    class="system-value-bar"
    :aria-label="label"
    :aria-busy="loading"
  >
    <span class="system-value-bar__label">{{ label }}</span>
    <p
      v-if="error"
      role="alert"
    >
      {{ error }}
    </p>
    <ElSkeleton
      v-else-if="loading"
      :rows="1"
      animated
    />
    <div
      v-else
      class="system-value-bar__meter"
    >
      <ElProgress
        :percentage="percentage"
        :stroke-width="16"
        :show-text="false"
        :aria-valuenow="value"
        :aria-valuemax="max"
      />
      <span class="system-value-bar__value">{{ value }}/{{ max }}</span>
    </div>
    <span
      v-if="disabled && disabledReason"
      class="system-value-bar__reason"
      >{{ disabledReason }}</span
    >
  </div>
</template>
