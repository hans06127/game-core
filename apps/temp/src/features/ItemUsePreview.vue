<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { createAudioCuePlayer, createFramePlayer, fetchVerifiedAsset, locateAsset, type AssetPackageManifest, type GameProjectDefinition, type LocatedAsset } from '@ekd5/game-core';
import { bytesFromHex, createPaletteLookup, indexedRgba, prepareEffectData } from './preview-render-logic';
import { buildItemUseVisualSequence, createItemUseCueChannel, validateItemUseVisualSequence } from './item-use-sequence';
import { createNativeUiSession, validateNativeUiData } from './item-use-native-ui';
import { buildVisualOptions, visualOptionsForGroup, findVisualOption } from './visual-options';

type Row = Record<string, any>;
const props = defineProps<{ catalogs: Record<string, unknown>; manifests: AssetPackageManifest[]; project: GameProjectDefinition | undefined }>();
const canvas = ref<HTMLCanvasElement>();
const selectedItem = ref(87); const targetGroup = ref('generals'); const targetSearch = ref(''); const targetValue = ref('person-0'); const level = ref(15);
const currentHP = ref(50), maxHP = ref(100), currentMP = ref(10), maxMP = ref(100), storedExperience = ref(0), noticeSettingRaw = ref(0);
const playing = ref(false), phase = ref(0), status = ref('載入道具原序列及引用素材…');
const speed = ref(1), soundEnabled = ref(true);
const loop = ref(false);
const mappings = computed<Row | undefined>(() => props.catalogs['render-mappings'] as Row | undefined);
const itemData = computed<Row | undefined>(() => props.catalogs['item-use-effects'] as Row | undefined);
const itemRows = computed<Row[]>(() => Array.isArray(itemData.value?.entries) ? itemData.value.entries : []);
const people = computed<Row[]>(() => (props.catalogs['person-class-research'] as Row | undefined)?.characters ?? []);
const classRows = computed<Row[]>(() => (props.catalogs['class-combat-research'] as Row | undefined)?.classes ?? []);
const options = computed(() => {
  try { return buildVisualOptions({ mappings: mappings.value, classCatalog: props.catalogs['class-combat-research'], personCatalog: props.catalogs['person-class-research'] }); }
  catch { return null; }
});
const groups = computed(() => options.value?.groups ?? []);
const targets = computed(() => {
  if (!options.value) return [];
  try { return visualOptionsForGroup(options.value, targetGroup.value).filter((row: Row) => !targetSearch.value || row.label.toLocaleLowerCase().includes(targetSearch.value.toLocaleLowerCase())); }
  catch { return []; }
});
let mainFrames: Uint8Array[] = [], mainLabels: string[] = [], cues: Row[] = [], finalFrame: Uint8Array | undefined;
let sequenceStopReason = '';
let width = 640, height = 400, palette = new Uint8Array(), lookup = new Uint8Array(), nativeData: Row | undefined, nativeSession: any;
let nativeTimer: ReturnType<typeof setTimeout> | undefined, nativeDeadline = 0, nativeVersion = 0, generation = 0, cuePlayers: any[] = [], cueChannel: any;
let nativeRemaining = 50, nativePlaying = false;
let sequenceReady = false, endRequested = false, endShouldPlay = true, manualStepping = false, lastPositionMs = 0, lastCycle = 0;
let preparedContext: Row | undefined, preparedBackground: Uint8Array | undefined, preparedMov: Uint8Array[] | undefined;
let preparedNewMov: Uint8Array[] | undefined, preparedMovIdle: Uint8Array | undefined;
const nativeTick = ref(0), nativeLabel = ref('');
const nativeDismissEnabled = ref(false);
function asset(path: string): LocatedAsset | undefined {
  if (!props.project) return;
  const normalized = path.replace(/^\/+/, '');
  for (const manifest of props.manifests) {
    const file = manifest.files.find(row => row.id === normalized || row.path === normalized || row.path === `data/${normalized}` || row.id === `t020:${normalized}`);
    const descriptor = props.project.assetPackages.find(row => row.packageName === manifest.packageName);
    if (file && descriptor) return locateAsset(manifest, file.id, descriptor.baseUrl, manifest.packageName === '@ekd5/game-base-assets' ? 'core-default' : props.project.mode === 'draft' ? 'project-override' : 'project-base');
  }
}
async function readBytes(path: string) { const found = asset(path); if (!found) throw new Error(`素材未登記於安裝套件：${path}`); return fetchVerifiedAsset(found); }
async function readJson(path: string) { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await readBytes(path))); }
function disposeAudio() { cueChannel?.dispose(); cueChannel = undefined; cuePlayers = []; }
function currentTimelineMs() { return nativeSession ? mainFrames.length * 50 + nativeTick.value * 50 : lastPositionMs; }
function silence(positionMs = currentTimelineMs()) { cueChannel?.silence(positionMs); }
function stopAudio() { cueChannel?.stop(); }
function canvasFrame(pixels: Uint8Array, w: number, h: number, textRuns: Row[] = []) {
  const ctx = canvas.value?.getContext('2d'); if (!ctx) return;
  const composed=Uint8Array.from(pixels);
  for(const run of textRuns){
    const glyph=document.createElement('canvas');glyph.width=run.cellWidth;glyph.height=16;
    const gctx=glyph.getContext('2d',{willReadFrequently:true});if(!gctx)continue;
    gctx.clearRect(0,0,glyph.width,glyph.height);gctx.font="16px SimSun, 'Songti SC', serif";gctx.textBaseline='top';gctx.fillStyle='#fff';gctx.fillText(run.text,0,0,run.cellWidth);
    const rgba=gctx.getImageData(0,0,glyph.width,glyph.height).data,mask=new Uint8Array(run.cellWidth*16);
    for(let i=0;i<mask.length;i++)mask[i]=rgba[i*4+3]>=128?1:0;
    const edge=Uint8Array.from(mask);for(let y=0;y<16;y++)for(let x=0;x<run.cellWidth;x++){const i=y*run.cellWidth+x;if(x>0&&mask[i-1])edge[i]=1;if(x+1<run.cellWidth&&mask[i+1])edge[i]=1;}
    for(let y=0;y<15;y++)for(let x=0;x<run.cellWidth;x++)edge[y*run.cellWidth+x]|=edge[(y+1)*run.cellWidth+x];
    for(let y=15;y>0;y--)for(let x=0;x<run.cellWidth;x++)edge[y*run.cellWidth+x]|=edge[(y-1)*run.cellWidth+x];
    for(let i=0;i<mask.length;i++){const at=(run.y+Math.floor(i/run.cellWidth))*w+run.x+i%run.cellWidth;if(at<0||at>=composed.length)continue;if(run.outline&&edge[i])composed[at]=run.outline;if(mask[i])composed[at]=run.foreground;}
  }
  ctx.canvas.width = w; ctx.canvas.height = h; ctx.putImageData(new ImageData(indexedRgba(composed, palette), w, h), 0, 0);
}
function playCues(tick: number, positionMs: number, cycle: number, shouldAudio: boolean) {
  cueChannel?.frame(tick, positionMs, cycle, shouldAudio && soundEnabled.value, speed.value);
}
function drawMain(index: number, shouldAudio: boolean, position?: { cycle: number; positionMs: number }) {
  if (!mainFrames[index]) return;
  phase.value = index;
  lastPositionMs = position?.positionMs ?? index * 50;
  lastCycle = position?.cycle ?? 0;
  canvasFrame(mainFrames[index], width, height);
  playCues(index, lastPositionMs, lastCycle, shouldAudio);
}
function clearNativeTimer() { if (nativeTimer) clearTimeout(nativeTimer); nativeTimer = undefined; }
function finishNative() { clearNativeTimer(); nativePlaying=false;nativeDismissEnabled.value=false;const final=nativeSession?.current();if(final?.pixels)canvasFrame(final.pixels,width,height,final.textRuns);else if (finalFrame) canvasFrame(finalFrame, width, height); nativeSession = undefined; nativeLabel.value = ''; status.value = status.value.replace('原數值面板／通知播放中。', '原數值面板／通知片段結束；不是完整遊戲流程。'); }
function runNativeTick(version: number) {
  if (!nativeSession || version !== nativeVersion) return;
  nativeSession.advanceTick(); nativeTick.value++;
  const frame = nativeSession.current(); nativeLabel.value = frame.label;nativeDismissEnabled.value=Boolean(frame.canDismiss); canvasFrame(frame.pixels, width, height, frame.textRuns);
  playCues(mainFrames.length + nativeTick.value, currentTimelineMs(), lastCycle, nativePlaying);
  if (nativeSession.done) { finishNative(); return; }
  nativeDeadline += 50; nativeRemaining=50;
  nativeTimer = setTimeout(() => runNativeTick(version), Math.max(0, nativeDeadline - performance.now()));
}
function startNative() {
  if(!nativeSession||nativePlaying)return;
  nativePlaying=true;const version = ++nativeVersion;
  const frame = nativeSession.current(); if (frame) {nativeLabel.value=frame.label;nativeDismissEnabled.value=Boolean(frame.canDismiss);canvasFrame(frame.pixels, width, height, frame.textRuns);}
  nativeDeadline = performance.now() + nativeRemaining;
  nativeTimer = setTimeout(() => runNativeTick(version), nativeRemaining);
}
function render(index: number, playAudio = true, position?: { cycle: number; positionMs: number }) {
  if (index < mainFrames.length) { drawMain(index, playAudio, position); return; }
  if (nativeSession) startNative();
}
const player = createFramePlayer({ onFrame(index, position) { playing.value = true; if(index===mainFrames.length-1) { endRequested=true; endShouldPlay=!manualStepping; } render(index, !manualStepping, position); }, onStop() {
  const last = phase.value;
  playing.value = false; silence(lastPositionMs);
  if (endRequested && sequenceReady && mainFrames.length && last >= mainFrames.length - 1) { endRequested = false; beginNativeTail(endShouldPlay); }
} });
async function loadSequence() {
  const token = ++generation; endRequested=false;player.stop(); clearNativeTimer(); nativeSession = undefined; nativePlaying=false;nativeVersion++;nativeRemaining=50;nativeTick.value=0;nativeLabel.value='';nativeDismissEnabled.value=false;manualStepping=false;lastPositionMs=0;lastCycle=0;silence(0);disposeAudio(); sequenceReady = false;
  mainFrames = []; cues = []; mainLabels = []; finalFrame = undefined;sequenceStopReason=''; phase.value = 0; width = 640; height = 400;
  const data = itemData.value, maps = mappings.value;
  try {
    if (!data || data.schemaVersion !== 1 || data.sourceSnapshotHash !== '8a0b2e6755cbec7f59b6f23cba441616a79cbfb518b563f29d2c032957b59898') throw new Error('道具研究資料版本未確認');
    validateItemUseVisualSequence(data.visualSequence);
    if (!options.value) throw new Error('角色來源證據不足，無法建立 Preview 相同選項');
    const row = itemRows.value.find(item => item.itemId === selectedItem.value); if (!row) throw new Error('道具ID不存在');
    const chosen = findVisualOption(options.value, targetValue.value); if (chosen.group !== targetGroup.value) throw new Error('角色類型與選項不一致');
    if (!Number.isInteger(level.value) || level.value < 1 || level.value > 50) throw new Error('等級須為1至50的整數');
    const nativeDecl = data.nativeUi;
    if (!nativeDecl || nativeDecl.file !== 'item-use-native-ui.json' || nativeDecl.viewport?.width !== 640 || nativeDecl.viewport?.height !== 400 || nativeDecl.fontApproximation !== true || nativeDecl.personIdentityRequired !== true) throw new Error('Native UI bounded profile 缺失或不符');
    nativeData = validateNativeUiData(await readJson(nativeDecl.file)); if (token !== generation) return;
    const uiTypes = [87,88,89,90,91,97,103];
    if (uiTypes.includes(row.itemId) && chosen.personOrdinal === null) throw new Error('原 UI 後段需已確認人物序號；泛用兵種不猜姓名');
    if ([87,88,89].includes(row.itemId) && (currentHP.value >= maxHP.value || currentHP.value < 1 || currentHP.value < Math.floor(maxHP.value/5))) throw new Error('工具HP需低於上限且符合健康Mov0姿勢分支');
    if ([90,91].includes(row.itemId) && (currentMP.value >= maxMP.value || currentMP.value < 0)) throw new Error('工具MP須低於上限以符合成功回復樣本');
    if (row.itemId === 97 && (chosen.classId > 38 || chosen.classId % 3 === 2 || level.value < 15 * (chosen.classId % 3 + 1))) throw new Error('印綬成功分支只對來源確認門檻啟用');
    if (row.itemId === 103 && (chosen.personOrdinal === null || chosen.personOrdinal >= 26 || level.value >= 50 || storedExperience.value !== 0)) throw new Error('經驗果只支援原person0..25、未滿50級、工具EXP0');
    if (row.itemId === 89 && maxHP.value-currentHP.value > 32767) throw new Error('大補給超出已證signed16安全範圍');
    const entry = (await import('./preview-render-logic')).resolveVisualEntry(maps, chosen.classId, chosen.personOrdinal, 0);
    const unitRef = (kind: string) => kind === 'mov' ? maps?.unitEntries?.find((item: Row) => item.entryIndex === entry) : maps?.actionEntries?.find((item: Row) => item.entryIndex === entry && item.kind === kind);
    async function unit(kind: 'mov'|'spc', e: number) {
      const ref = kind === 'mov' ? maps?.unitEntries?.find((item: Row) => item.entryIndex === e) : maps?.actionEntries?.find((item: Row) => item.entryIndex === e && item.kind === kind);
      if (!ref || ref.file !== `render-units/${kind}-${String(e).padStart(3,'0')}.json`) throw new Error(`缺少已確認${kind} entry ${e}`);
      const source = await readJson(ref.file); if (source.entryIndex !== e || source.width !== 48 || source.height !== 48 || source.transparencyIndex !== 0 || source.frames?.length !== (kind==='mov'?11:5)) throw new Error('Unit圖組結構不符');
      return source.frames.map((frame: Row, i:number) => { if (frame.frameIndex!==i) throw new Error('影格索引不符'); return bytesFromHex(frame.hex,2304); });
    }
    const [mov, spc, nextSpc, effect] = await Promise.all([
      unit('mov',entry), unit('spc',entry), row.itemId===97 ? unit('spc',(await import('./preview-render-logic')).resolveVisualEntry(maps,chosen.classId+1,chosen.personOrdinal,0)):undefined,
      ['meff','state'].includes(row.visualPostlude?.kind) ? (async()=>{ const index=row.visualPostlude.effectEntry; const ref=maps?.effects?.find((it:Row)=>it.entryIndex===index); if(!ref?.visualEligible||ref.file!==`render-effects/meff-${String(index).padStart(2,'0')}.json`) throw new Error('特效素材未確認'); return prepareEffectData(await readJson(ref.file),index); })() : undefined,
    ]); if(token!==generation)return;
    const palRow=maps?.palettes?.find((it:Row)=>it.mapIndex===0), terrain=maps?.terrains?.find((it:Row)=>it.paletteMapIndex===0&&it.tileHex);
    if(!palRow||!terrain) throw new Error('固定地圖0或色盤缺失'); palette=bytesFromHex(palRow.nibblesHex,768); lookup=createPaletteLookup(palette);
    const tile=bytesFromHex(terrain.tileHex,2304); const background=Uint8Array.from({length:width*height},(_,i)=>tile[(Math.floor(i/width)%48)*48+(i%width)%48]);
    const newEntry = row.itemId===97 ? (await import('./preview-render-logic')).resolveVisualEntry(maps,chosen.classId+1,chosen.personOrdinal,0):null;
    const newMov = newEntry===null?undefined:await unit('mov',newEntry);
    const context: Row={classId:chosen.classId,personOrdinal:chosen.personOrdinal,level:level.value,mode:3,nativeUnitByte0C:2,tileRenderCode:0,targetFrame:0,mapIndex:0,variant:0,healthy:true,facing:'south',globalPhaseParity:0,statusFlags:0,selfUse:true,objects:[],overlays:[],currentHP:currentHP.value,maxHP:maxHP.value,currentMP:currentMP.value,maxMP:maxMP.value,storedExperience:storedExperience.value,noticeSettingRaw:noticeSettingRaw.value,panelUnitByte5:0,equipmentSlots:[255,255],selectionStyle:0};
    if(row.visualPostlude?.kind==='state'){const index=data.visualSequence.stateItems.itemIds.indexOf(row.itemId);context.nativeStatusByte1E=data.visualSequence.stateItems.sampleStatusBytes[index];context.globalPhaseRaw=data.visualSequence.stateItems.globalPhaseRaw;}
    const sequence=buildItemUseVisualSequence({row,profile:data.visualSequence,mov,spc,newSpc:nextSpc,palette,lookup,background,width,height,x:96,y:48,effect,context});
    mainFrames=sequence.frames;mainLabels=sequence.labels;cues=sequence.cues;finalFrame=sequence.finalFrame;sequenceStopReason=sequence.stopReason;sequenceReady=true;
    preparedContext=context;preparedBackground=background;preparedMov=mov;preparedNewMov=newMov;
    preparedMovIdle=Uint8Array.from(background);for(let y=0;y<48;y++)for(let x=0;x<48;x++){const pixel=mov[0][y*48+x];if(pixel)preparedMovIdle[(48+y)*width+96+x]=pixel;}
    cuePlayers=cues.map(()=>createAudioCuePlayer({loadBytes:async id=>{const f=props.manifests.flatMap(m=>m.files).find(file=>file.id===id);if(!f)throw new Error(`音效未登記 ${id}`);return readBytes(f.id);},onError:e=>status.value=`音效未能載入：${e.message}; 畫面仍可播放。`}));
    cueChannel=createItemUseCueChannel(cues,cuePlayers);
    await Promise.all(cues.map(async(cue,index)=>{const file=asset(cue.file);if(!file)throw new Error(`原cue音效未映射至已安裝套件：${cue.file}`);const loaded=await cuePlayers[index].load({assetId:file.id,mimeType:'audio/wav',cueFrames:[0]});if(!loaded)throw new Error(`原cue音效未能載入：${cue.file}`);}));
    if(token!==generation)return;
    status.value=`${row.name}：已準備原來源 bounded 序列；${sequence.stopReason}`;canvasFrame(mainFrames[0],width,height);
  } catch(error) { if(token===generation){sequenceReady=false;status.value=`片段停用：${error instanceof Error?error.message:String(error)}`;} }
}
function play() { if(sequenceReady) { endRequested=false;endShouldPlay=true;lastPositionMs=0;lastCycle=0;stopAudio();player.start(mainFrames.length,50,loop.value); } }
function pause() { player.pause(); playing.value=false;if(nativePlaying)nativeRemaining=Math.max(0,nativeDeadline-performance.now());nativePlaying=false;nativeVersion++;clearNativeTimer();silence(currentTimelineMs()); }
function resume() { if(nativeSession){playCues(mainFrames.length+nativeTick.value,currentTimelineMs(),lastCycle,true);startNative();return;} player.resume();playCues(phase.value,lastPositionMs,lastCycle,true); }
function step() {
  if(nativeSession){nativeSession.advanceTick();nativeTick.value++;const frame=nativeSession.current();nativeLabel.value=frame.label;nativeDismissEnabled.value=Boolean(frame.canDismiss);canvasFrame(frame.pixels,width,height,frame.textRuns);playCues(mainFrames.length+nativeTick.value,currentTimelineMs(),lastCycle,false);if(nativeSession.done)finishNative();return;}
  manualStepping=true;try{if(!player.active){player.start(mainFrames.length,50,false);player.pause();}player.step();}finally{manualStepping=false;}
}
function stop() { endRequested=false;player.stop();nativePlaying=false;nativeVersion++;nativeDismissEnabled.value=false;clearNativeTimer();nativeSession=undefined;stopAudio();phase.value=0;lastPositionMs=0;if(mainFrames[0])canvasFrame(mainFrames[0],width,height);playing.value=false; }
function dismiss() { if(!nativeSession)return;nativeSession.dismissNotice();const frame=nativeSession.current();nativeLabel.value=frame.label;nativeDismissEnabled.value=Boolean(frame.canDismiss);canvasFrame(frame.pixels,width,height,frame.textRuns); }
function beginNativeTail(shouldPlay = true) {
  if(!sequenceReady||nativeSession||!preparedContext||!preparedBackground||!preparedMov||!preparedMovIdle||!nativeData)return;
  const row=itemRows.value.find(it=>it.itemId===selectedItem.value), chosen=options.value&&findVisualOption(options.value,targetValue.value);
  if(!row||!chosen||!nativeData)return;
  playCues(mainFrames.length,lastPositionMs||mainFrames.length*50,lastCycle,shouldPlay);
  if(![87,88,89,90,91,97,103].includes(row.itemId)||chosen.personOrdinal===null){status.value=`${row.name}：${sequenceStopReason||'已到原來源停點；後續未涵蓋，不推演。'}`;if(finalFrame)canvasFrame(finalFrame,width,height);return;}
  let newMovIdle: Uint8Array | undefined;
  if(preparedNewMov){newMovIdle=Uint8Array.from(preparedBackground);for(let y=0;y<48;y++)for(let x=0;x<48;x++){const pixel=preparedNewMov[0][y*48+x];if(pixel)newMovIdle[(48+y)*width+96+x]=pixel;}}
  try { nativeSession=createNativeUiSession({row,uiData:nativeData,context:preparedContext,background:preparedBackground,palette,lookup,width,height,x:96,y:48,incomingFrame:finalFrame??mainFrames.at(-1)!,movIdle:preparedMovIdle,newMovIdle,movPlane:preparedMov[0],newMovPlane:preparedNewMov?.[0]});
    nativeTick.value=0;status.value=`${row.name}：原數值面板／通知播放中。採近似中文字形、保留原數字圖素。`;const frame=nativeSession.current();nativeLabel.value=frame.label;nativeDismissEnabled.value=Boolean(frame.canDismiss);canvasFrame(frame.pixels,width,height,frame.textRuns);if(nativeSession.done)finishNative();else if(shouldPlay)startNative();
  } catch(error){status.value=`原UI後段停用：${error instanceof Error?error.message:String(error)}；保留已證前段畫面。`;if(finalFrame)canvasFrame(finalFrame,width,height);}
}
watch(targetGroup,()=>{if(!targets.value.some((row:Row)=>row.value===targetValue.value))targetValue.value=targets.value[0]?.value??'';});
watch([()=>props.catalogs,()=>props.manifests.length,selectedItem,targetValue,level,currentHP,maxHP,currentMP,maxMP,storedExperience,noticeSettingRaw],()=>{if(itemRows.value.length&&mappings.value)void loadSequence();},{deep:false,flush:'post'});
watch(speed,()=>{try{player.setSpeed(speed.value);cueChannel?.setSpeed(speed.value);}catch{speed.value=1;}});
watch(soundEnabled,value=>{if(!value)silence(currentTimelineMs());else if(playing.value||nativePlaying)resumeSound();});
function resumeSound(){cueChannel?.resume(currentTimelineMs(),speed.value);}
onUnmounted(()=>{generation++;clearNativeTimer();player.dispose();silence();disposeAudio();});
</script>
<template>
<section class="feature-panel item-use-panel" aria-labelledby="item-use-heading">
<div class="feature-heading"><h2 id="item-use-heading">道具／裝備原演出</h2><span>{{itemRows.length}} 筆道具</span></div>
<div class="item-use-tools">
<label>道具<select v-model.number="selectedItem" class="feature-select"><option v-for="row in itemRows" :key="row.itemId" :value="row.itemId">{{row.itemId}} · {{row.name}}</option></select></label>
<label>角色類型<select v-model="targetGroup" class="feature-select"><option v-for="group in groups" :key="group.id" :value="group.id">{{group.label}}</option></select></label>
<label>搜尋角色<input v-model="targetSearch" type="search" class="feature-select" placeholder="搜尋原名稱"></label>
<label>使用角色<select v-model="targetValue" class="feature-select"><option v-for="row in targets" :key="row.value" :value="row.value">{{row.label}}</option></select></label>
<label>工具角色等級<input v-model.number="level" class="feature-select" type="number" min="1" max="50"></label>
<label>工具目前／最大HP<input v-model.number="currentHP" class="feature-select" type="number" min="0"><input v-model.number="maxHP" class="feature-select" type="number" min="1"></label>
<label>工具目前／最大MP<input v-model.number="currentMP" class="feature-select" type="number" min="0"><input v-model.number="maxMP" class="feature-select" type="number" min="1"></label>
<label>工具目前經驗<input v-model.number="storedExperience" class="feature-select" type="number" min="0" max="99"></label>
<label>通知等待原值<input v-model.number="noticeSettingRaw" class="feature-select" type="number" min="0" max="255"></label>
</div>
<canvas ref="canvas" class="item-use-canvas" width="640" height="400" aria-label="受原資料限制的道具使用序列畫面" />
<div class="feature-actions"><button type="button" :disabled="!sequenceReady" @click="play">播放／重播</button><button type="button" :disabled="!sequenceReady" @click="pause">暫停</button><button type="button" :disabled="!sequenceReady" @click="resume">繼續</button><button type="button" :disabled="!sequenceReady" @click="step">逐格</button><button type="button" @click="stop">停止／重設</button><button type="button" :disabled="!nativeDismissEnabled" @click="dismiss">關閉目前原通知</button><label><input v-model="loop" type="checkbox">循環前段（不進尾段）</label><label><input v-model="soundEnabled" type="checkbox">原 cue 音效</label><label>速度<select v-model.number="speed" class="feature-select compact-select"><option :value="0.5">0.5×</option><option :value="1">1×</option><option :value="2">2×</option></select></label></div>
<p class="feature-note" role="status">{{status}} · {{phase+1}}/{{mainFrames.length}} {{nativeLabel}}（UI第{{nativeTick}}拍）</p>
<p class="unavailable-note">僅播放資料明確限定的自用、map0、健康朝南、正常地格、偶數節拍、無裝備與空物件／覆蓋場景。UI 使用近似中文字形（原數字圖素），工具值不寫遊戲狀態；原分支條件不符時停用。未知 opcode、非自用、實際庫存／裝備及未確認遊戲結果不推演。</p>
</section>
</template>
<style scoped>
.item-use-tools{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));gap:10px;margin-bottom:12px}.item-use-tools label{display:grid;gap:4px;font-size:.84rem}.item-use-canvas{display:block;width:min(100%,640px);height:auto;image-rendering:pixelated;border:1px solid #78858d;background:#18232c}.feature-actions{display:flex;flex-wrap:wrap;gap:7px;margin-top:10px}.feature-actions button{min-height:34px}.compact-select{width:auto;min-width:72px}@media(max-width:700px){.item-use-tools{grid-template-columns:minmax(0,1fr)}}
</style>
