<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { createAudioCuePlayer, createFramePlayer, fetchVerifiedAsset, locateAsset, type AssetPackageManifest, type GameProjectDefinition, type LocatedAsset } from '@ekd5/game-core';
import VerifiedAssetImage from './VerifiedAssetImage.vue';
import S00BattleDemo from './S00BattleDemo.vue';
import attackCommandIcon from '../assets/ordinary-command/attack.png';
import strategyCommandIcon from '../assets/ordinary-command/strategy.png';
import itemCommandIcon from '../assets/ordinary-command/item.png';
import waitCommandIcon from '../assets/ordinary-command/wait.png';
import { CARDINAL_FACING, adjustPlaneChannels, blendIndex, brightenPlane, bytesFromHex, canMove, compositeEffectIndex, createPaletteLookup, indexedRgba, physicalAreaCells, physicalPhaseSequence, physicalPoseAt, prepareEffectData, resolveReactionFrame, resolveVisualEntry, stampPhysicalArea, stampPlane, withPhysicalOutcome, type Facing, type Point } from './preview-render-logic';

type Row = Record<string, any>;
const EXE_SHA = '91ae20148d8a42723acd55b5b3d15f3fbbcce187ab17d11f6343c49c94810424';
const props = defineProps<{ catalogs: Record<string, unknown>; manifests: AssetPackageManifest[]; project: GameProjectDefinition | undefined; abilityId?: number }>();
const canvas = ref<HTMLCanvasElement>();
type FlowStep = 'select' | 'move' | 'command' | 'target' | 'preview' | 'animation' | 'boundary';
const viewMode = ref<'materials' | 'ordinary'>('materials');
const fieldCells = computed(() => viewMode.value === 'ordinary' ? 10 : 5);
const fieldPixels = computed(() => fieldCells.value * 48);
const flowStep = ref<FlowStep>('select');
const flowMessage = ref('固定案例：選取曹操，向東移動一格，再選攻擊與黃巾軍01。移動範圍僅為網頁操作決定。');
const flowOrigin = { x: 4, y: 5, facing: 'east' as Facing };
let materialSnapshot: {
  actorKind: typeof actorKind.value; targetKind: typeof targetKind.value; actorPersonId: string; targetPersonId: string;
  actorClassId: string; targetClassId: string; actorVariant: number; targetVariant: number;
  actor: Point; target: Point; terrainId: string; physicalOutcome: typeof physicalOutcome.value; loop: boolean; mode: typeof mode.value;
} | null = null;
const mappingData = computed<Row | undefined>(() => props.catalogs['render-mappings'] as Row | undefined);
const classCatalog = computed<Row | undefined>(() => props.catalogs['class-combat-research'] as Row | undefined);
const personCatalog = computed<Row | undefined>(() => props.catalogs['person-class-research'] as Row | undefined);
const terrainCatalog = computed<Row | undefined>(() => props.catalogs.terrains as Row | undefined);
const abilityCatalog = computed<Row | undefined>(() => props.catalogs.abilities as Row | undefined);
const classRows = computed<Row[]>(() => classCatalog.value?.classes ?? []);
const personRows = computed<Row[]>(() => personCatalog.value?.characters ?? []);
const terrainRows = computed<Row[]>(() => terrainCatalog.value?.terrains ?? []);
const actorKind = ref<'classes' | 'generals' | 'other'>('classes');
const targetKind = ref<'classes' | 'generals' | 'other'>('classes');
const actorSearch = ref(''); const targetSearch = ref('');
const actorPersonId = ref(''); const targetPersonId = ref('');
const actorClassId = ref('3'); const targetClassId = ref('3');
const actorVariant = ref(0); const targetVariant = ref(0);
const actorPortraitVariant = ref(0);
const terrainId = ref('terrain-00'); const effectId = ref('');
const mode = ref<'move' | 'face'>('move'); const physicalOutcome = ref<'hit' | 'critical' | 'dodge'>('hit');
const soundEnabled = ref(true); const loop = ref(false); const speed = ref(1);
const actor = ref<Point>({ x: 2, y: 2, facing: 'east' });
const target = ref<Point>({ x: 3, y: 2, facing: 'west' });
const status = ref('載入已確認的兵種、影格與映射。');
const selectedFrame = ref(0); const playing = ref(false);
const unitActionsReady = ref(false); const terrainReady = ref(false);
const effectLoaded = ref(false);
const actorPortrait = ref<string | undefined>(); const actorRange = ref<string | undefined>();
const movementFrames = new Map<string, Uint8Array[]>();
let actorMov: Uint8Array[] | undefined; let targetMov: Uint8Array[] | undefined;
let actorSpc: Uint8Array[] | undefined; let targetSpc: Uint8Array[] | undefined;
let actorAtk: Uint8Array[] | undefined; let targetAtk: Uint8Array[] | undefined;
let currentEffect: Row | undefined; let effectStatus = 0;
let terrain: Row | undefined; let palette = new Uint8Array(); let lookup = new Uint8Array();
let currentAction: Row | null = null; let generation = 0; let effectGeneration = 0; let movementGeneration = 0; let physicalGeneration = 0;
const effectCache = new Map<number, Row>();
const peopleLookup = computed(() => new Map(personRows.value.map(person => [person.ordinal, person])));
const selectedActorPerson = computed(() => personRows.value.find(row => String(row.ordinal) === actorPersonId.value));
const selectedTargetPerson = computed(() => personRows.value.find(row => String(row.ordinal) === targetPersonId.value));
const actorPortraitVariants = computed<Row[]>(() => {
  const classEntry = mappingData.value?.classes?.find((row: Row) => row.classId === actorClass('actor'));
  const ordinal = actorOrdinal('actor') ?? classEntry?.displayPersonOrdinal;
  return mappingData.value?.people?.find((row: Row) => row.ordinal === ordinal)?.portrait?.variants ?? [];
});
const genericClasses = computed(() => classRows.value.filter(row => {
  const visual = mappingData.value?.classes?.find((item: Row) => item.classId === row.classId);
  const readers = [[0x43fc48, 258120, 129], [4221476, 24100, 81], [4221557, 24181, 786]];
  const readersConfirmed = readers.every(([va, offset, length]) => mappingData.value?.evidence?.some((e: Row) =>
    e.va === va && e.offset === offset && e.length === length && String(e.sourcePath).endsWith('/新三国曹操传.exe')
    && e.sourceSha256 === EXE_SHA && e.status === 'CONFIRMED_STATIC_READER' && typeof e.hex === 'string'
    && /^[0-9a-f]+$/i.test(e.hex) && e.hex.length === length * 2));
  const base = visual?.visualBase;
  const entries = Number.isInteger(base) && base < 34 ? [base * 3, base * 3 + 1, base * 3 + 2]
    : Number.isInteger(base) && base >= 34 ? [base + 68] : [];
  const evidence = visual?.evidence;
  const sameEntries = (value: unknown) => Array.isArray(value) && value.length === entries.length && value.every((n, i) => n === entries[i]);
  return readersConfirmed && row.classId >= 3 && row.classId <= 50 && Number.isInteger(base) && base >= 0 && base < 40
    && visual?.displayPersonOrdinal === null && visual?.displayPersonName === null
    && !mappingData.value?.personOverrides?.some((rule: Row) => rule.ordinal === null)
    && visual?.status === 'CONFIRMED_STATIC_CLASS_FALLBACK'
    && String(evidence?.sourcePath).endsWith('/新三国曹操传.exe') && evidence?.sourceSha256 === EXE_SHA
    && evidence?.offsetSpace === 'file' && evidence?.offset === 23888 + row.classId * 4 && evidence?.length === 4
    && evidence?.decodedValue === base && evidence?.hex === `c645${(0xc4 + row.classId).toString(16)}${base.toString(16).padStart(2, '0')}`
    && entries.length > 0 && entries.every(entry => entry >= 0 && entry <= 107)
    && sameEntries(visual?.conditionalUnitMovEntries) && sameEntries(visual?.displayUnitMovEntries);
}));
function peopleOf(kind: 'generals' | 'other', term: string) {
  const query = term.trim().toLocaleLowerCase();
  return personRows.value.filter(row => (kind === 'generals' ? row.entityIdentity === 'CONFIRMED_PERSONAL_HISTORY_PAGE_INDEX' : row.entityIdentity === 'UNKNOWN_MIXED_DATA_TABLE_ENTRY')
    && (!query || `${row.name} ${row.baseClass?.name ?? ''}`.toLocaleLowerCase().includes(query)));
}
const actorPeople = computed(() => actorKind.value === 'classes' ? [] : peopleOf(actorKind.value, actorSearch.value));
const targetPeople = computed(() => targetKind.value === 'classes' ? [] : peopleOf(targetKind.value, targetSearch.value));
const effects = computed<Row[]>(() => {
  const mappings = mappingData.value, abilities = abilityCatalog.value?.abilities ?? [];
  if (!mappings) return [];
  const options = abilities.map((row: Row) => {
    const index = row.effectStatus === 'CONFIRMED' && typeof row.effectId === 'string' ? Number(row.effectId.replace('meff-entry-', ''))
      : Number.isInteger(row.effectEvidence?.selector) && row.effectEvidence.selector >= 100 && row.effectEvidence.selector <= 108 ? row.effectEvidence.selector : null;
    return { id: row.id, abilityId: row.abilityId, name: row.name?.text ?? row.name ?? `技能 ${row.abilityId}`, effectEntryIndex: index, unmapped: false };
  });
  const named = new Set(options.map(row => row.effectEntryIndex).filter(Number.isInteger));
  options.push(...(mappings.effects ?? []).filter((row: Row) => !named.has(row.entryIndex)).map((row: Row) => ({ id: `effect-${row.entryIndex}`, abilityId: null, name: `Meff ${row.entryIndex} · 技能名稱未確認`, effectEntryIndex: row.entryIndex, unmapped: true })));
  return options.filter(row => !(mappings.weatherEntries ?? []).includes(row.effectEntryIndex));
});
const selectedEffect = computed(() => effects.value.find(row => row.id === effectId.value));
const effectCanPlay = computed(() => {
  const row = mappingData.value?.effects?.find((item: Row) => item.entryIndex === selectedEffect.value?.effectEntryIndex);
  return Boolean(row?.visualEligible && terrainReady.value && unitActionsReady.value && effectLoaded.value);
});
const mappingReady = computed(() => Boolean(mappingData.value?.classes?.length === 53 && mappingData.value?.unitEntries?.length === 151));
function resolveAsset(path: string | undefined): LocatedAsset | undefined {
  if (!path || !props.project) return undefined;
  const normalized = path.replace(/^\/+/, '');
  const id = normalized.startsWith('t020:') || normalized.startsWith('t029:') ? normalized : `t020:${normalized}`;
  for (const manifest of props.manifests) {
    const file = manifest.files.find(row => row.id === id || row.path === normalized || row.path === `data/${normalized}`);
    const descriptor = props.project.assetPackages.find(row => row.packageName === manifest.packageName);
    if (!file || !descriptor) continue;
    const layer = manifest.packageName === '@ekd5/game-base-assets' ? 'core-default' : props.project.mode === 'draft' ? 'project-override' : 'project-base';
    return locateAsset(manifest, file.id, descriptor.baseUrl, layer);
  }
  return undefined;
}
async function loadBytes(path: string): Promise<Uint8Array> {
  const record = resolveAsset(path); if (!record) throw new Error(`素材沒有登記在已安裝套件：${path}`); return fetchVerifiedAsset(record);
}
function loadAudio() {
  return createAudioCuePlayer({ loadBytes: async id => {
    const file = props.manifests.flatMap(m => m.files).find(row => row.id === id);
    if (!file) throw new Error(`找不到音效資產 ${id}`);
    const record = resolveAsset(file.id); if (!record) throw new Error(`找不到音效 URL ${id}`);
    return fetchVerifiedAsset(record);
  }, onError: error => { status.value = `音效未能播放：${error.message}；動畫仍可檢視。`; } });
}
const effectAudio = loadAudio(); const attackAudio = loadAudio(); const impactAudio = loadAudio(); const pulseAudio = loadAudio(); const moveAudio = loadAudio();
const player = createFramePlayer({ onFrame(index, position) {
  selectedFrame.value = index; playing.value = true; drawField(index);
  if (currentAction?.kind === 'effect' && currentEffect) void effectAudio.frame(index, position.cycle, position.positionMs, currentEffect.frameDurationMs, player.speed);
  if (currentAction?.kind === 'physical') {
    const impactAt = currentAction.profile.impactSound.cueSteps[0];
    const pulseAt = currentAction.profile.pulseSound?.cueSteps?.[0];
    if (index >= impactAt) { attackAudio.stop(); pulseAudio.stop(); void impactAudio.frame(index, position.cycle, position.positionMs, 50, player.speed); }
    else if (pulseAt !== undefined && index >= pulseAt) { attackAudio.stop(); impactAudio.stop(); void pulseAudio.frame(index, position.cycle, position.positionMs, 50, player.speed); }
    else { impactAudio.stop(); pulseAudio.stop(); void attackAudio.frame(index, position.cycle, position.positionMs, 50, player.speed); }
  }
}, onStop() {
  playing.value = false; selectedFrame.value = 0; effectAudio.stop(); attackAudio.stop(); impactAudio.stop(); pulseAudio.stop(); moveAudio.stop();
  const previous = currentAction; currentAction = null;
  if (previous?.kind === 'physical') { actor.value = { ...actor.value, facing: previous.actorFacing }; target.value = { ...target.value, facing: previous.targetFacing }; }
  if (previous?.kind === 'move') {
    actor.value = { ...actor.value, x: previous.toX, y: previous.toY };
    void moveAudio.frame(0, 0, 0, 1, 1);
    if (viewMode.value === 'ordinary' && flowStep.value === 'move') {
      flowStep.value = 'command'; flowMessage.value = '移動已完成。請選指令；此固定案例的移動路徑與取消去向是網頁操作決定。';
    }
  }
  if (previous?.kind === 'physical' && viewMode.value === 'ordinary' && flowStep.value === 'animation') {
    flowStep.value = 'boundary';
    flowMessage.value = '已播放來源確認的普通命中影格與演出 cue。此案例的亂數與完整結算輸入未核，HP／MP／經驗不寫入；流程在此停止。';
  }
  drawField(0);
} });

function unitEntry(classId: number, ordinal: number | null, variant: number) { return resolveVisualEntry(mappingData.value, classId, ordinal, variant); }
async function loadUnit(kind: 'mov' | 'spc' | 'atk', classId: number, ordinal: number | null, variant: number): Promise<Uint8Array[]> {
  const entry = unitEntry(classId, ordinal, variant), key = `${kind}:${entry}`;
  if (movementFrames.has(key)) return movementFrames.get(key)!;
  const mappings = mappingData.value!;
  const reference = kind === 'mov' ? mappings.unitEntries?.find((row: Row) => row.entryIndex === entry)
    : mappings.actionEntries?.find((row: Row) => row.entryIndex === entry && row.kind === kind);
  if (!reference || !new RegExp(`^render-units/${kind}-\\d{3}\\.json$`).test(reference.file)) throw new Error(`缺少 ${kind} entry ${entry} 已確認圖組引用`);
  const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await loadBytes(reference.file)));
  const width = kind === 'atk' ? 64 : 48, expectedFrames = kind === 'mov' ? 11 : kind === 'atk' ? 12 : 5;
  if (data.entryIndex !== entry || data.width !== width || data.height !== width || data.frames?.length !== expectedFrames
    || !data.frames.every((frame: Row, index: number) => frame.frameIndex === index)) throw new Error(`${kind} entry ${entry} 尺寸或影格索引不符`);
  const decoded = data.frames.map((frame: Row) => bytesFromHex(frame.hex, width * width));
  if (decoded.some(frame => frame.some(pixel => pixel >= 174))) throw new Error('圖組像素超出已確認共用色盤範圍');
  movementFrames.set(key, decoded); return decoded;
}
function actorOrdinal(side: 'actor' | 'target') { const kind = side === 'actor' ? actorKind.value : targetKind.value; return kind === 'classes' ? null : Number(side === 'actor' ? actorPersonId.value : targetPersonId.value); }
function actorClass(side: 'actor' | 'target') { return Number(side === 'actor' ? actorClassId.value : targetClassId.value); }
async function refreshUnits() {
  const token = ++generation; stop(false); unitActionsReady.value = false; actorMov = targetMov = actorSpc = targetSpc = actorAtk = targetAtk = undefined; drawField(0);
  if (!mappingReady.value) { status.value = '等待完整兵種、影格與映射資料。'; return; }
  const a = { classId: actorClass('actor'), ordinal: actorOrdinal('actor'), variant: actorVariant.value };
  const t = { classId: actorClass('target'), ordinal: actorOrdinal('target'), variant: targetVariant.value };
  try {
    const [movA, movT] = await Promise.all([loadUnit('mov', a.classId, a.ordinal, a.variant), loadUnit('mov', t.classId, t.ordinal, t.variant)]);
    if (token !== generation) return;
    actorMov = movA; targetMov = movT; drawField(0);
    const actionResults = await Promise.allSettled([loadUnit('spc', a.classId, a.ordinal, a.variant), loadUnit('spc', t.classId, t.ordinal, t.variant), loadUnit('atk', a.classId, a.ordinal, a.variant), loadUnit('atk', t.classId, t.ordinal, t.variant)]);
    if (token !== generation) return;
    [actorSpc, targetSpc, actorAtk, targetAtk] = actionResults.map(row => row.status === 'fulfilled' ? row.value : undefined);
    unitActionsReady.value = actionResults.every(row => row.status === 'fulfilled');
    status.value = actionResults.some(row => row.status === 'rejected') ? '行走素材已載入；部分攻防影格不可用，相關演出停用。' : '已載入雙方外觀與四向素材；攻防分支僅為固定結果樣本，不計算傷害。';
    updateActorArt(); drawField(0);
    await refreshMovementSound();
  } catch (error) { if (token === generation) status.value = `兵種外觀載入失敗：${error instanceof Error ? error.message : String(error)}`; }
}
function updateActorArt() {
  const mapping = mappingData.value;
  const ordinal = actorOrdinal('actor') ?? mapping?.classes?.find((row: Row) => row.classId === actorClass('actor'))?.displayPersonOrdinal;
  const person = mapping?.people?.find((row: Row) => row.ordinal === ordinal);
  const variants = person?.portrait?.variants ?? [];
  const portrait = variants[actorPortraitVariant.value] ?? person?.portrait;
  actorPortrait.value = portrait?.imageFile;
  const cls = mapping?.classDetails?.find((row: Row) => row.classId === actorClass('actor'));
  actorRange.value = cls?.attackPattern?.imageFile;
}

async function refreshMovementSound() {
  const token = ++movementGeneration; moveAudio.dispose();
  const soundTerrainId = Number(/^terrain-(\d+)$/.exec(terrainId.value)?.[1]);
  if (!Number.isInteger(soundTerrainId)) return;
  const row = mappingData.value?.movementSounds?.find((item: Row) => item.classId === actorClass('actor'))?.terrains?.find((item: Row) => item.terrainId === soundTerrainId);
  if (!row?.file || row.evidenceStatus === 'UNKNOWN' || !row.cueSteps?.length) return;
  const asset = resolveAsset(row.file); if (!asset) return;
  try { if (token === movementGeneration) await moveAudio.load({ assetId: asset.id, mimeType: 'audio/wav', cueFrames: row.cueSteps }); }
  catch (error) { if (token === movementGeneration) status.value += ` 移動音效不可用：${error instanceof Error ? error.message : String(error)}`; }
}

function paintField(phase: number): Uint8Array | undefined {
  if (!terrain || !palette.length || !actorMov || !targetMov) return undefined;
  const size = fieldPixels.value;
  const field = new Uint8Array(size * size);
  const sourceTile = terrain.tile ?? terrain.foreground;
  if (sourceTile) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) field[y * size + x] = sourceTile[(y % 48) * 48 + x % 48];
  if (currentAction?.kind === 'physical') {
    const attacker = currentAction.reverse ? target.value : actor.value, defender = currentAction.reverse ? actor.value : target.value;
    const areaId = mappingData.value?.physicalAreas?.classes?.find((row: Row) => row.classId === currentAction.profile.classId)?.areaId ?? 0;
    if (areaId) stampPhysicalArea(field, physicalAreaCells(areaId, attacker, defender, fieldCells.value, fieldCells.value), 48, size, size);
  }
  for (const [side, unit, frames, reactionFrames, attackFrames] of [
    ['actor', actor.value, actorMov, actorSpc, actorAtk], ['target', target.value, targetMov, targetSpc, targetAtk],
  ] as const) {
    const isActor = side === 'actor'; let pixels: Uint8Array; let width = 48; let mirror = CARDINAL_FACING[unit.facing].mirror; let dx = 0, dy = 0;
    if (currentAction?.kind === 'physical') {
      const attacker = currentAction.reverse ? target.value : actor.value;
      const pose = physicalPoseAt(currentAction.profile, phase, attacker.facing); const attacking = currentAction.reverse ? !isActor : isActor;
      if (attacking) {
        const source = pose.actor.kind === 'atk' ? attackFrames : frames;
        if (!source) continue; pixels = source[pose.actor.frame]; width = pose.actor.width; mirror = pose.actor.mirror;
        for (const amount of pose.actorBrightening) pixels = brightenPlane(pixels, palette, lookup, amount);
      } else if (pose.targetReacting && reactionFrames) {
        pixels = reactionFrames[pose.targetFrame]; mirror = pose.targetMirror;
        if (pose.targetBrightness) pixels = brightenPlane(pixels, palette, lookup, pose.targetBrightness);
        if (pose.targetFlash) pixels = adjustPlaneChannels(pixels, palette, lookup, 15, 15, 4);
        const direction = CARDINAL_FACING[attacker.facing]; dx = direction.dx * pose.targetDisplacement; dy = direction.dy * pose.targetDisplacement;
      } else pixels = frames[CARDINAL_FACING[unit.facing].frames[0]];
    } else {
      const direction = CARDINAL_FACING[unit.facing];
      const reaction = currentAction?.kind === 'effect' && isActor === !!currentAction.reverse
        ? resolveReactionFrame(unit.facing, effectStatus, effectStatus) : null;
      const reacting = Boolean(reaction && currentEffect?.steps.slice(0, phase + 1).some((step: Row) => step.cueByteRaw === 1));
      if (reacting && reactionFrames) { pixels = reactionFrames[reaction!.frame]; mirror = reaction!.mirror; }
      else pixels = frames[direction.frames[isActor && currentAction?.kind !== 'effect' ? phase % 2 : 0]];
      if (currentAction?.kind === 'move' && isActor) {
        const fraction = (phase + 1) / 2;
        dx = Math.round((currentAction.toX - unit.x) * 48 * fraction); dy = Math.round((currentAction.toY - unit.y) * 48 * fraction);
      }
    }
    const x = unit.x * 48 - (width - 48) / 2 + dx, y = unit.y * 48 - (width - 48) / 2 + dy;
    stampPlane(field, size, size, pixels, width, width, x, y, { mirror });
  }
  if (currentAction?.kind === 'effect' && currentEffect) {
    const step = currentEffect.steps[phase];
    if (step) {
      const recipient = currentAction.reverse ? actor.value : target.value;
      const x = recipient.x * 48 + 24 - Math.floor(currentEffect.width / 2) + step.xRawSignedLE;
      const y = recipient.y * 48 + 24 - Math.floor(currentEffect.height / 2) + step.yRawSignedLE;
      stampPlane(field, size, size, currentEffect.pixels[step.imageIndex], currentEffect.width, currentEffect.height, x, y,
        { blend: (source, background, offset) => compositeEffectIndex(currentEffect!, step, source, background, offset, palette, lookup) });
    }
  }
  return field;
}
function drawField(phase = selectedFrame.value) {
  const board = canvas.value; if (!board) return;
  const size = fieldPixels.value;
  if (board.width !== size || board.height !== size) { board.width = size; board.height = size; }
  const ctx = board.getContext('2d'); if (!ctx) return;
  const field = paintField(phase);
  if (!field) { ctx.fillStyle = '#dfe6e9'; ctx.fillRect(0, 0, size, size); ctx.strokeStyle = '#89969c';
    for (let i = 0; i <= fieldCells.value; i++) { ctx.beginPath(); ctx.moveTo(i * 48, 0); ctx.lineTo(i * 48, size); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, i * 48); ctx.lineTo(size, i * 48); ctx.stroke(); }
    for (const [unit,label,fill] of [[actor.value,'我','#a53b38'],[target.value,'目','#285d91']] as const) { ctx.fillStyle=fill;ctx.beginPath();ctx.arc(unit.x*48+24,unit.y*48+24,9,0,Math.PI*2);ctx.fill();ctx.fillStyle='#fff';ctx.textAlign='center';ctx.font='bold 10px sans-serif';ctx.fillText(label,unit.x*48+24,unit.y*48+28); }
    return; }
  ctx.putImageData(new ImageData(indexedRgba(field, palette, !terrain?.tile), size, size), 0, 0);
}

async function chooseTerrain() {
  stop(false); terrainReady.value = false;
  const row = terrainRows.value.find(item => item.id === terrainId.value);
  const indexed = mappingData.value?.terrains?.find((item: Row) => item.id === row?.id);
  if (!indexed) { terrain = undefined; status.value = `所選地形 ${row?.name ?? terrainId.value} 沒有索引外觀映射。`; drawField(); return; }
  terrain = { ...indexed, tile: indexed.tileHex ? bytesFromHex(indexed.tileHex, 2304) : null,
    foreground: indexed.foreground?.frames?.[0]?.hex ? bytesFromHex(indexed.foreground.frames[0].hex, 2304) : null };
  const pal = mappingData.value?.palettes?.find((item: Row) => item.mapIndex === indexed.paletteMapIndex) ?? mappingData.value?.palettes?.[0];
  palette = pal?.nibblesHex ? bytesFromHex(pal.nibblesHex, 768) : new Uint8Array();
  lookup = palette.length === 768 ? createPaletteLookup(palette) : new Uint8Array();
  terrainReady.value = Boolean(terrain.tileHex && palette.length === 768);
  if (!terrain.tile) status.value = '此地形只有已列前景樣本；底圖未知，停用需要底圖的特效。';
  else status.value = `${row.name} · ${fieldCells.value * fieldCells.value}格地形已繪製。${indexed.foreground ? '前景已列，未合成到未知地圖。' : ''}`;
  drawField(); await refreshMovementSound();
}

function command(direction: Facing) {
  if (!actorMov || player.active) return;
  actor.value = { ...actor.value, facing: direction }; moveAudio.stop();
  if (mode.value === 'face') { drawField(); return; }
  if (!canMove(actor.value, target.value, direction, fieldCells.value, fieldCells.value)) { status.value = `不能越出${fieldCells.value}×${fieldCells.value}場地或與目標重疊。`; drawField(); return; }
  const { dx, dy } = CARDINAL_FACING[direction]; currentAction = { kind: 'move', toX: actor.value.x + dx, toY: actor.value.y + dy };
  player.start(2, mappingData.value?.unitTiming?.frameDurationMs ?? 100, loop.value);
}
function stop(commit = false) {
  ++physicalGeneration;
  if (!commit && currentAction?.kind === 'move') currentAction = null;
  player.stop(); effectAudio.stop(); attackAudio.stop(); impactAudio.stop(); pulseAudio.stop(); moveAudio.stop();
}
function reset() { stop(false); actor.value = { x: 2, y: 2, facing: 'east' }; target.value = { x: 3, y: 2, facing: 'west' }; status.value = '場地已重設。'; drawField(); }
function targetFront() {
  stop(false); const { dx, dy } = CARDINAL_FACING[actor.value.facing], x = actor.value.x + dx, y = actor.value.y + dy;
  if (x < 0 || x >= fieldCells.value || y < 0 || y >= fieldCells.value) { status.value = '正前方超出場地，請先調整位置或面向。'; return; }
  target.value = { x, y, facing: ({ north: 'south', south: 'north', east: 'west', west: 'east' } as const)[actor.value.facing] }; drawField();
}
async function playPhysical(reverse = false): Promise<boolean> {
  if (!actorMov || !targetMov || !actorAtk || !targetAtk || !actorSpc || !targetSpc || player.active) { status.value = '物理演出素材尚未就緒。'; return false; }
  const attacker = reverse ? target.value : actor.value, defender = reverse ? actor.value : target.value;
  const dx = defender.x - attacker.x, dy = defender.y - attacker.y;
  const facing = (Object.entries(CARDINAL_FACING).find(([, dir]) => dir.dx === dx && dir.dy === dy)?.[0] ?? null) as Facing | null;
  if (!facing || (!reverse && attacker.facing !== facing)) { status.value = '命中分支需目標位於正前方相鄰格；先調整面向或使用「目標放到正前方」。'; return false; }
  stop(false); const profileBase = mappingData.value?.physicalProfiles?.find((row: Row) => row.classId === actorClass(reverse ? 'target' : 'actor'));
  if (!profileBase || !['CONFIRMED_SINGLE_TARGET_NONCRITICAL_POSITIVE_REACTION_ONLY', 'CONFIRMED_SINGLE_TARGET_CRITICAL_REACTION_ONLY', 'CONFIRMED_SINGLE_TARGET_DODGE_REACTION_ONLY'].includes(profileBase.status)) { status.value = '兵種物理演出來源狀態不支援所選結果。'; return false; }
  const token = ++physicalGeneration;
  const profile = withPhysicalOutcome(profileBase, physicalOutcome.value); const savedActorFacing = actor.value.facing, savedTargetFacing = target.value.facing;
  attacker.facing = facing; defender.facing = ({ north: 'south', south: 'north', east: 'west', west: 'east' } as const)[facing];
  currentAction = { kind: 'physical', reverse, profile, actorFacing: savedActorFacing, targetFacing: savedTargetFacing };
  const audioCues = [profile.attackSound, profile.impactSound, profile.pulseSound].filter(Boolean);
  try {
    await Promise.all(audioCues.map(async cue => { const asset = resolveAsset(cue.file); if (asset) await (cue === profile.attackSound ? attackAudio : cue === profile.impactSound ? impactAudio : pulseAudio).load({ assetId: asset.id, mimeType: 'audio/wav', cueFrames: cue.cueSteps }); }));
  } catch { status.value = '音效載入失敗；演出仍可逐格檢視。'; }
  if (token !== physicalGeneration) return false;
  player.start(physicalPhaseSequence(profile).length, 50, loop.value);
  status.value = `${physicalOutcome.value === 'hit' ? '普通命中' : physicalOutcome.value === 'critical' ? '暴擊' : '閃避／零傷害'}固定分支試看；不計算機率、傷害或扣血。`;
  return true;
}

async function selectEffect() {
  stop(false); effectAudio.dispose(); effectLoaded.value = false; currentEffect = undefined; effectStatus = 0; const token = ++effectGeneration;
  const option = selectedEffect.value;
  const meta = mappingData.value?.effects?.find((row: Row) => row.entryIndex === option?.effectEntryIndex);
  if (!meta?.visualEligible || !terrain?.tile || !actorSpc || !targetSpc) { status.value = '所選技能沒有完整已確認特效路徑，或底圖／目標姿勢缺失；不以單一圖層替代。'; return; }
  try {
    let effect = effectCache.get(meta.entryIndex);
    if (!effect) { effect = prepareEffectData(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await loadBytes(meta.file))), meta.entryIndex); effectCache.set(meta.entryIndex, effect); }
    if (token !== effectGeneration) return;
    currentEffect = effect;
    effectLoaded.value = true;
    effectStatus = mappingData.value?.abilityReactions?.find((row: Row) => row.abilityId === option.abilityId)?.configuredStatus ?? 0;
    const sound = effect.sound;
    if (sound?.file && sound.status === 'CONFIRMED_HEADER_SOUND_PATH') {
      const asset = resolveAsset(sound.file); if (asset) await effectAudio.load({ assetId: asset.id, mimeType: 'audio/wav', cueFrames: sound.cueSteps });
    }
    if (token === effectGeneration) status.value = effect.kind === 'mcall' ? '複合施法主圖層及已確認cue可播放；前後輔助階段與結果未確認。' : '特效主圖層、目標設定姿勢與已確認cue可播放；不判定異常狀態或結果。';
  } catch (error) { if (token === effectGeneration) status.value = `特效載入失敗：${error instanceof Error ? error.message : String(error)}`; }
}
function playEffect(reverse = false) {
  if (!currentEffect || !effectCanPlay.value || player.active) return;
  stop(false); currentAction = { kind: 'effect', reverse }; player.start(currentEffect.steps.length, currentEffect.frameDurationMs, loop.value);
}
function playUnit() { if (!actorMov || player.active) return; stop(false); currentAction = { kind: 'unit' }; player.start(2, mappingData.value?.unitTiming?.frameDurationMs ?? 100, loop.value); }
function resetOrdinaryFlow() {
  stop(false); ++effectGeneration; ++movementGeneration;
  actorKind.value = 'generals'; actorPersonId.value = '0'; actorClassId.value = '0'; actorVariant.value = 0;
  targetKind.value = 'other'; targetPersonId.value = '187'; targetClassId.value = '40'; targetVariant.value = 2;
  terrainId.value = 'terrain-01';
  actor.value = { ...flowOrigin }; target.value = { x: 6, y: 5, facing: 'west' };
  physicalOutcome.value = 'hit'; loop.value = false;
  mode.value = 'move';
  flowStep.value = 'select';
  flowMessage.value = '固定案例：選取曹操，向東移動一格，再選攻擊與黃巾軍01。數值結算須有原檔與實際狀態證據。';
  drawField(0);
}
function switchMode(next: 'materials' | 'ordinary') {
  if (viewMode.value === next) return;
  stop(false);
  if (next === 'ordinary') {
    materialSnapshot = {
      actorKind: actorKind.value, targetKind: targetKind.value, actorPersonId: actorPersonId.value, targetPersonId: targetPersonId.value,
      actorClassId: actorClassId.value, targetClassId: targetClassId.value, actorVariant: actorVariant.value, targetVariant: targetVariant.value,
      actor: { ...actor.value }, target: { ...target.value }, terrainId: terrainId.value, physicalOutcome: physicalOutcome.value, loop: loop.value, mode: mode.value,
    };
    viewMode.value = next; resetOrdinaryFlow();
  } else {
    viewMode.value = next;
    if (materialSnapshot) {
      actorKind.value = materialSnapshot.actorKind; targetKind.value = materialSnapshot.targetKind;
      actorPersonId.value = materialSnapshot.actorPersonId; targetPersonId.value = materialSnapshot.targetPersonId;
      actorClassId.value = materialSnapshot.actorClassId; targetClassId.value = materialSnapshot.targetClassId;
      actorVariant.value = materialSnapshot.actorVariant; targetVariant.value = materialSnapshot.targetVariant;
      actor.value = { ...materialSnapshot.actor }; target.value = { ...materialSnapshot.target };
      terrainId.value = materialSnapshot.terrainId; physicalOutcome.value = materialSnapshot.physicalOutcome; loop.value = materialSnapshot.loop; mode.value = materialSnapshot.mode;
      materialSnapshot = null; drawField(0);
    }
  }
  void nextTick(() => drawField(0));
}
function flowSelectActor() {
  if (viewMode.value !== 'ordinary' || flowStep.value !== 'select' || player.active) return;
  flowStep.value = 'move'; flowMessage.value = '已選取曹操。向東移動一格；選取與移動時的點擊音效仍 UNKNOWN，不播放猜測 WAV。';
}
function flowMove(direction: Facing) {
  if (viewMode.value !== 'ordinary' || flowStep.value !== 'move' || player.active) return;
  if (!actorMov) { flowMessage.value = '行走影格尚未載入，請稍後重試。'; return; }
  if (direction !== 'east' || actor.value.x !== flowOrigin.x || actor.value.y !== flowOrigin.y) {
    flowMessage.value = '固定案例只核東移一格；其他移動距離與地形通行尚未閉合。'; return;
  }
  command(direction);
}
function flowCommand(choice: 'attack' | 'strategy' | 'item' | 'wait') {
  if (viewMode.value !== 'ordinary' || flowStep.value !== 'command') return;
  if (choice === 'attack') { flowStep.value = 'target'; flowMessage.value = '原 EXE 攻擊指令進入目標選取。請點黃巾軍01。'; return; }
  if (choice === 'wait') { flowStep.value = 'boundary'; flowMessage.value = '原指令視窗的待命分支已定位；本固定案例在此結束，回合後續尚未核。'; return; }
  flowMessage.value = choice === 'strategy' ? '策略入口已定位，技能可用性、目標與結算仍 UNKNOWN；本案例不執行。' : '道具入口已定位，清單、目標與結算仍 UNKNOWN；本案例不執行。';
}
function flowSelectTarget() {
  if (viewMode.value !== 'ordinary' || flowStep.value !== 'target' || player.active) return;
  flowStep.value = 'preview';
  flowMessage.value = '目標預覽卡的原生呼叫與橘色預計扣血繪法已定位；本案例尚無核實的即時 HP 與亂數輸入，因此不繪製虛構差額。';
}
async function flowPlayAttack() {
  if (viewMode.value !== 'ordinary' || flowStep.value !== 'preview') return;
  physicalOutcome.value = 'hit'; flowStep.value = 'animation';
  const started = await playPhysical(false);
  if (!started && flowStep.value === 'animation') { flowStep.value = 'preview'; flowMessage.value = status.value; }
}
function flowCancel() {
  if (viewMode.value !== 'ordinary') return;
  if (flowStep.value === 'move') { stop(false); flowStep.value = 'select'; flowMessage.value = '已取消選取，返回單位選取。此退回點是網頁操作決定。'; }
  else if (flowStep.value === 'command') {
    stop(false); actor.value = { ...flowOrigin }; drawField(0); flowStep.value = 'move';
    flowMessage.value = '已取消指令並還原本次移動，返回移動。原版是否還原移動仍 UNKNOWN；這是網頁操作決定。';
  } else if (flowStep.value === 'target') { flowStep.value = 'command'; flowMessage.value = '已取消目標選取，返回指令；原版目標選取可回傳 0xFF。'; }
  else if (flowStep.value === 'preview') { flowStep.value = 'target'; flowMessage.value = '已關閉目標預覽，返回目標選取；原版精確返回時點仍待追證。'; }
  else if (flowStep.value === 'animation') { stop(false); flowStep.value = 'boundary'; flowMessage.value = '已停止未結算的影格試看。沒有倒回任何已結算數值；要重新播放請重設。'; }
}
function onFlowContextMenu(event: MouseEvent) {
  if (viewMode.value !== 'ordinary' || !['move', 'command', 'target', 'preview', 'animation'].includes(flowStep.value)) return;
  event.preventDefault(); flowCancel();
}
function onFieldClick(event: MouseEvent) {
  if (viewMode.value !== 'ordinary' || !canvas.value) return;
  const bounds = canvas.value.getBoundingClientRect();
  const x = Math.floor((event.clientX - bounds.left) * fieldCells.value / bounds.width);
  const y = Math.floor((event.clientY - bounds.top) * fieldCells.value / bounds.height);
  if (x === actor.value.x && y === actor.value.y) flowSelectActor();
  else if (flowStep.value === 'move' && x === actor.value.x + 1 && y === actor.value.y) flowMove('east');
  else if (x === target.value.x && y === target.value.y) flowSelectTarget();
}
function onKey(event: KeyboardEvent) {
  if (viewMode.value === 'ordinary') {
    if (event.key === 'Escape' && (event.target as HTMLElement)?.closest?.('.operation-panel')) { event.preventDefault(); flowCancel(); }
    else if (event.key === 'ArrowRight' && flowStep.value === 'move' && (event.target as HTMLElement)?.closest?.('.operation-panel')) { event.preventDefault(); flowMove('east'); }
    return;
  }
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
  const key = ({ ArrowUp: 'north', ArrowDown: 'south', ArrowLeft: 'west', ArrowRight: 'east' } as Record<string, Facing>)[event.key];
  if (!key || (event.target as HTMLElement)?.closest?.('.combat-table-scroll,.feature-panel:not(.operation-panel)')) return;
  event.preventDefault(); command(key);
}
function onBlur() { stop(false); }
function onPageHide() { stop(false); effectAudio.dispose(); attackAudio.dispose(); impactAudio.dispose(); pulseAudio.dispose(); moveAudio.dispose(); }

watch(() => props.catalogs, () => {
  if (!mappingReady.value) return;
  if (!effects.value.some(row => row.id === effectId.value) && effects.value[0]) effectId.value = effects.value[0].id;
  void chooseTerrain(); void refreshUnits();
}, { immediate: true });
watch([terrainId], () => { if (mappingReady.value) void chooseTerrain(); });
watch([terrainReady, unitActionsReady, effectId], ([hasTerrain, hasUnitActions]) => {
  // Retry after the latest terrain and unit refresh finishes; either can supersede initial loading.
  if (mappingReady.value && hasTerrain && hasUnitActions) void selectEffect();
});
watch([actorKind, actorSearch], () => { if (actorKind.value !== 'classes' && !actorPeople.value.some(row => String(row.ordinal) === actorPersonId.value)) actorPersonId.value = String(actorPeople.value[0]?.ordinal ?? ''); });
watch([targetKind, targetSearch], () => { if (targetKind.value !== 'classes' && !targetPeople.value.some(row => String(row.ordinal) === targetPersonId.value)) targetPersonId.value = String(targetPeople.value[0]?.ordinal ?? ''); });
watch([actorClassId, actorPersonId, actorKind, actorVariant, targetClassId, targetPersonId, targetKind, targetVariant], () => { updateActorArt(); if (mappingReady.value) void refreshUnits(); });
watch(() => props.abilityId, abilityId => {
  if (!Number.isInteger(abilityId)) return;
  const option = effects.value.find(row => row.abilityId === abilityId);
  if (option) effectId.value = option.id;
});
watch([actorPersonId], () => { if (actorKind.value !== 'classes' && selectedActorPerson.value?.baseClass?.classId !== undefined) actorClassId.value = String(selectedActorPerson.value.baseClass.classId); });
watch([actorClassId, actorPersonId, actorKind], () => { actorPortraitVariant.value = 0; });
watch([actorPortraitVariant], () => updateActorArt());
watch([targetPersonId], () => { if (targetKind.value !== 'classes' && selectedTargetPerson.value?.baseClass?.classId !== undefined) targetClassId.value = String(selectedTargetPerson.value.baseClass.classId); });
watch([speed], () => { try { player.setSpeed(speed.value); } catch { speed.value = 1; } });
onMounted(() => { window.addEventListener('keydown', onKey); window.addEventListener('blur', onBlur); window.addEventListener('pagehide', onPageHide); drawField(); });
onUnmounted(() => { window.removeEventListener('keydown', onKey); window.removeEventListener('blur', onBlur); window.removeEventListener('pagehide', onPageHide); ++generation; ++effectGeneration; ++movementGeneration; player.dispose(); onPageHide(); });
</script>

<template>
  <section class="feature-panel operation-panel" aria-labelledby="battle-preview-title">
    <div class="feature-heading"><h2 id="battle-preview-title">{{ viewMode === 'ordinary' ? '普通戰鬥示範 · 10×10' : '5×5 素材場地' }}</h2></div>
    <div class="battle-mode-tabs" aria-label="場地模式">
      <button type="button" :aria-pressed="viewMode === 'materials'" @click="switchMode('materials')">素材預覽</button>
      <button type="button" :aria-pressed="viewMode === 'ordinary'" @click="switchMode('ordinary')">普通戰鬥 · 固定案例</button>
    </div>
    <S00BattleDemo v-if="viewMode === 'ordinary'" :catalogs="catalogs" :manifests="manifests" :project="project" />
    <div v-else class="battle-layout">
      <div class="battle-field">
        <label class="feature-label" for="battle-terrain">全場地形</label>
        <select id="battle-terrain" v-model="terrainId" class="feature-select" :disabled="viewMode === 'ordinary'"><option v-for="row in terrainRows" :key="row.id" :value="row.id">{{ row.name }}{{ row.sample ? '' : row.foreground ? ' · 原始前景' : ' · 缺代表圖' }}</option></select>
        <div class="battle-canvas-wrap" :class="{ 'battle-canvas-wrap--ordinary': viewMode === 'ordinary' }" @contextmenu="onFlowContextMenu">
          <canvas ref="canvas" class="field-board" :class="{ 'field-board--ordinary': viewMode === 'ordinary' }" :width="fieldPixels" :height="fieldPixels" role="img" :aria-label="viewMode === 'ordinary' ? '10×10 固定案例場地；點選曹操、移動格或黃巾軍01，也可使用指令視窗' : '5×5 場地；操作方向鍵或使用控制按鈕移動'" @click="onFieldClick" />
          <div v-if="viewMode === 'ordinary' && flowStep === 'command'" class="native-command-menu" role="group" aria-label="戰鬥指令選單">
            <button type="button" @click="flowCommand('attack')"><img :src="attackCommandIcon" alt=""><span>攻击</span><img :src="attackCommandIcon" alt=""></button>
            <button type="button" @click="flowCommand('strategy')"><img :src="strategyCommandIcon" alt=""><span>策略</span><img :src="strategyCommandIcon" alt=""></button>
            <button type="button" @click="flowCommand('item')"><img :src="itemCommandIcon" alt=""><span>道具</span><img :src="itemCommandIcon" alt=""></button>
            <button type="button" @click="flowCommand('wait')"><img :src="waitCommandIcon" alt=""><span>待命</span><img :src="waitCommandIcon" alt=""></button>
            <button type="button" @click="flowCancel"><span class="native-command-menu__icon-slot" aria-hidden="true"></span><span>取消</span><span class="native-command-menu__icon-slot" aria-hidden="true"></span></button>
          </div>
        </div>
        <p class="feature-note" role="status">{{ status }}</p>
        <p v-if="viewMode === 'ordinary' && flowStep === 'preview'" class="target-preview-card"><strong>黃巾軍01 · 目標預覽</strong><span>兵種：黃巾軍 · HP／MP：即時值 UNKNOWN</span><span>預計損傷／命中：UNKNOWN</span><span>橘色預計扣血段：繪法已定位，差額輸入未核，不顯示虛構血條。</span></p>
        <p v-if="viewMode === 'materials' && (actorPortrait || actorRange)" class="battle-art"><VerifiedAssetImage v-if="actorPortrait" :path="actorPortrait" :project="project" :manifests="manifests" alt="操作人物頭像" /><VerifiedAssetImage v-if="actorRange" :path="actorRange" :project="project" :manifests="manifests" alt="兵種攻擊範圍" /></p>
        <label v-if="viewMode === 'materials'" class="portrait-style-control" for="actor-portrait-style">頭像樣式
          <select id="actor-portrait-style" v-model.number="actorPortraitVariant" class="feature-select" :disabled="actorPortraitVariants.length <= 1">
            <option v-for="(variant, index) in actorPortraitVariants" :key="variant.imageFile ?? index" :value="index">{{ variant.label }}</option>
          </select>
        </label>
      </div>
      <div v-if="viewMode === 'ordinary'" class="battle-controls ordinary-controls" @contextmenu="onFlowContextMenu">
        <p class="feature-note">曹操（Data 人物 0）→ 黃巾軍01（Data 人物 187）· 草原固定案例。座標與一步移動是網頁操作決定；不是首戰可達性證明。</p>
        <p class="flow-step" role="status">階段：{{ { select:'選取單位', move:'移動', command:'指令選單', target:'選目標', preview:'目標預覽', animation:'攻擊影格', boundary:'證據邊界' }[flowStep] }}</p>
        <p class="feature-note">{{ flowMessage }}</p>
        <div class="feature-actions">
          <button v-if="flowStep === 'select'" type="button" @click="flowSelectActor">選取曹操</button>
          <button v-if="flowStep === 'move'" type="button" @click="flowMove('east')">向東移動一格</button>
          <p v-if="flowStep === 'command'" class="feature-note">原檔 dialog 279：場地上的直排指令視窗含攻击、策略、道具、待命、取消；圖示來自 Cmdicon.dll。策略與道具的後續效果仍 UNKNOWN。</p>
          <button v-if="flowStep === 'target'" type="button" @click="flowSelectTarget">選黃巾軍01</button>
          <button v-if="flowStep === 'preview'" type="button" @click="flowPlayAttack">播放普通命中影格（不結算）</button>
          <button v-if="!['select','command','boundary'].includes(flowStep)" type="button" @click="flowCancel">取消（右鍵／Esc）</button>
          <button type="button" @click="resetOrdinaryFlow">重設／重播案例</button>
        </div>
        <p class="unavailable-note">原 EXE 的受擊方 HP／MP 面板、攻擊方經驗面板與裝備經驗列已定位；固定案例的即時數值、原字形與輸入音效仍未核，不播放猜測音效或寫入數值。已確認影格只作有界演出。</p>
      </div>
      <div v-else class="battle-controls">
        <div class="battle-side-grid">
          <fieldset><legend>操作角色</legend>
            <label>角色類型<select v-model="actorKind" class="feature-select"><option value="classes">士兵／通用兵種</option><option value="generals">武將</option><option value="other">其他原資料</option></select></label>
            <label v-if="actorKind !== 'classes'">搜尋人物<input v-model="actorSearch" type="search" class="feature-select" placeholder="搜尋原名稱"></label>
            <label v-if="actorKind !== 'classes'">操作人物<select v-model="actorPersonId" class="feature-select"><option v-for="row in actorPeople" :key="row.ordinal" :value="String(row.ordinal)">{{ row.name }} · {{ row.baseClass?.name }}</option></select></label>
            <label>兵種外觀<select v-model="actorClassId" class="feature-select"><option v-for="row in actorKind === 'classes' ? genericClasses : classRows" :key="row.classId" :value="String(row.classId)">{{ row.name }}</option></select></label>
            <label>士兵外觀<select v-model.number="actorVariant" class="feature-select"><option :value="0">我軍</option><option :value="1">友軍</option><option :value="2">敵軍</option></select></label>
          </fieldset>
          <fieldset><legend>目標角色</legend>
            <label>角色類型<select v-model="targetKind" class="feature-select"><option value="classes">士兵／通用兵種</option><option value="generals">武將</option><option value="other">其他原資料</option></select></label>
            <label v-if="targetKind !== 'classes'">搜尋人物<input v-model="targetSearch" type="search" class="feature-select" placeholder="搜尋原名稱"></label>
            <label v-if="targetKind !== 'classes'">目標人物<select v-model="targetPersonId" class="feature-select"><option v-for="row in targetPeople" :key="row.ordinal" :value="String(row.ordinal)">{{ row.name }} · {{ row.baseClass?.name }}</option></select></label>
            <label>兵種外觀<select v-model="targetClassId" class="feature-select"><option v-for="row in targetKind === 'classes' ? genericClasses : classRows" :key="row.classId" :value="String(row.classId)">{{ row.name }}</option></select></label>
            <label>士兵外觀<select v-model.number="targetVariant" class="feature-select"><option :value="0">我軍</option><option :value="1">友軍</option><option :value="2">敵軍</option></select></label>
          </fieldset>
        </div>
        <label>操作方式<select v-model="mode" class="feature-select"><option value="move">移動一格</option><option value="face">只轉向</option></select></label>
        <div class="direction-pad" aria-label="移動／面向方向"><span></span><button type="button" @click="command('north')">↑</button><span></span><button type="button" @click="command('west')">←</button><span>方向</span><button type="button" @click="command('east')">→</button><span></span><button type="button" @click="command('south')">↓</button><span></span></div>
        <label>法術／特效<select v-model="effectId" class="feature-select"><option v-for="row in effects" :key="row.id" :value="row.id">{{ row.abilityId === null ? `未確認素材 · ${row.name}` : `技能 ${row.abilityId} · ${row.name}` }} · {{ mappingData?.effects?.find((item: Row) => item.entryIndex === row.effectEntryIndex)?.visualEligible ? '圖層已確認' : '圖層未確認' }}</option></select></label>
        <label>物理結果<select v-model="physicalOutcome" class="feature-select"><option value="hit">普通命中</option><option value="critical">暴擊</option><option value="dodge">閃避／零傷害</option></select></label>
        <div class="feature-actions">
          <button type="button" @click="playUnit">行走影格</button><button type="button" :disabled="!effectCanPlay" @click="playEffect()">法術／特效</button><button type="button" :disabled="!effectCanPlay" @click="playEffect(true)">被法術攻擊</button>
          <button type="button" :disabled="!unitActionsReady" @click="playPhysical(false)">主動攻擊</button><button type="button" :disabled="!unitActionsReady" @click="playPhysical(true)">被物理攻擊</button><button type="button" @click="targetFront">目標放到正前方</button>
          <button type="button" @click="player.playing ? (player.pause(), playing=false, effectAudio.pause(), attackAudio.pause(), impactAudio.pause(), pulseAudio.pause(), moveAudio.pause()) : (player.resume(), playing=true)">{{ playing ? '暫停' : '繼續' }}</button><button type="button" @click="player.step(); effectAudio.pause(); attackAudio.pause(); impactAudio.pause(); pulseAudio.pause(); moveAudio.pause()">逐格</button><button type="button" @click="stop(false)">停止</button><button type="button" @click="reset">重設位置</button>
          <label><input v-model="loop" type="checkbox">循環</label><label>速度<select v-model.number="speed" class="feature-select compact-select"><option :value="0.25">0.25×</option><option :value="0.5">0.5×</option><option :value="1">1×</option><option :value="2">2×</option></select></label><label><input v-model="soundEnabled" type="checkbox" @change="[effectAudio,attackAudio,impactAudio,pulseAudio,moveAudio].forEach(audio => audio.setEnabled(soundEnabled))">演出音效</label>
        </div>
        <p class="unavailable-note">物理為來源確認的固定命中／暴擊／閃避分支；不判定機率、命中、抵抗或傷害。法術只呈現可確認主圖層和 cue，不補造前後段。</p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.battle-layout { display:grid; grid-template-columns:minmax(240px,260px) minmax(0,1fr); gap:20px; align-items:start; }
.battle-layout--ordinary { grid-template-columns:minmax(0,480px) minmax(0,1fr); }
.battle-mode-tabs { display:flex; flex-wrap:wrap; gap:8px; margin:0 0 12px; }.battle-mode-tabs button { min-height:36px; padding:6px 12px; border:1px solid #aebbc5; border-radius:6px; background:#f6f8fa; color:#253746; font:inherit; cursor:pointer; }.battle-mode-tabs button[aria-pressed="true"] { border-color:#28689a; background:#e5f1fc; font-weight:700; }
.flow-step { margin:0; font-weight:700; }.ordinary-controls { align-content:start; }.ordinary-controls .feature-note { margin:0; }.target-preview-card { display:grid; gap:3px; margin:10px 0; padding:9px; border:1px solid #b4a687; background:#1b2420; color:#f6f2d8; font-size:.8rem; }.target-preview-card strong { color:#ffdc8a; }.target-preview-card span:last-child { color:#f8b070; }
.battle-field,.battle-controls { min-width:0; }.battle-controls { display:grid; gap:10px; }
.portrait-style-control { display:grid; min-width:0; gap:4px; margin:8px 0; font-size:.83rem; }
.field-board { display:block; width:min(240px,100%); height:auto; aspect-ratio:1; border:1px solid #697b87; image-rendering:pixelated; }
.field-board--ordinary { width:100%; }
.battle-canvas-wrap { width:min(240px,100%); overflow:hidden; }.battle-canvas-wrap--ordinary { position:relative; width:min(480px,100%); }
.native-command-menu { position:absolute; left:31%; top:30%; display:grid; box-sizing:border-box; width:82px; padding:3px 4px; border:1px solid #625b48; background:#f4f1e5; box-shadow:inset 0 0 0 1px #fff,1px 2px 2px #302a20; }
.native-command-menu button { display:grid; grid-template-columns:16px minmax(0,1fr) 16px; align-items:center; justify-items:center; box-sizing:border-box; min-height:24px; padding:2px 0; border:0; border-bottom:1px solid #b8b5a9; border-radius:0; background:transparent; color:#171712; font:9pt SimSun,"Noto Serif CJK SC",serif; text-align:center; white-space:nowrap; cursor:pointer; }
.native-command-menu button:last-child { border-bottom:0; }
.native-command-menu button:hover { background:#e7e3d1; }.native-command-menu button:active { background:#d7cfb4; }
.native-command-menu button:focus-visible { outline:2px solid #205dba; outline-offset:-2px; }
.native-command-menu img,.native-command-menu__icon-slot { display:block; width:16px; height:16px; }
.native-command-menu img { image-rendering:pixelated; }
.battle-art { display:flex; gap:8px; align-items:start; }.battle-art :deep(img) { max-width:64px; max-height:80px; object-fit:contain; image-rendering:pixelated; }
.battle-side-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }.battle-side-grid fieldset { display:grid; gap:8px; min-width:0; border:1px solid #d5dee4; border-radius:7px; }
.battle-side-grid label,.battle-controls>label { display:grid; min-width:0; gap:4px; font-size:.83rem; }
.direction-pad { display:grid; grid-template:repeat(3,36px)/repeat(3,minmax(35px,56px)); justify-content:start; align-items:center; justify-items:center; gap:4px; }
.direction-pad button,.feature-actions button { min-height:34px; padding:5px 10px; border:1px solid #aebbc5; border-radius:6px; background:#f6f8fa; color:#253746; font:inherit; cursor:pointer; }
.feature-actions { display:flex; flex-wrap:wrap; gap:7px; align-items:center; }.feature-actions label { display:inline-flex; align-items:center; gap:4px; font-size:.82rem; }.compact-select { width:92px; }
@media(max-width:700px) { .battle-layout,.battle-layout--ordinary { grid-template-columns:minmax(0,1fr); }.battle-side-grid { grid-template-columns:minmax(0,1fr); }.battle-canvas-wrap { margin-inline:auto; } }
</style>
