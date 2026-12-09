<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { fetchVerifiedAsset, locateAsset, type AssetPackageManifest, type GameProjectDefinition } from '@ekd5/game-core';

const props = defineProps<{ path: string; alt: string; project: GameProjectDefinition | undefined; manifests: AssetPackageManifest[] }>();
const source = ref('');
const error = ref('');
let currentUrl = '';
let generation = 0;

function matchingPath(path: string): string {
  if (path.startsWith('t029:')) return path.slice('t029:'.length);
  if (path.startsWith('t020:')) return path.slice('t020:'.length);
  if (path.startsWith('images/') || path.startsWith('audio/') || path.startsWith('render-')) return path;
  if (/^ability-icon-\d{2}-32\.png$/.test(path)) return `images/abilities/${path}`;
  return path;
}

async function load() {
  const run = ++generation;
  error.value = '';
  source.value = '';
  if (currentUrl) URL.revokeObjectURL(currentUrl);
  currentUrl = '';
  if (!props.project || !props.path) return;
  const requested = matchingPath(props.path);
  const id = props.path.startsWith('t029:') ? props.path
    : props.path.startsWith('t020:') ? props.path : `t020:${requested}`;
  for (const manifest of props.manifests) {
    const descriptor = props.project.assetPackages.find(item => item.packageName === manifest.packageName);
    if (!descriptor) continue;
    const layer = manifest.packageName === '@ekd5/game-base-assets' ? 'core-default'
      : props.project.mode === 'draft' ? 'project-override' : 'project-base';
    try {
      const record = locateAsset(manifest, id, descriptor.baseUrl, layer);
      if (!record) continue;
      const bytes = await fetchVerifiedAsset(record);
      if (run !== generation) return;
      const mime = requested.endsWith('.png') ? 'image/png' : 'application/octet-stream';
      currentUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
      source.value = currentUrl;
      return;
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause);
      return;
    }
  }
  error.value = `素材未登記於已載入 manifest：${id}`;
}

watch(() => [props.path, props.manifests, props.project?.mode], load, { immediate: true });
onMounted(load);
onUnmounted(() => { ++generation; if (currentUrl) URL.revokeObjectURL(currentUrl); });
</script>

<template>
  <img v-if="source" :src="source" :alt="alt" :class="$attrs.class" loading="lazy">
  <span v-else-if="error" class="asset-error" role="status">{{ error }}</span>
  <span v-else class="asset-pending" role="status">校驗素材中…</span>
</template>

<style scoped>
.asset-error,.asset-pending { display: inline-block; color: #66717d; font-size: .78rem; overflow-wrap: anywhere; }
</style>
