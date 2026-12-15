<script setup lang="ts">
const props=withDefaults(defineProps<{mode:'list'|'grid';label?:string}>(),{label:'顯示模式'})
const emit=defineEmits<{ 'update:mode':[mode:'list'|'grid'] }>()
</script>
<template><div class="system-view-mode-toggle" :aria-label="label"><button type="button" :aria-pressed="mode==='list'" @click="emit('update:mode','list')">列表</button><button type="button" :aria-pressed="mode==='grid'" @click="emit('update:mode','grid')">格狀</button></div></template>
<style>.system-view-mode-toggle{display:flex;align-items:center;gap:5px}.system-view-mode-toggle button{min-height:34px;padding:5px 12px;font:inherit}</style>
