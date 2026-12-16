<script setup lang="ts">
import { computed } from 'vue'
import { systemText, type SystemLanguage } from '../system-i18n'
const props=withDefaults(defineProps<{modelValue:number;min?:number;max?:number;step?:number;label?:string;disabled?:boolean;language?:SystemLanguage}>(),{min:1,step:1,disabled:false,language:'zh-TW'})
const emit=defineEmits<{ 'update:modelValue':[value:number]; change:[value:number] }>()
function set(value:number){const next=Math.max(props.min,Math.min(props.max??Number.MAX_SAFE_INTEGER,Math.trunc(value)));emit('update:modelValue',next);emit('change',next)}
const inputLabel=computed(()=>props.label||systemText(props.language,'system.label.quantity'))
const decreaseLabel=computed(()=>systemText(props.language,'system.accessibility.decreaseQuantity').replace('{label}',inputLabel.value))
const increaseLabel=computed(()=>systemText(props.language,'system.accessibility.increaseQuantity').replace('{label}',inputLabel.value))
</script>
<template><div class="system-quantity-input"><button type="button" :disabled="props.disabled||props.modelValue<=props.min" :aria-label="decreaseLabel" @click="set(props.modelValue-(props.step||1))">−</button><input :value="props.modelValue" type="number" :min="props.min" :max="props.max" :disabled="props.disabled" :aria-label="inputLabel" @change="set(Number(($event.target as HTMLInputElement).value))"><button type="button" :disabled="props.disabled||(props.max!==undefined&&props.modelValue>=props.max)" :aria-label="increaseLabel" @click="set(props.modelValue+(props.step||1))">＋</button></div></template>
<style>.system-quantity-input{display:inline-flex;align-items:center;gap:6px}.system-quantity-input button{min-width:36px;min-height:36px}.system-quantity-input input{width:5em;min-height:34px;text-align:center}</style>
