<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import FeatureView from './features/FeatureView.vue';
import { composeAssetLayers, fetchVerifiedAsset, fetchVerifiedJsonAsset, loadAssetManifest, validateGameProjectDefinition,
  type AssetPackageManifest, type GameProjectDefinition, type LocatedAsset } from '@ekd5/game-core';

type JsonCatalog = unknown;
const project = ref<GameProjectDefinition | undefined>();
const catalogs = ref<Record<string, JsonCatalog>>({});
const packageManifests = ref<AssetPackageManifest[]>([]);
const loading = ref(true);
const loadError = ref('');
const activeCatalog = ref('characters');
const selectedIndex = ref(0);
const gridIndex = ref(12);
const assetsById = ref<Map<string, LocatedAsset>>(new Map());
const catalogKeys = ['characters', 'abilities', 'terrains', 'unit-frames'] as const;
const labels: Record<string, string> = { characters: '人物', abilities: '技能', terrains: '地形', 'unit-frames': '影格研究' };

function rowsOf(value: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(value)) return value.filter(row => row && typeof row === 'object') as Array<Record<string, unknown>>;
  if (!value || typeof value !== 'object') return [];
  for (const key of ['characters', 'abilities', 'terrains', 'entries', 'rows', 'items']) {
    const found = (value as Record<string, unknown>)[key];
    if (Array.isArray(found)) return found.filter(row => row && typeof row === 'object') as Array<Record<string, unknown>>;
  }
  return [];
}

const activeRows = computed(() => rowsOf(catalogs.value[activeCatalog.value]));
const selectedRow = computed(() => activeRows.value[selectedIndex.value]);
const projectReady = computed(() => Boolean(project.value && ['@ekd5/game-base-assets', '@ekd5/game-data-2010']
  .every(name => packageManifests.value.some(manifest => manifest.packageName === name))));
const statusText = computed(() => loading.value ? '載入已安裝套件…'
  : loadError.value ? '套件載入失敗'
    : projectReady.value ? 'Core 基礎與專案資料套件已載入'
      : '尚未注入專案定義');

onMounted(async () => {
  try {
    const injected = window.__EKD5_GAME_PROJECT__;
    if (!injected) {
      loadError.value = '此頁需要主專案注入遊戲定義與兩個已安裝素材套件。';
      return;
    }
    validateGameProjectDefinition(injected);
    project.value = injected;
    const manifests = await Promise.all(injected.assetPackages.map(async item => {
      const manifest = await loadAssetManifest(item.manifestUrl);
      if (manifest.packageName !== item.packageName || manifest.packageVersion !== item.packageVersion) {
        throw new Error(`套件版本不符：${item.packageName}；定義 ${item.packageVersion}，manifest ${manifest.packageVersion}`);
      }
      return manifest;
    }));
    packageManifests.value = manifests;
    const layers = manifests.map(manifest => {
      const descriptor = injected.assetPackages.find(item => item.packageName === manifest.packageName);
      if (!descriptor) throw new Error(`專案定義缺少套件 ${manifest.packageName} 的資產 URL`);
      return { kind: manifest.packageName === '@ekd5/game-base-assets' ? 'core-default' as const : 'project-base' as const,
        manifest, baseUrl: descriptor.baseUrl };
    });
    const composed = composeAssetLayers(layers);
    assetsById.value = composed.assets;
    if (composed.conflicts.length) throw new Error(`資產 ID 重複 ${composed.conflicts.map(item => item.id).join(', ')}；需明確確認優先序。`);
    const catalogPairs = await Promise.all(Object.entries(injected.catalogUrls ?? {}).map(async ([key, assetId]) => {
      if (typeof assetId !== 'string' || !assetId.trim()) throw new Error(`目錄 ${key} 缺少已登記的素材 ID`);
      return [key, await fetchVerifiedJsonAsset(assetId, composed.assets)] as const;
    }));
    catalogs.value = Object.fromEntries(catalogPairs);
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : String(error);
  } finally {
    loading.value = false;
  }
});

function resolveAsset(id: string): LocatedAsset | undefined {
  return assetsById.value.get(id);
}

async function loadAsset(id: string): Promise<Uint8Array> {
  const record = resolveAsset(id);
  if (!record) throw new Error(`找不到已確認素材 ID：${id}`);
  return fetchVerifiedAsset(record);
}

function selectCatalog(key: string) {
  activeCatalog.value = key;
  selectedIndex.value = 0;
}

function displayName(row: Record<string, unknown>, index: number): string {
  return String(row.name ?? row.label ?? row.title ?? row.id ?? `項目 ${index + 1}`);
}

function moveGrid(delta: number) {
  const next = gridIndex.value + delta;
  if (next >= 0 && next < 25) gridIndex.value = next;
}
</script>

<template>
  <main class="temp-shell">
    <header class="temp-header">
      <div class="heading-copy">
        <p class="eyebrow">Core 與專案資料套件</p>
        <h1>素材操作預覽</h1>
        <p>素材場地可檢視人物、兵種、地形、動作及音效；普通戰鬥分頁另有 10×10 可操作示範，傷害與編成採明示的網頁規則。</p>
        <a class="return-link" href="/#demo">返回解析成果展示</a>
        <p class="source-status" role="status">{{ statusText }}<template v-if="project"> · {{ project.mode === 'draft' ? '專案草稿預覽' : '套件基準' }}</template><template v-for="manifest in packageManifests" :key="manifest.packageName"> · {{ manifest.packageName }} {{ manifest.packageVersion }}</template></p>
      </div>
    </header>

    <el-alert v-if="loadError" :title="loadError" type="warning" :closable="false" show-icon />

    <FeatureView :project="project" :catalogs="catalogs" :manifests="packageManifests" :loading="loading" :error="loadError" />

    <footer class="temp-footer">
      <p>未確認的圖像、欄位關聯與語意不會用猜測值補上。圖片、音效及數值只按已安裝套件的 manifest 與已確認映射載入。</p>
    </footer>
  </main>
</template>

<style scoped>
.return-link { display: inline-block; font-size: 12px; line-height: 1.4; }
</style>
