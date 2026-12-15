<script setup lang="ts">
const props=withDefaults(defineProps<{modelValue:number;min?:number;max?:number;step?:number;label?:string;disabled?:boolean}>(),{min:1,step:1,disabled:false})
const emit=defineEmits<{ 'update:modelValue':[value:number]; change:[value:number] }>()
function set(value:number){const next=Math.max(props.min,Math.min(props.max??Number.MAX_SAFE_INTEGER,Math.trunc(value)));emit('update:modelValue',next);emit('change',next)}
</script>
<template><div class="system-quantity-input"><button type="button" :disabled="disabled||modelValue<=min" :aria-label="label?`減少${label}`:'減少數量'" @click="set(modelValue-step)">−</button><input :value="modelValue" type="number" :min="min" :max="max" :disabled="disabled" :aria-label="label||'數量'" @change="set(Number(($event.target as HTMLInputElement).value))"><button type="button" :disabled="disabled||(max!==undefined&&modelValue>=max)" :aria-label="label?`增加${label}`:'增加數量'" @click="set(modelValue+step)">＋</button></div></template>
<style>.system-quantity-input{display:inline-flex;align-items:center;gap:6px}.system-quantity-input button{min-width:36px;min-height:36px}.system-quantity-input input{width:5em;min-height:34px;text-align:center}</style>
