<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { createAudioCuePlayer, fetchVerifiedAsset, locateAsset, type AssetPackageManifest, type GameProjectDefinition, type LocatedAsset } from '@ekd5/game-core';
import { CARDINAL_FACING, bytesFromHex, indexedRgba, physicalPhaseSequence, physicalPoseAt, resolveVisualEntry, withPhysicalOutcome, type Facing } from './preview-render-logic';
import { advanceDemoMove, alive, applyDemoHit, beginDemoMove, beginEnemyTurn, cancelDemo, chooseDemoCommand, chooseDemoTarget, confirmDemoAction,
  createDemoBattle, currentHit, enemyAttack, finishDemoAction, finishDemoHit, finishEnemyAttack, finishEnemyHit, movement, nextEnemyPlan,
  directionTo, selectDemoUnit, selectedUnit, targetUnit, terrainAt, type Cell, type DemoCommand, type DemoHit, type DemoUnit } from './ordinary-battle-demo';
import attackIcon from '../assets/ordinary-command/attack.png';
import strategyIcon from '../assets/ordinary-command/strategy.png';
import itemIcon from '../assets/ordinary-command/item.png';
import waitIcon from '../assets/ordinary-command/wait.png';

type Row = Record<string, any>;
const props = defineProps<{ catalogs: Record<string, unknown>; manifests: AssetPackageManifest[]; project: GameProjectDefinition | undefined }>();
const panel = ref<HTMLElement>(); const board = ref<HTMLCanvasElement>();
const battle = ref(createDemoBattle()); const selected = computed(() => selectedUnit(battle.value));
const target = computed(() => targetUnit(battle.value)); const hoveredId = ref<string | null>(null);
const hovered = computed(() => battle.value.units.find(row => row.id === hoveredId.value && row.hp > 0));
const visibleCard = computed(() => hovered.value ?? selected.value);
const lastPair = computed(() => battle.value.lastPair?.map(id => battle.value.units.find(row => row.id === id)).filter(Boolean) as DemoUnit[] | undefined);
const confirmEnd = ref(false); const muted = ref(false); const loading = ref(true); const loadError = ref('');
const mapStatus = ref('S_00 map 0'); const speedMultiplier = ref(1); const cursor = ref<Cell | null>(null);
const mapping = computed<Row | undefined>(() => props.catalogs['render-mappings'] as Row | undefined);
const sprites = new Map<string, { mov: HTMLCanvasElement[]; atk: HTMLCanvasElement[]; spc: HTMLCanvasElement[] }>();
let mapImage: ImageBitmap | null = null; let runToken = 0;
let motion: { id: string; from: Cell; to: Cell; progress: number } | null = null;
let attackFrame: { hit: DemoHit; frame: number; profile: Row | null } | null = null;
let palette = new Uint8Array();

function locate(path: string): LocatedAsset | undefined {
  if (!props.project) return undefined;
  const normalized = path.replace(/^\/+/, '');
  const id = normalized.startsWith('t020:') ? normalized : `t020:${normalized}`;
  for (const manifest of props.manifests) {
    const file = manifest.files.find(row => row.id === id || row.path === normalized || row.path === `data/${normalized}`);
    const descriptor = props.project.assetPackages.find(row => row.packageName === manifest.packageName);
    if (!file || !descriptor) continue;
    const layer = manifest.packageName === '@ekd5/game-base-assets' ? 'core-default' : props.project.mode === 'draft' ? 'project-override' : 'project-base';
    return locateAsset(manifest, file.id, descriptor.baseUrl, layer);
  }
  return undefined;
}
async function verified(path: string): Promise<Uint8Array> {
  const item = locate(path); if (!item) throw new Error(`未安裝素材：${path}`);
  return fetchVerifiedAsset(item);
}
const attackAudio = createAudioCuePlayer({ loadBytes: async id => verified(id), onError: error => { loadError.value = `攻擊音效：${error.message}`; } });
const impactAudio = createAudioCuePlayer({ loadBytes: async id => verified(id), onError: error => { loadError.value = `受擊音效：${error.message}`; } });
const moveAudio = createAudioCuePlayer({ loadBytes: async id => verified(id), onError: error => { loadError.value = `移動音效：${error.message}`; } });

function toCanvas(pixels: Uint8Array, size: number): HTMLCanvasElement {
  const frame = document.createElement('canvas'); frame.width = frame.height = size;
  frame.getContext('2d')!.putImageData(new ImageData(indexedRgba(pixels, palette, true), size, size), 0, 0);
  return frame;
}
async function loadFrames(kind: 'mov' | 'atk' | 'spc', classId: number, ordinal: number, variant: number): Promise<HTMLCanvasElement[]> {
  const entry = resolveVisualEntry(mapping.value, classId, ordinal, variant);
  const rows = kind === 'mov' ? mapping.value?.unitEntries : mapping.value?.actionEntries;
  const row = rows?.find((item: Row) => item.entryIndex === entry && (kind === 'mov' || item.kind === kind));
  if (!row?.file) throw new Error(`缺少 ${kind} entry ${entry} 影格`);
  const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await verified(row.file)));
  const size = kind === 'atk' ? 64 : 48, count = kind === 'mov' ? 11 : kind === 'atk' ? 12 : 5;
  if (data.entryIndex !== entry || data.width !== size || data.height !== size || data.frames?.length !== count) throw new Error(`${kind} 影格結構不符`);
  return data.frames.map((frame: Row, index: number) => { if (frame.frameIndex !== index) throw new Error('影格順序不符'); return toCanvas(bytesFromHex(frame.hex, size * size), size); });
}
async function loadArt() {
  try {
    const pal = mapping.value?.palettes?.find((row: Row) => row.mapIndex === 0);
    palette = bytesFromHex(pal?.nibblesHex, 768);
    const map = await verified('images/maps/hm00.png');
    mapImage = await createImageBitmap(new Blob([map], { type: 'image/png' }));
    if (mapImage.width !== 960 || mapImage.height !== 960) throw new Error('S_00 地圖尺寸不符');
    for (const [key, classId, ordinal, variant] of [['cao', 0, 0, 0], ['ally', 40, 187, 1], ['enemy', 40, 187, 2]] as const) {
      const [mov, atk, spc] = await Promise.all([loadFrames('mov', classId, ordinal, variant), loadFrames('atk', classId, ordinal, variant), loadFrames('spc', classId, ordinal, variant)]);
      sprites.set(key, { mov, atk, spc });
    }
    loading.value = false; draw();
  } catch (error) { loading.value = false; loadError.value = error instanceof Error ? error.message : String(error); draw(); }
}
function spriteFor(unit: DemoUnit) { return sprites.get(unit.id === 'cao' ? 'cao' : unit.side === 'ally' ? 'ally' : 'enemy'); }
function facing(unit: DemoUnit, other?: DemoUnit): Facing {
  return other ? directionTo(unit, other) : unit.facing;
}
function drawSprite(ctx: CanvasRenderingContext2D, frame: HTMLCanvasElement | undefined, x: number, y: number, mirror = false) {
  if (!frame) return;
  ctx.save(); if (mirror) { ctx.translate(x + frame.width, y); ctx.scale(-1, 1); ctx.drawImage(frame, 0, 0); }
  else ctx.drawImage(frame, x, y); ctx.restore();
}
function draw() {
  const canvas = board.value; if (!canvas) return;
  const ctx = canvas.getContext('2d'); if (!ctx) return;
  ctx.clearRect(0, 0, 480, 480); ctx.imageSmoothingEnabled = false;
  if (mapImage) ctx.drawImage(mapImage, 240, 240, 480, 480, 0, 0, 480, 480);
  else { ctx.fillStyle = '#8a9a67'; ctx.fillRect(0, 0, 480, 480); }
  const state = battle.value;
  for (const cell of state.reachable) { ctx.fillStyle = 'rgba(47,111,222,.38)'; ctx.fillRect(cell.x * 48, cell.y * 48, 48, 48); }
  for (const cell of state.attackCells) { ctx.strokeStyle = 'rgba(220,53,39,.95)'; ctx.lineWidth = 4; ctx.strokeRect(cell.x * 48 + 2, cell.y * 48 + 2, 44, 44); }
  if (state.phase === 'unitSelected' && selected.value?.side === 'player' && cursor.value) {
    const path = movement(state, selected.value).paths.get(`${cursor.value.x},${cursor.value.y}`) ?? [];
    for (const cell of path) { ctx.fillStyle = 'rgba(246,207,65,.5)'; ctx.fillRect(cell.x * 48 + 14, cell.y * 48 + 14, 20, 20); }
  }
  for (const unit of alive(state)) {
    const art = spriteFor(unit), opponent = attackFrame?.hit.attackerId === unit.id ? state.units.find(row => row.id === attackFrame?.hit.defenderId) : undefined;
    let frame = art?.mov[CARDINAL_FACING[facing(unit, opponent)].frames[0]];
    let dx = 0, dy = 0;
    if (motion?.id === unit.id) { dx = (motion.to.x - motion.from.x) * 48 * motion.progress; dy = (motion.to.y - motion.from.y) * 48 * motion.progress; frame = art?.mov[CARDINAL_FACING[directionTo(motion.from, motion.to)].frames[Math.max(0, Math.min(1, Math.floor((motion.progress * 48 - 1) / 24)))]]; }
    if (attackFrame?.profile && (attackFrame.hit.attackerId === unit.id || attackFrame.hit.defenderId === unit.id)) {
      const attacker = state.units.find(row => row.id === attackFrame!.hit.attackerId)!, defender = state.units.find(row => row.id === attackFrame!.hit.defenderId)!;
      const profile = attackFrame.profile, pose = physicalPoseAt(profile, attackFrame.frame, facing(attacker, defender));
      if (unit.id === attacker.id) frame = (pose.actor.kind === 'atk' ? art?.atk : art?.mov)?.[pose.actor.frame];
      else if (pose.targetReacting) { frame = art?.spc[pose.targetFrame]; dx += CARDINAL_FACING[facing(attacker, defender)].dx * pose.targetDisplacement; dy += CARDINAL_FACING[facing(attacker, defender)].dy * pose.targetDisplacement; }
    }
    const size = frame?.width ?? 48;
    drawSprite(ctx, frame, unit.x * 48 - (size - 48) / 2 + dx, unit.y * 48 - (size - 48) / 2 + dy,
      attackFrame?.hit.attackerId === unit.id && attackFrame.profile ? physicalPoseAt(attackFrame.profile, attackFrame.frame, facing(unit, opponent)).actor.mirror : CARDINAL_FACING[facing(unit, opponent)].mirror);
    if (!frame) { ctx.fillStyle = unit.side === 'player' ? '#c34f43' : unit.side === 'ally' ? '#d2b543' : '#2d68a0'; ctx.beginPath(); ctx.arc(unit.x * 48 + 24, unit.y * 48 + 24, 12, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#202621'; ctx.fillRect(unit.x * 48 + 5, unit.y * 48 + 42, 38, 5);
    ctx.fillStyle = unit.side === 'enemy' ? '#de6658' : '#53b776'; ctx.fillRect(unit.x * 48 + 5, unit.y * 48 + 42, 38 * unit.hp / unit.maxHp, 5);
    if (unit.acted) { ctx.fillStyle = 'rgba(30,30,30,.38)'; ctx.fillRect(unit.x * 48, unit.y * 48, 48, 48); }
    if (state.selectedId === unit.id || hoveredId.value === unit.id) { ctx.strokeStyle = '#fff0a6'; ctx.lineWidth = 2; ctx.strokeRect(unit.x * 48 + 1, unit.y * 48 + 1, 46, 46); }
  }
  if (attackFrame && !attackFrame.profile) { ctx.fillStyle = 'rgba(25,20,20,.72)'; ctx.fillRect(80, 10, 320, 32); ctx.fillStyle = '#fff'; ctx.font = '18px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('示範結算（原演出未映射）', 240, 32); }
}
function render() { void nextTick(draw); }
function reset() { runToken++; motion = null; attackFrame = null; attackAudio.stop(); impactAudio.stop(); moveAudio.stop(); battle.value = createDemoBattle(); hoveredId.value = null; cursor.value = null; confirmEnd.value = false; render(); }
function frameWait(duration: number, update: (fraction: number) => void, token: number): Promise<boolean> {
  return new Promise(resolve => {
    let start = 0, elapsed = 0, prior = 0;
    const tick = (now: number) => {
      if (token !== runToken) { resolve(false); return; }
      if (!start) { start = now; prior = now; }
      elapsed += (now - prior) * speedMultiplier.value; prior = now;
      const fraction = Math.min(1, elapsed / duration); update(fraction); draw();
      if (fraction >= 1) resolve(true); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
async function animateMove(id: string, path: Cell[], token: number, playerMove: boolean) {
  const unit = battle.value.units.find(row => row.id === id)!;
  for (const to of path) {
    const from = { x: unit.x, y: unit.y };
    const step = unit.kind === 'cao' ? 24 : 12, steps = 48 / step;
    if (!await frameWait(steps * 50, fraction => { motion = { id, from, to, progress: Math.min(1, Math.floor(fraction * steps) / steps) }; }, token)) return;
    motion = null;
    if (playerMove) advanceDemoMove(battle.value); else { unit.facing = directionTo(unit, to); unit.x = to.x; unit.y = to.y; }
    render();
    if (!muted.value) {
      const classId = unit.kind === 'cao' ? 0 : 40;
      const sound = mapping.value?.movementSounds?.find((row: Row) => row.classId === classId)?.terrains?.find((row: Row) => row.terrainId === terrainAt(to.x, to.y));
      if (sound?.file && sound.cueSteps?.length) {
        const asset = locate(sound.file);
        if (asset) try { await moveAudio.load({ assetId: asset.id, mimeType: 'audio/wav', cueFrames: sound.cueSteps }); await moveAudio.frame(0, 0, 0, 1, 1); } catch { /* motion remains usable */ }
      }
    }
  }
  if (playerMove && battle.value.phase === 'moving') { battle.value.phase = 'commandMenu'; battle.value.message = '移動完成，請選擇指令。'; }
  render();
}
function physicalProfile(hit: DemoHit): Row | null {
  const unit = battle.value.units.find(row => row.id === hit.attackerId)!;
  const classId = unit.id === 'cao' ? 0 : 40;
  const base = mapping.value?.physicalProfiles?.find((row: Row) => row.classId === classId);
  if (!base || typeof base.status !== 'string' || !base.status.startsWith('CONFIRMED_')) return null;
  try { return withPhysicalOutcome(base, hit.hit ? 'hit' : 'dodge'); } catch { return null; }
}
async function loadHitAudio(profile: Row | null) {
  attackAudio.stop(); impactAudio.stop(); if (!profile || muted.value) return;
  for (const [cue, player] of [[profile.attackSound, attackAudio], [profile.impactSound, impactAudio]] as const) {
    const asset = cue?.file ? locate(cue.file) : undefined;
    if (asset && cue.cueSteps?.length) { try { await player.load({ assetId: asset.id, mimeType: 'audio/wav', cueFrames: cue.cueSteps }); } catch { /* visual still runs */ } }
  }
}
async function animateHit(hit: DemoHit, token: number, isEnemy: boolean) {
  const profile = hit.kind === 'attack' || hit.kind === 'counter' || hit.kind === 'double' ? physicalProfile(hit) : null;
  await loadHitAudio(profile);
  if (token !== runToken) return false;
  const phases = profile ? physicalPhaseSequence(profile) : [0, 1, 2, 3, 4, 5];
  let applied = false, lastFrame = -1;
  const ok = await frameWait(phases.length * (profile ? 50 : 65), fraction => {
    const frame = Math.min(phases.length - 1, Math.floor(fraction * phases.length));
    attackFrame = { hit, frame, profile };
    if (frame !== lastFrame && profile && !muted.value) {
      void attackAudio.frame(frame, 0, frame * 50, 50, speedMultiplier.value);
      void impactAudio.frame(frame, 0, frame * 50, 50, speedMultiplier.value);
    }
    lastFrame = frame;
    if (!applied && (fraction >= (profile ? 13 / phases.length : .5))) { applied = true; applyDemoHit(battle.value); }
  }, token);
  if (!ok) return false;
  if (!applied) applyDemoHit(battle.value);
  attackFrame = null; attackAudio.stop(); impactAudio.stop(); render();
  if (isEnemy) finishEnemyHit(battle.value); else finishDemoHit(battle.value);
  return true;
}
async function playPlayerAction() {
  if (!confirmDemoAction(battle.value)) return;
  const token = ++runToken; render();
  while (battle.value.phase === 'resolving') {
    const hit = currentHit(battle.value); if (!hit) break;
    if (!await animateHit(hit, token, false)) return;
  }
  if (token === runToken) { finishDemoAction(battle.value); render(); }
}
async function playEnemyTurn() {
  if (!beginEnemyTurn(battle.value)) return;
  confirmEnd.value = false; const token = ++runToken; render();
  while (token === runToken && battle.value.phase === 'enemyTurn') {
    const plan = nextEnemyPlan(battle.value); if (!plan) break;
    battle.value.message = `${battle.value.units.find(row => row.id === plan.enemyId)?.name} 行動中。`;
    if (plan.path.length) await animateMove(plan.enemyId, plan.path, token, false);
    if (token !== runToken) return;
    if (plan.attack && enemyAttack(battle.value, plan.enemyId)) {
      while (currentHit(battle.value)) {
        if (!await animateHit(currentHit(battle.value), token, true)) return;
      }
      finishEnemyAttack(battle.value);
    }
    render();
    if (battle.value.phase === 'enemyTurn' && !await frameWait(220, () => {}, token)) return;
  }
  render();
}
function clickCell(cell: Cell) {
  const state = battle.value;
  if (['moving', 'resolving', 'enemyTurn'].includes(state.phase)) { speedMultiplier.value = 3; return; }
  const unit = alive(state).find(row => row.x === cell.x && row.y === cell.y);
  if (state.phase === 'preview' && unit?.id === state.targetId) { void playPlayerAction(); return; }
  if (state.phase === 'targetSelect') { if (unit) chooseDemoTarget(state, unit.id); render(); return; }
  if (['idle', 'unitSelected'].includes(state.phase)) {
    if (unit?.id === state.selectedId && state.phase === 'unitSelected' && beginDemoMove(state, cell)) { render(); return; }
    if (unit) selectDemoUnit(state, unit.id);
    else if (state.phase === 'unitSelected' && beginDemoMove(state, cell)) { const path = [...state.path]; if (path.length) void animateMove(state.selectedId!, path, ++runToken, true); }
  }
  render();
}
function boardPoint(event: MouseEvent): Cell | null {
  const rect = board.value?.getBoundingClientRect(); if (!rect) return null;
  const x = Math.floor((event.clientX - rect.left) * 10 / rect.width), y = Math.floor((event.clientY - rect.top) * 10 / rect.height);
  return x >= 0 && x < 10 && y >= 0 && y < 10 ? { x, y } : null;
}
function onBoardClick(event: MouseEvent) { const point = boardPoint(event); if (point) clickCell(point); }
function onBoardMove(event: MouseEvent) { const point = boardPoint(event); cursor.value = point; hoveredId.value = point ? alive(battle.value).find(row => row.x === point.x && row.y === point.y)?.id ?? null : null; draw(); }
function cancel() { if (cancelDemo(battle.value)) { confirmEnd.value = false; render(); } }
function onContext(event: MouseEvent) { if (['unitSelected', 'commandMenu', 'targetSelect', 'preview'].includes(battle.value.phase)) { event.preventDefault(); cancel(); } }
function onKey(event: KeyboardEvent) {
  if (!panel.value?.contains(document.activeElement)) return;
  if (event.key === 'Escape' && ['unitSelected', 'commandMenu', 'targetSelect', 'preview'].includes(battle.value.phase)) { event.preventDefault(); cancel(); return; }
  if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && document.activeElement?.closest('.s00-demo__commands')) {
    const buttons = [...(panel.value.querySelectorAll<HTMLButtonElement>('.s00-demo__commands button:not(:disabled)'))];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus();
    event.preventDefault();
  }
}
function choose(command: DemoCommand) { if (chooseDemoCommand(battle.value, command)) { render(); if (battle.value.phase === 'actionEnd') { finishDemoAction(battle.value); render(); } } }
function endTurn() { if (battle.value.phase !== 'idle') return; if (!confirmEnd.value && battle.value.units.some(row => row.side === 'player' && row.hp > 0 && !row.acted)) { confirmEnd.value = true; return; } void playEnemyTurn(); }
function canUse(command: DemoCommand) {
  const unit = selected.value; if (!unit) return false;
  if (command === 'wait') return true;
  if (command === 'item') return battle.value.inventory > 0 && unit.hp < unit.maxHp;
  if (command === 'strategy' && unit.mp < 5) return false;
  return alive(battle.value).some(row => row.side === 'enemy' && (command === 'attack'
    ? Math.max(Math.abs(row.x - unit.x), Math.abs(row.y - unit.y)) === 1
    : Math.abs(row.x - unit.x) + Math.abs(row.y - unit.y) <= 2));
}
onMounted(() => { void loadArt(); window.addEventListener('keydown', onKey); });
onUnmounted(() => { runToken++; mapImage?.close(); attackAudio.dispose(); impactAudio.dispose(); moveAudio.dispose(); window.removeEventListener('keydown', onKey); });
</script>

<template>
  <section ref="panel" class="s00-demo" aria-label="S00 普通戰鬥示範">
    <div class="s00-demo__heading"><div><h3>颍川之战 · 10×10 示範場地</h3><p>S_00 原地圖中央 10×10 裁切；地形成本、預設移動力與攻擊圖依本 MOD 原檔。編成、傷害、AI 與勝敗仍為示範。</p></div><span>第 {{ battle.turn }} 回合 · {{ battle.phase === 'enemyTurn' ? '敵方' : '我方' }}</span></div>
    <div class="s00-demo__layout">
      <div class="s00-demo__field" @contextmenu="onContext">
        <canvas ref="board" width="480" height="480" tabindex="0" aria-label="十乘十戰場；點選我方、友軍、敵軍查看範圍" @click="onBoardClick" @mousemove="onBoardMove" @mouseleave="hoveredId = null; cursor = null; draw()" />
        <div v-if="battle.phase === 'commandMenu'" class="s00-demo__commands" role="group" aria-label="戰鬥指令">
          <button v-for="item in [{ id:'attack', label:'攻击', icon:attackIcon },{ id:'strategy', label:'策略', icon:strategyIcon },{ id:'item', label:'道具', icon:itemIcon },{ id:'wait', label:'待命', icon:waitIcon }]" :key="item.id" type="button" :disabled="!canUse(item.id as DemoCommand)" @click="choose(item.id as DemoCommand)"><img :src="item.icon" alt=""><span>{{ item.label }}</span><img :src="item.icon" alt=""></button>
          <button type="button" @click="cancel"><span></span><span>取消</span><span></span></button>
        </div>
      </div>
      <div class="s00-demo__sidebar">
        <p class="s00-demo__phase">{{ { idle:'選取單位', unitSelected:'查看範圍／移動', moving:'移動中', commandMenu:'指令選單', targetSelect:'選目標', preview:'目標預覽', resolving:'出手中', actionEnd:'經驗結算', enemyTurn:'敵方回合', finished:'戰鬥結束' }[battle.phase] }}</p>
        <p class="s00-demo__message" role="status">{{ battle.message }}</p>
        <p v-if="loading">正在載入 map 0 與原檔單位影格…</p><p v-if="loadError" class="s00-demo__error">{{ loadError }}</p>
        <div v-if="visibleCard" class="s00-demo__card"><strong>{{ visibleCard.name }} · {{ visibleCard.side === 'player' ? '我軍' : visibleCard.side === 'ally' ? '友軍' : '敵軍' }}</strong><span>兵種：{{ visibleCard.kind === 'cao' ? '群雄' : '黃巾兵（示範外觀）' }} · {{ visibleCard.status }}</span><span>HP {{ visibleCard.hp }}/{{ visibleCard.maxHp }} · MP {{ visibleCard.mp }}/{{ visibleCard.maxMp }}</span><span>武將 EXP {{ visibleCard.exp }} · 武器 EXP {{ visibleCard.weaponExp }} · 防具 EXP {{ visibleCard.armorExp }}</span></div>
        <div v-if="battle.phase === 'preview' && battle.preview && selected && target" class="s00-demo__card s00-demo__card--preview"><strong>{{ selected.name }} → {{ target.name }}</strong><span>命中 {{ battle.preview.chance }}% · {{ battle.command === 'item' ? `回復 ${battle.preview.heal} HP` : `預計損傷 ${battle.preview.damage}` }}</span><span v-if="battle.preview.counter">目標存活時可能反擊</span><span v-if="battle.preview.double">可能連擊</span><div class="s00-demo__hp"><span :style="{ width: `${target.hp / target.maxHp * 100}%` }"></span><i v-if="battle.command !== 'item'" :style="{ width: `${Math.min(target.hp, battle.preview.damage) / target.maxHp * 100}%`, right: `${(target.maxHp - target.hp) / target.maxHp * 100}%` }"></i></div><small>橘段為示範數值的預計扣血；原檔僅已定位雙段繪法。</small><button type="button" @click="playPlayerAction">確認出手</button></div>
        <div v-if="lastPair?.length === 2 && ['resolving','actionEnd','idle','enemyTurn','finished'].includes(battle.phase)" class="s00-demo__pair"><div v-for="unit in lastPair" :key="unit.id" class="s00-demo__card"><strong>{{ unit.name }}</strong><span>HP {{ unit.hp }}/{{ unit.maxHp }} · MP {{ unit.mp }}/{{ unit.maxMp }}</span><span>武將 {{ unit.exp }} · 武器 {{ unit.weaponExp }} · 防具 {{ unit.armorExp }} EXP</span></div></div>
        <div class="s00-demo__actions"><button v-if="['unitSelected','commandMenu','targetSelect','preview'].includes(battle.phase)" type="button" @click="cancel">取消（右鍵／Esc）</button><button v-if="battle.phase === 'idle'" type="button" @click="endTurn">{{ confirmEnd ? '確認結束我方回合' : '結束回合' }}</button><button v-if="['moving','resolving','enemyTurn'].includes(battle.phase)" type="button" @click="speedMultiplier = speedMultiplier === 1 ? 3 : 1">{{ speedMultiplier === 1 ? '加速演出' : '正常速度' }}</button><button type="button" @click="reset">重新開始</button><label><input v-model="muted" type="checkbox">靜音</label></div>
        <p v-if="battle.phase === 'finished'" class="s00-demo__result">{{ battle.result === 'victory' ? '勝利' : '敗北' }}</p>
        <p class="s00-demo__note">地圖、地形移動成本、預設攻擊八格、單位圖及已映射 cue 取自本 MOD；當前速度用原版中檔步進。反擊僅按示範的正常狀態與無裝備能力判斷，連擊缺原版即時判定資料時不自動播放。傷害、策略與道具效果仍為示範。未映射音效不任意配對。</p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.s00-demo { max-width:100%; }.s00-demo__heading { display:flex; justify-content:space-between; gap:12px; align-items:start; margin:0 0 12px; }.s00-demo__heading h3 { margin:0; }.s00-demo__heading p { margin:3px 0; font-size:.8rem; }.s00-demo__heading>span { white-space:nowrap; font-weight:700; }
.s00-demo__layout { display:grid; grid-template-columns:minmax(0,480px) minmax(230px,1fr); gap:18px; }.s00-demo__field { position:relative; width:min(480px,100%); }.s00-demo__field canvas { display:block; width:100%; height:auto; image-rendering:pixelated; cursor:pointer; border:2px solid #4e5b47; }.s00-demo__sidebar { display:grid; gap:10px; align-content:start; min-width:0; }.s00-demo__phase { margin:0; font-weight:700; }.s00-demo__message { margin:0; }.s00-demo__error { color:#9e3028; }
.s00-demo__commands { position:absolute; left:38%; top:35%; display:grid; width:84px; padding:3px 4px; border:1px solid #625b48; background:#f4f1e5; box-shadow:inset 0 0 0 1px #fff,1px 2px 2px #302a20; }.s00-demo__commands button { display:grid; grid-template-columns:16px 1fr 16px; align-items:center; justify-items:center; min-height:24px; padding:2px 0; border:0; border-bottom:1px solid #b8b5a9; background:transparent; font:9pt SimSun,'Noto Serif CJK SC',serif; cursor:pointer; }.s00-demo__commands button:last-child { border:0; }.s00-demo__commands button:hover { background:#e7e3d1; }.s00-demo__commands button:disabled { opacity:.45; cursor:not-allowed; }.s00-demo__commands img { width:16px; height:16px; image-rendering:pixelated; }
.s00-demo__card { display:grid; gap:3px; padding:9px; border:1px solid #998c6a; background:#202923; color:#f6f2d8; font-size:.83rem; }.s00-demo__card--preview { border-color:#e0a84e; }.s00-demo__card button,.s00-demo__actions button { min-height:34px; padding:5px 10px; border:1px solid #aebbc5; border-radius:5px; background:#f6f8fa; color:#253746; font:inherit; cursor:pointer; }.s00-demo__hp { position:relative; height:10px; background:#484848; }.s00-demo__hp span { display:block; height:100%; background:#d24138; }.s00-demo__hp i { position:absolute; top:0; height:100%; background:#f0a147; opacity:.95; }.s00-demo__pair { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; }.s00-demo__actions { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }.s00-demo__actions label { display:inline-flex; align-items:center; }.s00-demo__result { margin:0; font-size:1.6rem; font-weight:700; color:#8d3c2d; }.s00-demo__note { margin:0; font-size:.78rem; color:#59636a; }
@media(max-width:800px) { .s00-demo__layout { grid-template-columns:minmax(0,1fr); }.s00-demo__field { margin:auto; }.s00-demo__pair { grid-template-columns:minmax(0,1fr); } }
</style>
