<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { createAudioCuePlayer, createFramePlayer, decodeHexBytes, drawIndexedFrame, fetchVerifiedAsset, locateAsset, type AssetPackageManifest, type GameProjectDefinition, type LocatedAsset } from '@ekd5/game-core';
import { resolveIfCurrent } from './resolve-if-current.js';
import VerifiedAssetImage from './VerifiedAssetImage.vue';
import ItemUsePreview from './ItemUsePreview.vue';
import StoryWorldPlayback from './StoryWorldPlayback.vue';
import BattlePreview from './BattlePreview.vue';
import CombatTables from './CombatTables.vue';

const props = defineProps<{
  project: GameProjectDefinition | undefined;
  catalogs: Record<string, unknown>;
  manifests: AssetPackageManifest[];
  loading: boolean;
  error: string;
}>();

type Row = Record<string, any>;
type Facing = 'north' | 'south' | 'east' | 'west';
const catalogTabs = [
  { key: 'characters', label: '人物' },
  { key: 'abilities', label: '技能' },
  { key: 'terrains', label: '地形' },
  { key: 'unit-frames', label: '影格研究' },
] as const;
const activeTab = ref<string>('characters');
const filterText = ref('');
const selectedIds = ref<Record<string, string>>({});
const actorPersonId = ref('');
const targetPersonId = ref('');
const actorClassId = ref('');
const targetClassId = ref('');
const selectedPhysicalProfile = ref('');
const selectedEffect = ref('');
const fieldTerrainId = ref('');
const activeActor = ref<'actor' | 'target'>('actor');
const actorCell = ref(12);
const targetCell = ref(13);
const actorFacing = ref<Facing>('east');
const targetFacing = ref<Facing>('west');
const motionFrame = ref(0);
const motionPlaying = ref(false);
const motionLoop = ref(false);
const motionSpeed = ref(1);
const motionStatus = ref('移動圖組待載入。');
const fieldRenderStatus = ref('場地資料待載入。');
const movementMode = ref<'move' | 'face'>('move');
const audioStatus = ref('選擇有明確 cue 對照的兵種與地形後，可試播對應音效。');
const audioElement = ref<HTMLAudioElement>();
const weatherAudioElement = ref<HTMLAudioElement>();
const showRaw = ref(false);
const catalogVisibleCount = ref(250);
const itemVisibleCount = ref(50);
const combatAbilityId = ref<number | undefined>();
const weatherCanvas = ref<HTMLCanvasElement>();
const fieldCanvas = ref<HTMLCanvasElement>();
const selectedWeatherIndex = ref(52);
const weatherFrameIndex = ref(0);
const weatherPlaying = ref(false);
const weatherLoop = ref(true);
const weatherSpeed = ref(1);
const weatherStatus = ref('選擇天氣圖後可依已匯出的四格資料逐格檢視。');
let weatherTimer: ReturnType<typeof setTimeout> | undefined;
let weatherGeneration = 0;
let weatherAudioUrl = '';
const spriteCache = new Map<string, ImageBitmap>();
const spriteFailures = new Set<string>();
const motionCache = new Map<number, Uint8Array[]>();
let currentMotionFrames: Uint8Array[] = [];
const movementPlayer = createFramePlayer({
  onFrame(index, position) {
    motionFrame.value = index;
    motionPlaying.value = true;
    void drawField();
    void movementAudio.frame(index, position.cycle, position.positionMs, movementFrameDuration(), motionSpeed.value);
  },
  onStop() { motionFrame.value = 0; motionPlaying.value = false; void drawField(); },
});
const movementAudio = createAudioCuePlayer({
  async loadBytes(assetId) {
    for (const manifest of props.manifests) {
      const file = manifest.files.find(row => row.id === assetId);
      if (!file) continue;
      const descriptor = props.project?.assetPackages.find(item => item.packageName === manifest.packageName);
      if (descriptor) return fetchVerifiedAsset(locateAsset(manifest, file.id, descriptor.baseUrl, 'project-base'));
    }
    throw new Error(`安裝套件找不到音效 ${assetId}`);
  },
  onError(error) { audioStatus.value = `音效播放失敗：${error.message}`; },
  onStatus(status) { if (status.state === 'ready') audioStatus.value = '音效已載入，按播放後將依影格 cue 試播。'; },
});
let fieldGeneration = 0;

const labels: Record<string, string> = {
  characters: '人物', abilities: '技能', terrains: '地形', 'unit-frames': '影格研究',
  'combat-tables': '地形適性、兵種克制與技能', 'class-combat-research': '兵種研究',
  'person-class-research': '人物兵種研究', 'ability-environment': '技能環境表',
  'render-weather': '天氣圖／特效', 'story-actors': '劇情人偶與原事件片段',
  'item-catalog': '道具／裝備', 'item-use-effects': '道具使用演出',
  'world-timeline': '大地圖音畫片段',
};

function objectRows(value: unknown, preferred: string[] = []): Row[] {
  if (Array.isArray(value)) return value.filter(row => row && typeof row === 'object') as Row[];
  if (!value || typeof value !== 'object') return [];
  const source = value as Row;
  for (const key of [...preferred, 'records', 'characters', 'abilities', 'terrains', 'entries', 'rows', 'items', 'clips']) {
    if (Array.isArray(source[key])) return source[key].filter((row: unknown) => row && typeof row === 'object');
  }
  return [];
}

function rowsFor(key: string): Row[] {
  const preferred: Record<string, string[]> = {
    characters: ['records'], abilities: ['abilities'], terrains: ['terrains'],
    'unit-frames': ['records'], 'world-timeline': ['clips', 'records'], 'story-actors': ['people'],
  };
  return objectRows(props.catalogs[key], preferred[key]);
}

function stableId(row: Row, index: number): string {
  return String(row.id ?? row.assetId ?? row.abilityId ?? row.terrainId ?? row.ordinal ?? index);
}

function rowName(row: Row, index: number): string {
  const value = row.name?.text ?? row.name ?? row.label ?? row.title ?? row.id;
  return typeof value === 'string' || typeof value === 'number' ? String(value) : `項目 ${index + 1}`;
}

const activeRows = computed(() => rowsFor(activeTab.value));
const filteredRows = computed(() => {
  const query = filterText.value.trim().toLocaleLowerCase();
  if (!query) return activeRows.value;
  return activeRows.value.filter((row, i) => `${rowName(row, i)} ${stableId(row, i)}`.toLocaleLowerCase().includes(query));
});
const selectedPerson = computed(() => selectedRowFor('characters'));
const actorPerson = computed(() => rowsFor('characters').find((row, index) => stableId(row, index) === actorPersonId.value) ?? rowsFor('characters')[0]);
const selectedTerrain = computed(() => selectedRowFor('terrains'));
const selectedSkill = computed(() => selectedRowFor('abilities'));
const selectedFrameSet = computed(() => selectedRowFor('unit-frames'));
const relatedFrames = computed(() => {
  const current = selectedFrameSet.value;
  if (!current) return [];
  return rowsFor('unit-frames').filter(row => row.sourceFile === current.sourceFile && row.entryIndex === current.entryIndex
    && row.outputType === current.outputType && Number.isInteger(row.frameIndex)).sort((a,b) => a.frameIndex - b.frameIndex);
});
const terrainRows = computed(() => rowsFor('terrains'));
const itemRows = computed(() => rowsFor('item-catalog'));
const combatRows = computed(() => rowsFor('combat-tables'));
const weatherRows = computed(() => rowsFor('render-weather'));
const physicalProfiles = computed(() => objectRows((props.catalogs['render-mappings'] as Row | undefined)?.physicalProfiles));
const effectRows = computed(() => objectRows((props.catalogs['render-mappings'] as Row | undefined)?.effects));
const classRows = computed(() => objectRows((props.catalogs['render-mappings'] as Row | undefined)?.classes));
const activePhysicalProfile = computed(() => physicalProfiles.value.find(row => String(row.id ?? row.profileId ?? row.index) === selectedPhysicalProfile.value) ?? physicalProfiles.value[0]);
const activeEffect = computed(() => effectRows.value.find(row => String(row.entryIndex ?? row.id) === selectedEffect.value) ?? effectRows.value[0]);
const weatherEntry = computed(() => weatherRows.value.find(row => row.transitionEffectIndex === selectedWeatherIndex.value));
const actorIndex = computed(() => actorCell.value);
const targetIndex = computed(() => targetCell.value);

function selectedRowFor(key: string): Row | undefined {
  const rows = rowsFor(key);
  const wanted = selectedIds.value[key];
  return rows.find((row, index) => stableId(row, index) === wanted) ?? rows[0];
}

function selectTab(key: string) {
  activeTab.value = key;
  filterText.value = '';
  catalogVisibleCount.value = 250;
  if (!selectedIds.value[key] && rowsFor(key).length) selectedIds.value[key] = stableId(rowsFor(key)[0], 0);
}

watch(filterText, () => { catalogVisibleCount.value = 250; });
function selectAbilityFromTable(abilityId: number) {
  combatAbilityId.value = abilityId;
  activeTab.value = 'abilities';
  filterText.value = '';
  const row = rowsFor('abilities').find(item => item.abilityId === abilityId);
  if (row) selectedIds.value.abilities = stableId(row, rowsFor('abilities').indexOf(row));
}

function selectRow(key: string, row: Row, index: number) {
  selectedIds.value[key] = stableId(row, index);
}

watch(() => props.catalogs, () => {
  for (const key of [...catalogTabs.map(tab => tab.key), 'story-actors', 'item-catalog', 'world-timeline']) {
    const rows = rowsFor(key);
    if (rows.length && !selectedIds.value[key]) selectedIds.value[key] = stableId(rows[0], 0);
  }
  if (!actorPersonId.value && rowsFor('characters').length) actorPersonId.value = stableId(rowsFor('characters')[0], 0);
  if (!targetPersonId.value && rowsFor('characters').length > 1) targetPersonId.value = stableId(rowsFor('characters')[1], 1);
  if (!actorClassId.value && actorPerson.value) actorClassId.value = String((props.catalogs['render-mappings'] as Row | undefined)?.people?.find((row: Row) => row.ordinal === actorPerson.value.ordinal)?.classId ?? '');
  if (!targetClassId.value && rowsFor('characters')[1]) targetClassId.value = String((props.catalogs['render-mappings'] as Row | undefined)?.people?.find((row: Row) => row.ordinal === rowsFor('characters')[1].ordinal)?.classId ?? '');
  if (!fieldTerrainId.value && terrainRows.value.length) fieldTerrainId.value = String(terrainRows.value[0].terrainId ?? terrainRows.value[0].id ?? '');
  if (!selectedPhysicalProfile.value && physicalProfiles.value.length) selectedPhysicalProfile.value = String(physicalProfiles.value[0].id ?? physicalProfiles.value[0].profileId ?? physicalProfiles.value[0].index ?? '');
  if (!selectedEffect.value && effectRows.value.length) selectedEffect.value = String(effectRows.value[0].entryIndex ?? effectRows.value[0].id ?? '');
}, { immediate: true });

watch([actorPersonId, targetPersonId, () => props.catalogs['render-mappings']], () => {
  const mappings = props.catalogs['render-mappings'] as Row | undefined;
  const actor = rowsFor('characters').find((row, index) => stableId(row, index) === actorPersonId.value);
  const target = rowsFor('characters').find((row, index) => stableId(row, index) === targetPersonId.value);
  const actorId = mappings?.people?.find((row: Row) => row.ordinal === actor?.ordinal)?.classId;
  const targetId = mappings?.people?.find((row: Row) => row.ordinal === target?.ordinal)?.classId;
  if (actorId !== undefined) actorClassId.value = String(actorId);
  if (targetId !== undefined) targetClassId.value = String(targetId);
}, { flush: 'post' });

function resolveAsset(path: string | undefined): LocatedAsset | undefined {
  if (!path || !props.project) return undefined;
  const normalized = path.replace(/^\/+/, '');
  for (const manifest of props.manifests) {
    const descriptor = props.project.assetPackages.find(item => item.packageName === manifest.packageName);
    if (!descriptor) continue;
    const id = normalized.startsWith('t029:') || normalized.startsWith('t020:')
      ? normalized : `t020:${normalized}`;
    const file = manifest.files.find(row => row.id === id || row.path === `data/${normalized}` || row.path === normalized);
    if (!file) continue;
    const layer = manifest.packageName === '@ekd5/game-base-assets' ? 'core-default'
      : props.project.mode === 'draft' ? 'project-override' : 'project-base';
    return locateAsset(manifest, file.id, descriptor.baseUrl, layer);
  }
  return undefined;
}

function decodeHex(hex: string, length: number): Uint8Array | undefined {
  if (typeof hex !== 'string' || hex.length !== length * 2 || !/^[0-9a-f]*$/i.test(hex)) return undefined;
  return Uint8Array.from({ length }, (_, index) => Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16));
}

async function spriteFor(row: Row | undefined): Promise<ImageBitmap | undefined> {
  const path = row?.sceneSprite?.imageFile;
  if (!path || row?.sceneSprite?.status !== 'CONFIRMED_INITIAL_APPEARANCE_STATIC_FRAME') return undefined;
  const record = resolveAsset(path);
  if (!record) return undefined;
  if (spriteCache.has(record.id)) return spriteCache.get(record.id);
  if (spriteFailures.has(record.id)) return undefined;
  try {
    const bytes = await fetchVerifiedAsset(record);
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const old = spriteCache.get(record.id);
    old?.close(); spriteCache.set(record.id, bitmap);
    return bitmap;
  } catch (error) { spriteFailures.add(record.id); throw error; }
}

function resolveUnitEntry(person: Row | undefined, mappings: Row | undefined, classIdOverride?: string): number | undefined {
  const ordinal = person?.ordinal;
  const dataPerson = mappings?.people?.find((row: Row) => row.ordinal === ordinal);
  const classId = classIdOverride ? Number(classIdOverride) : dataPerson?.classId;
  const classRow = mappings?.classes?.find((row: Row) => row.classId === classId);
  if (!classRow || !Number.isInteger(classId) || !Number.isInteger(ordinal)) return undefined;
  const rule = mappings.personOverrides?.find((row: Row) => row.ordinal === ordinal);
  const base = rule ? rule.base + (rule.kind === 'mod3' ? classId % 3
    : rule.kind === 'nonzeroMod3' && classId % 3 !== 0 ? rule.delta : 0) : classRow.visualBase;
  const entry = base < 34 ? base * 3 : base + 68;
  return Number.isInteger(entry) && entry >= 0 && entry < 151 ? entry : undefined;
}

async function loadMotionFrames(): Promise<Uint8Array[]> {
  const mappings = props.catalogs['render-mappings'] as Row | undefined;
  const entryIndex = resolveUnitEntry(actorPerson.value, mappings, actorClassId.value);
  if (entryIndex === undefined) throw new Error('所選人物沒有可追溯的兵種影格映射');
  if (motionCache.has(entryIndex)) return motionCache.get(entryIndex)!;
  const reference = mappings?.unitEntries?.find((row: Row) => row.entryIndex === entryIndex);
  if (!reference || !/^render-units\/mov-\d{3}\.json$/.test(reference.file)) throw new Error('行走影格引用未列於 render-mappings');
  const record = resolveAsset(reference.file);
  if (!record) throw new Error(`安裝套件沒有 ${reference.file}`);
  const bytes = await fetchVerifiedAsset(record);
  const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (data.entryIndex !== entryIndex || data.width !== 48 || data.height !== 48 || !Array.isArray(data.frames)
    || data.frames.length !== 11 || data.frames.some((frame: Row, index: number) => frame.frameIndex !== index)) {
    throw new Error('行走影格尺寸或索引與映射不符');
  }
  const frames = data.frames.map((frame: Row) => decodeHexBytes(frame.hex, 48 * 48));
  if (frames.some(frame => frame.some(pixel => pixel >= 174))) throw new Error('行走影格超出已核對調色盤範圍');
  motionCache.set(entryIndex, frames);
  return frames;
}

function paletteRgba(): Uint8Array | undefined {
  const palette = weatherPalette();
  if (!palette || palette.length !== 768) return undefined;
  const rgba = new Uint8Array(256 * 4);
  for (let index=0; index<256; index++) {
    const p=index*3, out=index*4;
    rgba[out]=palette[p+1]<<4; rgba[out+1]=palette[p+2]<<4; rgba[out+2]=palette[p]<<4; rgba[out+3]=255;
  }
  rgba[3]=0;
  return rgba;
}

async function drawField() {
  const run = ++fieldGeneration;
  const canvas = fieldCanvas.value;
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) return;
  canvas.width = 240; canvas.height = 240;
  const mappings = props.catalogs['render-mappings'] as Row | undefined;
  const terrainId = Number(fieldTerrainId.value.replace(/^terrain-/, ''));
  const terrainRecord = mappings?.terrains?.find((row: Row) => row.id === `terrain-${String(terrainId).padStart(2,'0')}` || Number(row.terrainId) === terrainId);
  const tile = terrainRecord?.tileHex ? decodeHex(terrainRecord.tileHex, 48 * 48) : undefined;
  const palette = weatherPalette();
  const validPalette = palette?.length === 768;
  if (tile && validPalette) {
    const tileCanvas = document.createElement('canvas'); tileCanvas.width = 48; tileCanvas.height = 48;
    const tileContext = tileCanvas.getContext('2d');
    if (tileContext) {
      const rgba = new Uint8ClampedArray(tile.length * 4);
      for (let i = 0; i < tile.length; i++) { const p = tile[i] * 3; rgba[i*4]=palette[p+1]<<4; rgba[i*4+1]=palette[p+2]<<4; rgba[i*4+2]=palette[p]<<4; rgba[i*4+3]=255; }
      tileContext.putImageData(new ImageData(rgba,48,48),0,0);
      ctx.imageSmoothingEnabled = false;
      for (let y=0;y<5;y++) for(let x=0;x<5;x++) ctx.drawImage(tileCanvas,x*48,y*48);
    }
  } else { ctx.fillStyle = '#dfe6e9'; ctx.fillRect(0,0,240,240); }
  ctx.strokeStyle = '#ffffff55'; ctx.lineWidth = 1;
  for (let i=0;i<=5;i++) { ctx.beginPath();ctx.moveTo(i*48+.5,0);ctx.lineTo(i*48+.5,240);ctx.stroke();ctx.beginPath();ctx.moveTo(0,i*48+.5);ctx.lineTo(240,i*48+.5);ctx.stroke(); }
  const actorRecord = resolveAsset(actorPerson.value?.sceneSprite?.imageFile);
  const targetRecord = resolveAsset(targetPerson.value?.sceneSprite?.imageFile);
  const actor = actorRecord ? spriteCache.get(actorRecord.id) : undefined;
  const target = targetRecord ? spriteCache.get(targetRecord.id) : undefined;
  fieldRenderStatus.value = `${validPalette && tile ? `${terrainRecord?.id ?? fieldTerrainId.value} 地形影格已繪製` : !mappings ? '缺少 render-mappings' : !terrainRecord?.tileHex ? `缺少地形 ${fieldTerrainId.value} 的 tileHex` : '調色盤資料不完整'} · 操作人物 ${actor ? '已載入已確認靜態圖' : '顯示標記／等待素材'} · 目標人物 ${target ? '已載入已確認靜態圖' : '顯示標記／等待素材'}`;
  const framePalette = paletteRgba();
  const directions: Record<Facing, { frames: number[]; mirror: boolean }> = {
    south: { frames: [0,1], mirror: false }, north: { frames: [2,3], mirror: false },
    east: { frames: [4,5], mirror: true }, west: { frames: [4,5], mirror: false },
  };
  for (const [kind,cell, bitmap, label, fill] of [['actor',actorCell.value,actor,'我','#a53b38'], ['target',targetCell.value,target,'目','#285d91']] as const) {
    const x = cell % 5 * 48, y = Math.floor(cell / 5) * 48;
    if (kind === 'actor' && currentMotionFrames.length && framePalette) {
      const facing = directions[actorFacing.value];
      const frame = currentMotionFrames[facing.frames[motionFrame.value % 2]];
      const layer = document.createElement('canvas'); layer.width = 48; layer.height = 48;
      const layerContext = layer.getContext('2d');
      if (layerContext) {
        drawIndexedFrame(layerContext, { pixels: frame, width: 48, height: 48, paletteRgba: framePalette, transparentIndex: 0 }, { mirrorX: facing.mirror });
        ctx.drawImage(layer, x, y);
      }
    }
    else if (bitmap) { ctx.imageSmoothingEnabled=false; ctx.drawImage(bitmap,x,y-16,48,64); }
    else { ctx.fillStyle=fill;ctx.beginPath();ctx.arc(x+24,y+24,12,0,Math.PI*2);ctx.fill(); }
    ctx.fillStyle='#fff';ctx.font='bold 11px sans-serif';ctx.textAlign='center';ctx.strokeStyle='#17232b';ctx.lineWidth=2;ctx.strokeText(label,x+24,y+42);ctx.fillText(label,x+24,y+42);
  }
  const needsActor = !actor && actorPerson.value?.sceneSprite?.imageFile && !spriteFailures.has(actorRecord?.id ?? '');
  const needsTarget = !target && targetPerson.value?.sceneSprite?.imageFile && !spriteFailures.has(targetRecord?.id ?? '');
  if (needsActor || needsTarget) {
    void Promise.all([spriteFor(actorPerson.value).catch(() => undefined), spriteFor(targetPerson.value).catch(() => undefined)])
      .then(([loadedActor, loadedTarget]) => {
        if (run !== fieldGeneration) return;
        if (loadedActor || loadedTarget) void drawField();
        else fieldRenderStatus.value = fieldRenderStatus.value.replaceAll('顯示標記／等待素材', '使用標記；素材缺失或校驗失敗');
      });
  }
}

watch(() => [actorCell.value,targetCell.value,actorPersonId.value,targetPersonId.value,fieldTerrainId.value,actorFacing.value,targetFacing.value,motionFrame.value,props.catalogs['render-mappings']],
  () => { void drawField(); }, { flush: 'post' });

function itemImage(row: Row): string | undefined {
  const path = row.iconAssetPath ?? row.imageFile ?? row.sample?.imageFile ?? row.portrait?.imageFile
    ?? row.sceneSprite?.imageFile ?? row.iconFile;
  return typeof path === 'string' && path ? path.replace(/^\/+/, '') : undefined;
}

function terrainImage(row: Row | undefined): string | undefined {
  const file = row?.sample?.imageFile ?? row?.foreground?.imageFile;
  if (!file) return undefined;
  return file.startsWith('images/') ? file : `images/terrains/${file}`;
}

function moveActor(deltaX: number, deltaY: number) {
  if (movementMode.value === 'face') {
    const facing = deltaX < 0 ? 'west' : deltaX > 0 ? 'east' : deltaY < 0 ? 'north' : 'south';
    if (activeActor.value === 'actor') actorFacing.value = facing;
    else targetFacing.value = facing;
    return;
  }
  const current = activeActor.value === 'actor' ? actorCell.value : targetCell.value;
  const row = Math.floor(current / 5), col = current % 5;
  const nextRow = row + deltaY, nextCol = col + deltaX;
  if (nextRow < 0 || nextRow >= 5 || nextCol < 0 || nextCol >= 5) return;
  const next = nextRow * 5 + nextCol;
  if (next === (activeActor.value === 'actor' ? targetCell.value : actorCell.value)) return;
  if (activeActor.value === 'actor') actorCell.value = next;
  else targetCell.value = next;
  if (deltaX < 0) actorFacing.value = activeActor.value === 'actor' ? 'west' : actorFacing.value;
  if (deltaX > 0) actorFacing.value = activeActor.value === 'actor' ? 'east' : actorFacing.value;
  if (deltaY < 0) actorFacing.value = activeActor.value === 'actor' ? 'north' : actorFacing.value;
  if (deltaY > 0) actorFacing.value = activeActor.value === 'actor' ? 'south' : actorFacing.value;
  if (activeActor.value === 'target') {
    if (deltaX < 0) targetFacing.value = 'west';
    if (deltaX > 0) targetFacing.value = 'east';
    if (deltaY < 0) targetFacing.value = 'north';
    if (deltaY > 0) targetFacing.value = 'south';
  }
}

function onFieldClick(event: MouseEvent) {
  const rect = fieldCanvas.value?.getBoundingClientRect();
  if (!rect || rect.width <= 0 || rect.height <= 0) return;
  const col = Math.max(0, Math.min(4, Math.floor((event.clientX - rect.left) / rect.width * 5)));
  const row = Math.max(0, Math.min(4, Math.floor((event.clientY - rect.top) / rect.height * 5)));
  const cell = row * 5 + col;
  if (cell === (activeActor.value === 'actor' ? targetCell.value : actorCell.value)) return;
  if (activeActor.value === 'actor') actorCell.value = cell; else targetCell.value = cell;
}

function onKey(event: KeyboardEvent) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
  const keyMap: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const delta = keyMap[event.key];
  if (!delta) return;
  event.preventDefault(); moveActor(...delta);
}

onUnmounted(() => {
  movementPlayer.dispose(); movementAudio.dispose();
  stopWeather();
  audioElement.value?.pause();
  if (weatherAudioUrl) URL.revokeObjectURL(weatherAudioUrl);
  weatherAudioUrl = '';
  weatherAudioElement.value?.pause(); weatherAudioElement.value = undefined;
  for (const bitmap of spriteCache.values()) bitmap.close();
  spriteCache.clear();
});

watch([actorPersonId, fieldTerrainId], () => { stopMovement(); currentMotionFrames = []; motionStatus.value = '選擇變更，移動圖組待載入。'; });

function selectedMovementSound(): Row | undefined {
  const mappings = props.catalogs['render-mappings'] as Row | undefined;
  const person = actorPerson.value;
  const classId = actorClassId.value ? Number(actorClassId.value) : mappings?.people?.find((row: Row) => row.ordinal === person?.ordinal)?.classId;
  const terrain = terrainRows.value.find(row => String(row.terrainId ?? row.id) === fieldTerrainId.value);
  const terrainId = terrain?.terrainId;
  if (!Number.isInteger(classId) || !Number.isInteger(terrainId)) return undefined;
  const entry = mappings?.movementSounds?.find((row: Row) => row.classId === classId)
    ?.terrains?.find((row: Row) => row.terrainId === terrainId);
  if (!entry || entry.evidenceStatus === 'UNKNOWN' || !entry.file || !Array.isArray(entry.cueSteps) || !entry.cueSteps.length) return undefined;
  return entry;
}

function resetField() {
  movementPlayer.stop(); movementAudio.stop(); currentMotionFrames = []; motionStatus.value = '移動圖組待載入。';
  actorCell.value = 12; targetCell.value = 13;
  actorFacing.value = 'east'; targetFacing.value = 'west';
  audioStatus.value = '場地已重設。';
}

function movementFrameDuration(): number {
  const value = Number((props.catalogs['render-mappings'] as Row | undefined)?.unitTiming?.frameDurationMs);
  return Number.isFinite(value) && value > 0 ? value : 100;
}

async function playMovement() {
  try {
    currentMotionFrames = await loadMotionFrames();
    const duration = movementFrameDuration();
    movementPlayer.setSpeed(motionSpeed.value);
    movementAudio.stop();
    const sound = selectedMovementSound();
    const cueAsset = resolveAsset(sound?.file);
    if (cueAsset && sound?.cueSteps?.length) {
      await movementAudio.load({ assetId: cueAsset.id, mimeType: sound.file.toLowerCase().endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav', cueFrames: sound.cueSteps });
    }
    movementPlayer.start(2, duration, motionLoop.value);
    motionStatus.value = '播放映射行走影格（兩格步態）；影格時長取自套件 Preview 設定。';
  } catch (error) { motionStatus.value = `無法載入行走影格：${error instanceof Error ? error.message : String(error)}`; }
}

function toggleMovement() {
  if (movementPlayer.playing) { movementPlayer.pause(); movementAudio.pause(); motionPlaying.value = false; }
  else if (movementPlayer.active) { movementPlayer.resume(); void movementAudio.resume(movementPlayer.positionMs, motionSpeed.value); motionPlaying.value = true; }
  else void playMovement();
}

async function stepMovement() {
  if (!currentMotionFrames.length) {
    try { currentMotionFrames = await loadMotionFrames(); movementPlayer.start(2, movementFrameDuration(), motionLoop.value); movementPlayer.pause(); }
    catch (error) { motionStatus.value = `無法載入行走影格：${error instanceof Error ? error.message : String(error)}`; return; }
  }
  movementPlayer.step();
}

function stopMovement() { movementPlayer.stop(); movementAudio.stop(); motionPlaying.value = false; }

function weatherPalette(): Uint8Array | undefined {
  const mappings = props.catalogs['render-mappings'] as Row | undefined;
  const hex = mappings?.palettes?.[0]?.nibblesHex;
  if (typeof hex !== 'string' || hex.length !== 768 * 2 || !/^[0-9a-f]+$/i.test(hex)) return undefined;
  return decodeHexBytes(hex, 768);
}

function drawWeatherFrame(index: number) {
  const ctx = weatherCanvas.value?.getContext('2d');
  const entry = weatherEntry.value;
  const palette = weatherPalette();
  if (!ctx || !entry || !palette || entry.width !== 216 || entry.height !== 50 || !Array.isArray(entry.frames)) return;
  const frame = entry.frames[index];
  if (!frame || frame.frameIndex !== index || typeof frame.hex !== 'string' || frame.hex.length !== 216 * 50 * 2 || !/^[0-9a-f]+$/i.test(frame.hex)) return;
  const rgba = new Uint8ClampedArray(216 * 50 * 4);
  for (let i = 0; i < 216 * 50; i++) {
    const pixel = Number.parseInt(frame.hex.slice(i * 2, i * 2 + 2), 16), p = pixel * 3, out = i * 4;
    rgba[out] = palette[p + 1] << 4;
    rgba[out + 1] = palette[p + 2] << 4;
    rgba[out + 2] = palette[p] << 4;
    rgba[out + 3] = 255;
  }
  weatherCanvas.value!.width = 216; weatherCanvas.value!.height = 50;
  ctx.putImageData(new ImageData(rgba, 216, 50), 0, 0);
}

function stopWeather(reset = false) {
  weatherGeneration++;
  weatherPlaying.value = false;
  weatherAudioElement.value?.pause();
  weatherAudioElement.value = undefined;
  if (weatherAudioUrl) URL.revokeObjectURL(weatherAudioUrl);
  weatherAudioUrl = '';
  if (weatherTimer) clearTimeout(weatherTimer);
  weatherTimer = undefined;
  if (reset) weatherFrameIndex.value = 0;
  drawWeatherFrame(weatherFrameIndex.value);
}

function scheduleWeather(generation: number) {
  if (!weatherPlaying.value || generation !== weatherGeneration) return;
  const duration = Number((props.catalogs['render-weather'] as Row | undefined)?.frameDurationMs);
  if (!Number.isFinite(duration) || duration <= 0) { stopWeather(); weatherStatus.value = '資料未提供有效影格時長，播放已停止。'; return; }
  weatherTimer = setTimeout(() => {
    if (generation !== weatherGeneration) return;
    const count = weatherEntry.value?.frames?.length ?? 0;
    const next = weatherFrameIndex.value + 1;
    if (next >= count) {
      if (!weatherLoop.value) { stopWeather(); return; }
      weatherFrameIndex.value = 0;
    } else weatherFrameIndex.value = next;
    drawWeatherFrame(weatherFrameIndex.value);
    scheduleWeather(generation);
  }, duration / weatherSpeed.value);
}

function playWeather() {
  const entry = weatherEntry.value;
  if (!entry || entry.frames?.length !== 4 || entry.frames.some((frame: Row, index: number) => frame.frameIndex !== index)) {
    weatherStatus.value = '天氣資料不完整，無法播放。'; return;
  }
  stopWeather();
  const generation = ++weatherGeneration;
  weatherPlaying.value = true;
  weatherStatus.value = '播放已列出的 4 格天氣橫幅。';
  scheduleWeather(generation);
  void playWeatherCue(entry.transitionEffectIndex, generation);
}

function toggleWeatherPlayback() {
  if (weatherPlaying.value) {
    weatherGeneration++;
    weatherPlaying.value = false;
    if (weatherTimer) clearTimeout(weatherTimer);
    weatherTimer = undefined;
    weatherAudioElement.value?.pause();
    return;
  }
  weatherPlaying.value = true;
  const generation = ++weatherGeneration;
  scheduleWeather(generation);
  if (weatherAudioElement.value) void weatherAudioElement.value.play().catch(() => {});
  else if (weatherEntry.value) void playWeatherCue(weatherEntry.value.transitionEffectIndex, generation);
}

async function playWeatherCue(effectIndex: number, generation: number) {
  const mappings = props.catalogs['render-mappings'] as Row | undefined;
  const cue = mappings?.effects?.find((row: Row) => row.entryIndex === effectIndex)?.sound;
  const record = resolveAsset(cue?.file);
  if (!record || cue?.status !== 'CONFIRMED_HEADER_SOUND_PATH' || !Array.isArray(cue.cueSteps) || cue.cueSteps[0] !== 0) {
    weatherStatus.value += ' 天氣切換音效沒有符合確認狀態的 cue。'; return;
  }
  try {
    const bytes = await resolveIfCurrent(fetchVerifiedAsset(record), () => weatherPlaying.value && generation === weatherGeneration);
    if (!bytes) return;
    if (weatherAudioUrl) URL.revokeObjectURL(weatherAudioUrl);
    weatherAudioUrl = URL.createObjectURL(new Blob([bytes], { type: cue.file.endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav' }));
    const audio = new Audio(weatherAudioUrl);
    audioElement.value?.pause(); audioElement.value = audio; weatherAudioElement.value = audio;
    await audio.play();
    if (!weatherPlaying.value || weatherAudioElement.value !== audio) audio.pause();
  } catch (error) {
    if (weatherPlaying.value && generation === weatherGeneration) {
      weatherStatus.value += ` 天氣切換音效未能播放：${error instanceof Error ? error.message : String(error)}`;
    }
  }
}

function stepWeather(delta: number) {
  stopWeather();
  const count = weatherEntry.value?.frames?.length ?? 0;
  if (!count) return;
  weatherFrameIndex.value = Math.max(0, Math.min(count - 1, weatherFrameIndex.value + delta));
  drawWeatherFrame(weatherFrameIndex.value);
}

watch([weatherEntry, weatherFrameIndex], () => drawWeatherFrame(weatherFrameIndex.value), { flush: 'post' });

function fieldName(row: Row, index: number) { return rowName(row, index); }
function handleSelect(key: string, event: Event) {
  const select = event.target as HTMLSelectElement;
  const rows = rowsFor(key);
  const index = select.selectedIndex;
  if (rows[index]) selectRow(key, rows[index], index);
}
function selectFrame(delta: number) {
  const current = selectedFrameSet.value;
  if (!current || !relatedFrames.value.length) return;
  const index = relatedFrames.value.findIndex(row => row.frameIndex === current.frameIndex);
  const next = Math.max(0, Math.min(relatedFrames.value.length - 1, index + delta));
  const row = relatedFrames.value[next];
  selectRow('unit-frames', row, rowsFor('unit-frames').indexOf(row));
}
function safeText(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return `${value.length} 筆`;
  return '{…}';
}
function compactFields(row: Row) {
  return Object.entries(row).filter(([key, value]) => !['evidence', 'sourceFiles', 'raw', 'hex', 'pixels', 'frames', 'steps'].includes(key)
    && (typeof value !== 'object' || value === null)).slice(0, 8);
}
function evidenceStatus(row: Row): string {
  return String(row.status ?? row.evidenceStatus ?? row.mappingStatus ?? row.effectStatus ?? '未提供狀態');
}
</script>

<template>
  <div class="feature-view">
    <BattlePreview :catalogs="catalogs" :manifests="manifests" :project="project" :ability-id="combatAbilityId" />

    <section class="feature-panel" aria-labelledby="weather-heading">
      <div class="feature-heading"><h2 id="weather-heading">天氣圖／特效</h2><span>{{ weatherRows.length }} 筆資料</span></div>
      <div v-if="weatherRows.length" class="weather-player">
        <label class="feature-label" for="weather-choice">天氣圖</label>
        <select id="weather-choice" v-model.number="selectedWeatherIndex" class="feature-select" @change="stopWeather(true)">
          <option v-for="(row,index) in weatherRows" :key="stableId(row,index)" :value="row.transitionEffectIndex">天氣圖 {{ row.transitionEffectIndex }} · entry {{ row.entryIndex }}</option>
        </select>
        <canvas ref="weatherCanvas" class="weather-canvas" width="216" height="50" :aria-label="`天氣圖 ${selectedWeatherIndex} 第 ${weatherFrameIndex + 1} 格`" />
        <div class="feature-actions">
          <button type="button" @click="playWeather">播放</button>
          <button type="button" @click="toggleWeatherPlayback">{{ weatherPlaying ? '暫停' : '繼續' }}</button>
          <button type="button" @click="stepWeather(1)">逐格</button>
          <button type="button" @click="stopWeather(true)">停止／重設</button>
          <label><input v-model="weatherLoop" type="checkbox">循環</label>
          <label>速度<select v-model.number="weatherSpeed" class="feature-select compact-select"><option :value="0.5">0.5×</option><option :value="1">1×</option><option :value="2">2×</option></select></label>
        </div>
        <p class="feature-note" role="status">{{ weatherStatus }} · {{ weatherEntry?.frames?.length ?? 0 }} 格，資料時長 {{ (props.catalogs['render-weather'] as Row | undefined)?.frameDurationMs ?? '未提供' }} ms。</p>
        <p class="feature-note">播放速度為預覽資料明載的影格時長，不用來推論遊戲等待或天氣規則。</p>
      </div>
      <p v-else class="empty-note">專案資料套件未提供天氣資料。</p>
    </section>

    <CombatTables :catalogs="catalogs" :manifests="manifests" :project="project" @select-ability="selectAbilityFromTable" />

    <StoryWorldPlayback :catalogs="catalogs" :manifests="manifests" :project="project">
      <template #between-story-world>
        <section class="feature-panel" aria-labelledby="item-heading">
          <div class="feature-heading"><h2 id="item-heading">道具／裝備</h2><span>{{ itemRows.length }} 筆</span></div>
          <div class="feature-card-grid item-list">
            <article v-for="(row,index) in itemRows.slice(0,itemVisibleCount)" :key="stableId(row,index)" class="feature-card item-card">
              <strong>{{ rowName(row,index) }}</strong><span>{{ evidenceStatus(row) }}</span>
              <p>{{ safeText(row.description ?? row.effect ?? row.effectText ?? row.kind) }}</p>
              <details><summary>已列欄位</summary><dl><template v-for="[key,value] in compactFields(row)" :key="key"><dt>{{ key }}</dt><dd>{{ safeText(value) }}</dd></template></dl></details>
            </article>
          </div>
          <button v-if="itemVisibleCount < itemRows.length" type="button" class="feature-more" @click="itemVisibleCount=Math.min(itemRows.length,itemVisibleCount+50)">載入更多道具（{{ itemVisibleCount }}／{{ itemRows.length }}）</button>
          <p v-if="!itemRows.length" class="empty-note">專案資料套件未提供道具目錄。</p>
          <p v-if="rowsFor('item-use-effects').length" class="feature-note">道具資料 {{ rowsFor('item-use-effects').length }} 筆；已確認的原生使用序列、數值面板與通知見下方「道具／裝備原演出」，未知分支仍會停用。</p>
        </section>
        <ItemUsePreview :catalogs="catalogs" :manifests="manifests" :project="project" />
      </template>
    </StoryWorldPlayback>

    <section class="feature-panel catalog-panel" aria-labelledby="catalog-heading">
      <nav class="feature-tabs" aria-label="資料目錄類別"><button v-for="tab in catalogTabs" :key="tab.key" type="button" :aria-pressed="activeTab === tab.key" @click="selectTab(tab.key)">{{ tab.label }}</button></nav>
      <div class="feature-heading"><div><p class="feature-eyebrow">{{ labels[activeTab] }} CATALOG</p><h2 id="catalog-heading">{{ labels[activeTab] }}目錄</h2></div><span>{{ filteredRows.length }} 筆</span></div>
      <div class="catalog-tools"><input v-model="filterText" type="search" :placeholder="`搜尋${labels[activeTab]}名稱或 ID`" :aria-label="`搜尋${labels[activeTab]}`"><label><input v-model="showRaw" type="checkbox">顯示資料欄位摘要</label></div>
      <div v-if="filteredRows.length" class="catalog-list">
        <button v-for="(row,index) in filteredRows.slice(0,catalogVisibleCount)" :key="stableId(row,index)" type="button" class="catalog-row" :aria-pressed="selectedIds[activeTab] === stableId(row,index)" @click="selectRow(activeTab,row,activeRows.indexOf(row))">
          <span class="catalog-name">{{ rowName(row,index) }}</span><code>{{ stableId(row,index) }}</code><span class="status-pill">{{ evidenceStatus(row) }}</span>
          <span v-if="showRaw" class="catalog-summary">{{ compactFields(row).map(([key,value]) => `${key}: ${safeText(value)}`).join(' · ') }}</span>
        </button>
      </div>
      <p v-else class="empty-note">{{ loading ? '載入資料中…' : error ? '資料載入失敗，請查看上方錯誤。' : '這個資料目錄沒有可用資料。' }}</p>
      <button v-if="catalogVisibleCount < filteredRows.length" type="button" class="feature-more" @click="catalogVisibleCount=Math.min(filteredRows.length,catalogVisibleCount+250)">載入更多（{{ catalogVisibleCount }}／{{ filteredRows.length }}）</button>
      <div v-if="activeTab === 'characters' && selectedPerson" class="selected-detail">
        <h3>{{ rowName(selectedPerson,0) }}</h3><p>{{ safeText(selectedPerson.biography?.text ?? selectedPerson.biography) }}</p>
        <VerifiedAssetImage v-if="itemImage(selectedPerson)" :path="itemImage(selectedPerson)!" :alt="`${rowName(selectedPerson,0)}人物資料圖`" :project="project" :manifests="manifests" />
      </div>
      <div v-if="activeTab === 'abilities' && selectedSkill" class="selected-detail">
        <h3>{{ rowName(selectedSkill,0) }}</h3><p>{{ safeText(selectedSkill.description) }}</p>
        <VerifiedAssetImage v-if="itemImage(selectedSkill)" :path="itemImage(selectedSkill)!" :alt="`${rowName(selectedSkill,0)}技能圖示`" :project="project" :manifests="manifests" />
        <p class="feature-note">技能 effectStatus：{{ evidenceStatus(selectedSkill) }}；資料存在不等於完整演出已證。</p>
      </div>
      <div v-if="activeTab === 'terrains' && selectedTerrain" class="selected-detail">
        <h3>{{ rowName(selectedTerrain,0) }}</h3><p>地形說明：{{ safeText(selectedTerrain.descriptionStatus ?? selectedTerrain.description) }}</p>
        <VerifiedAssetImage v-if="terrainImage(selectedTerrain)" :path="terrainImage(selectedTerrain)!" :alt="`${rowName(selectedTerrain,0)}已列地圖樣本`" :project="project" :manifests="manifests" />
      </div>
      <div v-if="activeTab === 'unit-frames' && selectedFrameSet" class="selected-detail">
        <h3>{{ rowName(selectedFrameSet,0) }}</h3><p>輸出類型：{{ safeText(selectedFrameSet.outputType) }} · 狀態：{{ evidenceStatus(selectedFrameSet) }}</p>
        <div class="frame-research">
          <VerifiedAssetImage v-if="selectedFrameSet.imageFile" :path="selectedFrameSet.imageFile" :project="project" :manifests="manifests" :alt="`研究影格 ${selectedFrameSet.frameIndex}`" />
          <p>entry {{ selectedFrameSet.entryIndex }} · frame {{ selectedFrameSet.frameIndex }} / {{ selectedFrameSet.frameCount }} · 色盤 {{ safeText(selectedFrameSet.paletteStatus) }} · 動作語意 {{ safeText(selectedFrameSet.interpretationStatus) }}</p>
          <div><button type="button" :disabled="selectedFrameSet.frameIndex <= 0" @click="selectFrame(-1)">前一影格</button><button type="button" :disabled="selectedFrameSet.frameIndex >= selectedFrameSet.frameCount - 1" @click="selectFrame(1)">下一影格</button></div>
          <p class="unavailable-note">此處是參考影格檢視；色盤／透明及動作語意仍未確認，不能作正式動畫或人物外觀。</p>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped lang="scss">
.feature-view { display: grid; min-width: 0; max-width: 100%; gap: 16px; color: #233343; }
.feature-panel { box-sizing: border-box; min-width: 0; max-width: 100%; padding: 18px; border: 1px solid #d9e1e7; border-radius: 12px; background: #fff; }
.feature-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
.feature-heading h2 { margin: 0; font-size: 1.2rem; }
.feature-heading > span, .feature-note, .empty-note { color: #5b6c78; font-size: .9rem; }
.feature-eyebrow { margin: 0 0 4px; color: #586e7d; font-size: .72rem; letter-spacing: .08em; }
.status-pill { display: inline-flex; align-items: center; max-width: 100%; padding: 4px 8px; border-radius: 999px; background: #edf3f7; color: #40586b; font-size: .78rem; overflow-wrap: anywhere; }
.operation-grid { display: grid; grid-template-columns: minmax(240px, 270px) minmax(0,1fr); gap: 24px; }
.feature-label { display: block; margin: 0 0 5px; font-size: .86rem; font-weight: 650; }
.feature-select, .catalog-tools input[type=search] { box-sizing: border-box; width: 100%; min-width: 0; min-height: 36px; padding: 6px 9px; border: 1px solid #bbc7d0; border-radius: 6px; background: #fff; color: inherit; font: inherit; }
.field-board { display: block; width: min(240px,100%); height: auto; aspect-ratio: 1; margin-top: 10px; overflow: hidden; border: 1px solid #697b87; background-color: #e3e8eb; image-rendering: pixelated; cursor: crosshair; }
.terrain-sample { margin: 10px 0 0; }.terrain-sample :deep(img) { display: block; width: 160px; height: 160px; object-fit: contain; image-rendering: pixelated; }.terrain-sample figcaption { max-width: 240px; color: #5b6c78; font-size: .78rem; }
.field-cell { display: grid; place-items: center; min-width: 0; padding: 0; border: 1px solid #ffffff66; background: #f4f5f022; cursor: pointer; }
.field-token { display: grid; place-items: center; width: 25px; height: 25px; border: 2px solid white; border-radius: 50%; color: white; font-size: .76rem; font-weight: 700; text-shadow: 0 1px 2px #000; box-shadow: 0 0 0 1px #263542; }
.actor-token { background: #a53b38; }.target-token { background: #285d91; }
.feature-note { margin: 8px 0 0; line-height: 1.45; overflow-wrap: anywhere; }
.field-controls { display: grid; align-content: start; gap: 8px; }
.field-controls .feature-label:not(:first-child) { margin-top: 4px; }
.direction-pad { display: grid; grid-template: repeat(3,36px) / repeat(3, minmax(35px,56px)); justify-content: start; align-items: center; justify-items: center; gap: 4px; margin: 4px 0; text-align: center; }
.direction-pad button, .feature-actions button, .feature-tabs button { min-height: 34px; padding: 5px 10px; border: 1px solid #aebbc5; border-radius: 6px; background: #f6f8fa; color: #253746; font: inherit; cursor: pointer; }
.direction-pad button:hover, .feature-actions button:hover, .feature-tabs button:hover { background: #e9f0f5; }
.feature-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.feature-actions label { display: inline-flex; align-items: center; gap: 5px; }.weather-player { display: grid; gap: 8px; max-width: 680px; }.weather-canvas { display: block; width: 216px; max-width: 100%; height: auto; image-rendering: pixelated; background: #18232c; border: 1px solid #78858d; }.compact-select { width: auto; min-width: 72px; }
.unavailable-note, .unknown-damage { margin: 10px 0 0; padding: 10px 12px; border-left: 4px solid #c58a2d; border-radius: 4px; background: #fff7e9; color: #604819; line-height: 1.5; }
.selection-row { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 12px; margin-top: 16px; }
.selection-row > div { display: grid; gap: 6px; min-width: 0; }
.unknown-damage { border-left-color: #728596; background: #eef3f6; color: #354d60; }
.feature-card-grid { display: grid; grid-template-columns: repeat(auto-fill,minmax(180px,1fr)); gap: 10px; }
.feature-card-grid.item-list { grid-template-columns: minmax(0,1fr); }
.feature-card { display: grid; align-content: start; gap: 7px; min-width: 0; padding: 12px; border: 1px solid #dce3e8; border-radius: 8px; overflow-wrap: anywhere; }
.feature-card :deep(img) { width: 64px; height: 64px; object-fit: contain; image-rendering: pixelated; }
.feature-card p { margin: 0; color: #586a76; font-size: .86rem; }
.feature-subtables { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 14px; }
.feature-more { display:block; max-width:100%; margin:12px auto 0; padding:8px 14px; border:1px solid #aebbc5; border-radius:6px; background:#f6f8fa; color:#253746; font:inherit; cursor:pointer; }
.feature-subtable { min-width: 0; }.feature-subtable h3 { margin: 0 0 8px; font-size: 1rem; }
.table-scroll { max-width: 100%; max-height: 340px; overflow: auto; border: 1px solid #d5dee4; }
.table-scroll table { width: max-content; min-width: 100%; border-collapse: collapse; font-size: .82rem; }
.table-scroll th,.table-scroll td { max-width: 440px; padding: 7px 9px; border-bottom: 1px solid #e0e6ea; text-align: left; vertical-align: top; }
.table-scroll th { position: sticky; top: 0; background: #edf2f6; }
.feature-list { display: grid; gap: 8px; max-height: 420px; overflow: auto; }
.feature-list-row { display: grid; grid-template-columns: 52px minmax(0,1fr) minmax(120px,auto); gap: 10px; align-items: center; padding: 8px; border-bottom: 1px solid #e4e9ed; }
.feature-list-row :deep(img) { width: 48px; height: 48px; object-fit: contain; image-rendering: pixelated; }.feature-list-row p { margin: 4px 0 0; color: #667681; font-size: .83rem; }
.movement-actions { max-width: 100%; }.movement-actions label { display: inline-flex; align-items: center; gap: 5px; }.world-record :deep(img) { display: block; width: min(100%,640px); height: auto; image-rendering: pixelated; }
.item-card details { margin-top: 4px; }.item-card dl { display: grid; grid-template-columns: minmax(70px,auto) 1fr; gap: 3px 8px; margin: 8px 0 0; font-size: .8rem; }.item-card dd { margin: 0; overflow-wrap: anywhere; }
.feature-tabs { display: flex; flex-wrap: wrap; gap: 7px; margin-bottom: 16px; }.feature-tabs button[aria-pressed=true] { border-color: #285c7b; background: #285c7b; color: #fff; }
.catalog-tools { display: grid; grid-template-columns: minmax(180px,420px) auto; gap: 12px; align-items: center; margin: 12px 0; }.catalog-tools label { display: flex; gap: 6px; align-items: center; font-size: .86rem; }
.catalog-list { max-height: 460px; overflow: auto; border: 1px solid #dce3e8; border-radius: 7px; }.catalog-row { display: grid; grid-template-columns: minmax(120px,1fr) minmax(80px,auto) minmax(100px,auto); gap: 8px; align-items: center; width: 100%; padding: 7px 9px; border: 0; border-bottom: 1px solid #e6ebee; background: white; color: inherit; text-align: left; cursor: pointer; }.catalog-row[aria-pressed=true] { background: #edf4f8; }.catalog-row code { color: #536877; font-size: .76rem; overflow-wrap: anywhere; }.catalog-summary { grid-column: 1 / -1; color: #60717c; font-size: .8rem; }.catalog-name { overflow-wrap: anywhere; }
.selected-detail { display: grid; grid-template-columns: minmax(0,1fr) auto; gap: 8px 14px; align-items: start; margin-top: 12px; padding: 12px; border: 1px solid #dce4e9; border-radius: 7px; }.selected-detail h3,.selected-detail p { grid-column: 1; margin: 0; }.selected-detail :deep(img) { grid-column: 2; grid-row: 1 / span 3; max-width: 128px; max-height: 128px; image-rendering: pixelated; }
.frame-research { display: grid; justify-items: start; gap: 8px; }.frame-research :deep(img) { width: 96px; height: 96px; object-fit: contain; image-rendering: pixelated; border: 1px solid #d7e0e5; }.frame-research button { margin-right: 7px; padding: 6px 9px; border: 1px solid #b7c4cd; border-radius: 5px; background: #f5f8fa; color: inherit; font: inherit; }.frame-research button:disabled { opacity: .55; }
@media(max-width:700px) { .feature-panel { padding: 13px; }.operation-grid,.feature-subtables { grid-template-columns: 1fr; }.selection-row { grid-template-columns: 1fr; }.feature-list-row { grid-template-columns: 42px minmax(0,1fr); }.feature-list-row .status-pill { grid-column: 2; }.catalog-tools { grid-template-columns: 1fr; }.catalog-row { grid-template-columns: minmax(0,1fr); }.catalog-row code,.catalog-row .status-pill { grid-column: 1; justify-self: start; }.catalog-summary { grid-column: 1 / -1; }.field-cell { min-height: 0; }.selected-detail { grid-template-columns: 1fr; }.selected-detail :deep(img) { grid-column: 1; grid-row: auto; } }
</style>
