<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { AssetPackageManifest, GameProjectDefinition } from '@ekd5/game-core';
import VerifiedAssetImage from './VerifiedAssetImage.vue';
import { counterTitle, movementPresentation, percentPresentation, suitabilityTitle, validateCombatTables } from './combat-tables-model.mjs';

type Row = Record<string, any>;
const props = defineProps<{ catalogs: Record<string, unknown>; manifests?: AssetPackageManifest[]; project?: GameProjectDefinition }>();
const emit = defineEmits<{ (event: 'select-ability', abilityId: number): void }>();
const data = computed<Row | undefined>(() => props.catalogs['combat-tables'] as Row | undefined);
const classes = computed<Row[]>(() => data.value?.classes ?? []);
const terrainId = ref(-1); const classId = ref(0); const search = ref('');
const view = ref<'terrain' | 'movement' | 'counter' | 'skills'>('terrain');
const onlySelected = ref(false);
const activeRows = computed(() => classes.value.filter(row => (!onlySelected.value || row.classId === classId.value)
  && (!search.value.trim() || String(row.name ?? '').toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase()))));
const cols = computed(() => view.value === 'terrain' || view.value === 'movement'
  ? (data.value?.terrains ?? []).filter((row: Row) => terrainId.value < 0 || row.terrainId === terrainId.value)
  : classes.value);
const limitations = computed(() => view.value === 'movement'
  ? '基本移動力與每格消耗分開列出；基準每格 1 點中性，額外消耗紅色，不可通行為 X。裝備／事件例外及混合地圖可達範圍另計。'
  : data.value?.limitations?.[view.value === 'terrain' ? 'suitability' : view.value === 'counter' ? 'counters' : 'learning'] ?? '來源限制資料未載入。');

function cellFor(row: Row, column: Row): Row | undefined {
  return view.value === 'terrain' || view.value === 'movement'
    ? data.value?.suitability?.[row.classId]?.cells?.[column.terrainId]
    : data.value?.counters?.[row.classId]?.cells?.[column.classId];
}
function valueText(row: Row, column: Row): { text: string; tone: string; title: string } {
  const cell = cellFor(row, column);
  if (!cell) return { text: '未確認', tone: 'unknown', title: '沒有經確認的表格列。' };
  if (view.value === 'movement') {
    const movement = movementPresentation(cell.movementRaw);
    return { ...movement, title: `${row.name}／${column.name}：${movement.text}` };
  }
  const percent = percentPresentation(cell.percent);
  if (view.value === 'terrain') return { ...percent, text: `${percent.text}${cell.passable === false ? ' ×' : ''}`,
    title: suitabilityTitle(row.name, column.name, cell) };
  return { ...percent, title: counterTitle(row.name, column.name, cell.percent,
    data.value?.counters?.[column.classId]?.cells?.[row.classId]?.percent) };
}
function skillsFor(row: Row): Row[] { return data.value?.learning?.[row.classId]?.skills ?? []; }
function selectView(next: 'terrain' | 'movement' | 'counter' | 'skills') {
  view.value = next;
  onlySelected.value = next === 'skills';
}
function validate() {
  const d = data.value;
  if (!d) return '資料載入中…';
  try { validateCombatTables(d); return ''; }
  catch (error) { return error instanceof Error ? `${error.message}，未顯示矩陣。` : '兵種表資料無效，未顯示矩陣。'; }
}
const validation = computed(validate);
watch(classes, rows => { if (rows.length && !rows.some(row => row.classId === classId.value)) classId.value = rows[0].classId; }, { immediate: true });
</script>

<template>
  <section class="feature-panel combat-panel" aria-labelledby="combat-heading">
    <div class="feature-heading"><h2 id="combat-heading">地形適性、兵種克制與技能</h2><span>{{ classes.length }} 兵種 · {{ data?.terrains?.length ?? 0 }} 地形</span></div>
    <p v-if="validation" class="empty-note">{{ validation }}</p>
    <template v-else>
      <nav class="combat-tabs" aria-label="戰鬥資料表"><button v-for="[id,label] in [['terrain','地形適性'],['movement','移動成本'],['counter','兵種克制'],['skills','兵種技能'] ]" :key="id" type="button" :aria-pressed="view===id" @click="selectView(id as 'terrain'|'movement'|'counter'|'skills')">{{ label }}</button></nav>
      <div class="combat-tools">
        <label>兵種<select v-model.number="classId" class="feature-select"><option v-for="row in classes" :key="row.classId" :value="row.classId">{{ row.name }}</option></select></label>
        <label>搜尋兵種<input v-model="search" type="search" class="feature-select" placeholder="搜尋原兵種名稱"></label>
        <label><input v-model="onlySelected" type="checkbox">只顯示所選兵種</label>
        <label v-if="view==='terrain' || view==='movement'">地形<select v-model.number="terrainId" class="feature-select"><option :value="-1">全部地形</option><option v-for="row in data?.terrains" :key="row.terrainId" :value="row.terrainId">{{ row.name }}</option></select></label>
      </div>
      <p class="feature-note">{{ limitations }}</p>
      <div v-if="view==='skills'" class="learning-list">
        <article v-for="row in activeRows" :key="row.classId"><h3>{{ row.name }} · 可習得技能</h3><p v-if="!skillsFor(row).length">此兵種預設學習表無技能；人物、裝備或事件例外另計。</p>
          <ul><li v-for="skill in skillsFor(row)" :key="skill.abilityId"><VerifiedAssetImage v-if="manifests?.length && project && skill.iconFile" :path="skill.iconFile" :alt="`${skill.name}圖示`" class="skill-icon" :project="project" :manifests="manifests" /><span v-else class="skill-icon-unavailable">未載入圖示套件</span><button type="button" @click="emit('select-ability',skill.abilityId)">{{ skill.name }} · Lv.{{ skill.level }} · 基礎 MP {{ skill.mpCost }}</button></li></ul>
        </article>
      </div>
      <div v-else-if="activeRows.length && cols.length" class="combat-table-scroll" role="region" tabindex="0" :aria-label="view==='counter'?'兵種克制矩陣，可橫向捲動':'兵種地形資料表，可橫向捲動'">
        <table><caption>{{ activeRows.length }} 兵種 × {{ cols.length }} {{ view==='counter'?'守方兵種':'地形' }} · {{ view==='movement'?'每格移動成本；X 不可通行':view==='terrain'?'適性百分比與通行標記':'預設物理修正，反向值另列於提示' }}</caption>
          <thead><tr><th scope="col">{{ view==='counter'?'攻方↓／守方→':'兵種／地形' }}</th><th v-for="column in cols" :key="column.classId ?? column.terrainId" scope="col">{{ column.name }}</th></tr></thead>
          <tbody><tr v-for="row in activeRows" :key="row.classId" :class="{'combat-selected':row.classId===classId}"><th scope="row">{{ row.name }}{{ view==='movement' ? `（移動力 ${Number.isInteger(row.movement)?row.movement:'未確認'}）` : '' }}</th>
            <td v-for="column in cols" :key="column.classId ?? column.terrainId" :class="valueText(row,column).tone" :title="valueText(row,column).title">{{ valueText(row,column).text }}</td></tr></tbody>
        </table>
      </div>
      <p v-else class="empty-note">沒有符合條件的兵種或地形。</p>
    </template>
  </section>
</template>

<style scoped>
.combat-tabs { display:flex; flex-wrap:wrap; gap:6px; margin-bottom:10px; }.combat-tabs button,.learning-list button { min-height:34px; padding:6px 10px; border:1px solid #bac7cf; border-radius:6px; background:#f7f9fa; color:inherit; font:inherit; cursor:pointer; }.combat-tabs button[aria-pressed=true] { background:#285c7b; border-color:#285c7b; color:#fff; }
.combat-tools { display:flex; flex-wrap:wrap; align-items:end; gap:10px; margin-bottom:10px; }.combat-tools label { display:grid; gap:4px; min-width:min(100%,180px); font-size:.82rem; }.combat-tools label:has(input[type=checkbox]) { display:flex; align-items:center; min-width:0; }
.combat-table-scroll { max-width:100%; max-height:520px; overflow:auto; border:1px solid #d5dee4; }.combat-table-scroll table { width:max-content; min-width:100%; border-collapse:collapse; font-size:.8rem; }.combat-table-scroll th,.combat-table-scroll td { padding:6px 8px; border:1px solid #e0e6ea; text-align:center; white-space:nowrap; }.combat-table-scroll thead th { position:sticky; top:0; z-index:1; background:#edf2f6; }.combat-table-scroll tbody th { position:sticky; left:0; text-align:left; background:#f9fbfc; }.combat-table-scroll caption { padding:8px; text-align:left; white-space:normal; }.combat-selected { outline:2px solid #4f7891; outline-offset:-2px; }
.high { color:#176344; background:#e5f4ec; }.low { color:#9c3b32; background:#faecea; }.neutral { color:#405560; background:#f3f5f6; }.unknown { color:#5b6870; background:#eceff1; }.learning-list { display:grid; gap:12px; max-height:560px; overflow:auto; }.learning-list h3 { margin:8px 0; }.learning-list ul { display:flex; flex-wrap:wrap; gap:6px 12px; padding-left:22px; }.learning-list li { display:flex; flex-wrap:wrap; align-items:center; gap:6px; max-width:100%; overflow-wrap:anywhere; }.learning-list .skill-icon { width:32px; height:32px; image-rendering:pixelated; object-fit:contain; }.skill-icon-unavailable { display:inline-grid; place-items:center; width:32px; height:32px; border:1px dashed #aebbc5; color:#667681; font-size:.6rem; text-align:center; }
@media(max-width:520px) { .combat-table-scroll { max-height:430px; }.combat-table-scroll table { font-size:.74rem; }.combat-tools label { flex:1 1 140px; } }
</style>
