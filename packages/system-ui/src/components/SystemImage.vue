<script setup lang="ts">
withDefaults(defineProps<{src?:string|null;alt?:string;missingText?:string;decorative?:boolean}>(),{alt:'',missingText:'缺圖',decorative:true})
</script>
<template><img v-if="src" class="system-image" :src="src" :alt="decorative?'':alt" :aria-hidden="decorative?'true':undefined"><span v-else class="system-image__missing" role="img" :aria-label="decorative?undefined:(alt||missingText)">{{missingText}}</span></template>
<style>.system-image{object-fit:contain}.system-image__missing{display:inline-grid;place-items:center;min-width:2em;min-height:2em;border:1px dashed var(--system-image-border,#888);font-size:.75em}</style>
