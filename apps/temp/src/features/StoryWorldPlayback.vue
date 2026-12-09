<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { createFramePlayer, fetchVerifiedAsset, locateAsset, type AssetPackageManifest, type GameProjectDefinition, type LocatedAsset } from '@ekd5/game-core';
import { acknowledgeStoryDialogue, createStorySession, projectStoryActor, stepStorySession, storySpritePose } from './story-world/story-session.js';
import { advanceWorldSession, createWorldSession, nativeDeadlineDelay, remainingNativeWait, skipWorldCaption, stepWorldSession } from './story-world/world-session.js';
import { createTimelineAudio } from './story-world/timeline-audio.js';
import { buildWorldPreviewClips, isWorldManualReviewPassed } from './story-world/world-review.js';
import { isolateStoryActorArrow } from './story-world/keyboard-controls.js';

type Row = Record<string, any>;
const props = defineProps<{ catalogs: Record<string, unknown>; manifests: AssetPackageManifest[]; project: GameProjectDefinition | undefined }>();
const storyCanvas = ref<HTMLCanvasElement>();
const worldCanvas = ref<HTMLCanvasElement>();
const storyStatus = ref('載入已確認的人偶與片段資料。');
const worldStatus = ref('選取已確認的大地圖片段。');
const storyDialogue = ref('');
const storyPerson = ref(0);
const storyAction = ref(0);
const storyDirection = ref(0);
const storyPortraitPath = ref('');
const storyFrame = ref(0);
const storyMode = ref<'pose' | 'clip'>('pose');
const worldClipId = ref('');
const worldCaption = ref('');
const worldEventIndex = ref(0);
const worldClipSearch = ref('');
const playbackSpeed = ref(1);
const worldDepth = ref<'unknown' | '8bpp' | 'other'>('unknown');
const worldTextSpeed = ref(1);
const worldEndMode = ref<'timed' | 'input'>('timed');
const playing = ref(false);
const storyPlaying = ref(false);
const storyMeta = computed<Row | undefined>(() => props.catalogs['story-actors'] as Row | undefined);
const worldMeta = computed<Row | undefined>(() => props.catalogs['world-timeline'] as Row | undefined);
const worldDiagnostics = computed<Row | undefined>(() => props.catalogs['world-diagnostics'] as Row | undefined);
const worldCoverage = computed(() => {
  try { return { ...buildWorldPreviewClips(worldMeta.value, worldDiagnostics.value), error: '' }; }
  catch (error) { return { clips: [], confirmedCount: 0, partialCount: 0, candidateCount: 0,
    error: error instanceof Error ? error.message : String(error) }; }
});
const clips = computed<Row[]>(() => worldCoverage.value.clips);
const filteredWorldClips = computed(() => {
  const term = worldClipSearch.value.trim().toLocaleLowerCase();
  return clips.value.filter(clip => !term || `${clip.id} ${clip.recordId} ${clip.sourcePath} ${clip.previewNote ?? ''}`.toLocaleLowerCase().includes(term));
});
const storyClip = computed<Row | undefined>(() => storyMeta.value?.clips?.[0]);
const selectedWorldClip = computed<Row | undefined>(() => clips.value.find(row => row.id === worldClipId.value) ?? clips.value[0]);
const allowedSpeed = [0.25, 0.5, 1, 2];
const imageCache = new Map<string, Promise<ImageBitmap>>();
let storyToken = 0;
let worldToken = 0;
let storyRenderToken = 0;
let worldRenderToken = 0;
let worldTimer: ReturnType<typeof setTimeout> | undefined;
let storyState: any;
let worldState: any;
let worldActiveWait: { pending: any; deadline: number } | undefined;
let worldPausedWait: { pending: any; remainingMs: number } | undefined;
let storyAudioData: Row | undefined;
let storyAudioPrimed = false;
let storyLastFrame = -1;
const storyPlayer = createFramePlayer({ onFrame: index => {
  if (storyMode.value === 'pose') { storyFrame.value = index; void drawPoseFrame(); return; }
  const steps = storyLastFrame < 0 ? 1 : Math.max(0, index - storyLastFrame);
  storyLastFrame = index;
  for (let step = 0; step < steps; step++) {
    advanceStory(true);
    if (storyState?.dialogue || storyState?.blocked || storyState?.complete) { storyPlayer.pause(); break; }
  }
  storyPlaying.value = storyPlayer.playing;
  void drawStory();
}, onStop: () => { storyPlaying.value = false; } });
const storyAudio = createTimelineAudio({ readBytes: bytes }, {
  onError: error => { storyStatus.value = `音訊未能播放：${error.message}`; },
});
const timelineAudio = createTimelineAudio({ readBytes: bytes }, {
  onError: error => { worldStatus.value = `音訊未能播放：${error.message}`; },
});

function locate(pathOrId: string): LocatedAsset | undefined {
  if (!props.project || !pathOrId) return undefined;
  const id = pathOrId.startsWith('t020:') || pathOrId.startsWith('t029:') ? pathOrId : undefined;
  for (const manifest of props.manifests) {
    const descriptor = props.project.assetPackages.find(item => item.packageName === manifest.packageName);
    if (!descriptor) continue;
    const row = id ? manifest.files.find(file => file.id === id)
      : manifest.files.find(file => file.path === pathOrId || file.path === `data/${pathOrId}`);
    if (!row) continue;
    return locateAsset(manifest, row.id, descriptor.baseUrl,
      manifest.packageName === '@ekd5/game-base-assets' ? 'core-default' : props.project.mode === 'draft' ? 'project-override' : 'project-base');
  }
  return undefined;
}

async function bytes(path: string): Promise<Uint8Array> {
  const record = locate(path);
  if (!record) throw new Error(`素材未列於已安裝套件 manifest：${path}`);
  return fetchVerifiedAsset(record);
}

async function bitmap(path: string): Promise<ImageBitmap> {
  if (!imageCache.has(path)) {
    const pending = bytes(path).then(data => createImageBitmap(new Blob([data], { type: 'image/png' }))).then(image => {
      const expected = path.startsWith('images/scenes/') ? [640, 400]
      : path.startsWith('images/story-actors/') ? [48, 1280]
          : path.startsWith('images/portraits/') ? [64, 80]
            : path.startsWith('images/short-title/') ? [48, 48] : undefined;
      if (expected && (image.width !== expected[0] || image.height !== expected[1])) {
        image.close(); throw new Error(`素材尺寸與映射不符：${path}`);
      }
      return image;
    }).catch(error => {
      imageCache.delete(path);
      throw error;
    });
    imageCache.set(path, pending);
  }
  return imageCache.get(path)!;
}

function stopAudio() { storyAudio.stop(); }
function pauseAudio() { storyAudio.pause(); }
function resumeAudio() { storyAudio.resume(playbackSpeed.value); }

function poseFrame(ordinal: number, actionId: number, directionId: number, sequenceIndex: number) {
  const pose = storySpritePose(storyMeta.value, ordinal, actionId, directionId, sequenceIndex);
  return { sheet: storyMeta.value.sheets[pose.entryIndex], frame: pose.frame, mirror: pose.mirror };
}

function worldScreenToSceneY(screenY: number, viewport: Row | undefined): number {
  if (viewport?.screenOriginY !== 40 || viewport?.sceneHeight !== 400 || !Number.isFinite(screenY))
    throw new Error('大地圖原生座標系不符');
  return screenY - viewport.screenOriginY;
}

const selectedStoryPerson = computed<Row | undefined>(() => storyMeta.value?.people?.[storyPerson.value]);
const storyPortraitVariants = computed<Row[]>(() => selectedStoryPerson.value?.portrait?.variants?.filter((row: Row) => row.imageFile) ?? []);

async function drawStory() {
  const canvas = storyCanvas.value;
  const ctx = canvas?.getContext('2d');
  const meta = storyMeta.value;
  if (!ctx || !canvas || !meta) return;
  const token = storyToken;
  const render = ++storyRenderToken;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#dce4e5'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (storyMode.value === 'clip' && storyClip.value) {
    try {
      const image = await bitmap(storyClip.value.backgroundImage);
      if (token !== storyToken || render !== storyRenderToken) return;
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    } catch (cause) { storyPlaying.value = false; storyStatus.value = `背景無法載入：${cause instanceof Error ? cause.message : String(cause)}`; }
    const ordered = [...(storyState?.actors?.values?.() ?? [])].sort((a,b) => a.x + a.y - b.x - b.y);
    for (const actor of ordered) {
      try {
        const { sheet, frame, mirror } = poseFrame(actor.ordinal, actor.action ?? 0, actor.direction ?? 0, actor.sequenceIndex ?? 0);
        const image = await bitmap(sheet.imageFile);
        if (token !== storyToken || render !== storyRenderToken) return;
        const pos = projectStoryActor(actor, storyClip.value);
        ctx.save();
        if (mirror) { ctx.translate(pos.x + 48, pos.y); ctx.scale(-1, 1); ctx.drawImage(image, 0, frame * 64, 48, 64, 0, 0, 48, 64); }
        else ctx.drawImage(image, 0, frame * 64, 48, 64, pos.x, pos.y, 48, 64);
        ctx.restore();
    } catch (cause) { storyPlaying.value = false; storyStatus.value = `人偶影格無法載入：${cause instanceof Error ? cause.message : String(cause)}`; return; }
    }
    const activeAudio = storyAudio.status().filter(row => row.playing);
    if (activeAudio.length) storyStatus.value = `${storyStatus.value.replace(/ · 音訊.*$/, '')} · ${activeAudio.map(row => `${row.channel === 'bgm' ? '配樂' : '音訊'} ${row.currentTime.toFixed(1)}秒`).join(' · ')}`;
    return;
  }
  try {
    const sequence = storyMeta.value.actions[storyAction.value].frames.length;
    const { sheet, frame, mirror } = poseFrame(storyPerson.value, storyAction.value, storyDirection.value, storyFrame.value % sequence);
    const image = await bitmap(sheet.imageFile);
    if (token !== storyToken || render !== storyRenderToken) return;
    if (mirror) {
      ctx.save(); ctx.translate(192, 0); ctx.scale(-1, 1); ctx.drawImage(image, 0, frame * 64, 48, 64, 0, 48, 48, 64); ctx.restore();
    } else ctx.drawImage(image, 0, frame * 64, 48, 64, 96, 48, 48, 64);
    ctx.fillStyle = '#33434b'; ctx.font = '13px sans-serif';
    const person = meta.people[storyPerson.value];
    ctx.fillText(`${person.name || `人物 ${person.ordinal}`} · ${meta.actions[storyAction.value].label} · ${meta.directions[storyDirection.value].label}`, 8, 132);
  } catch (cause) { storyStatus.value = `人偶影格無法載入：${cause instanceof Error ? cause.message : String(cause)}`; }
}

function haltStory(reason: string) {
  storyPlayer.pause();
  storyPlaying.value = false;
  if (storyState) storyState.blocked = { reason };
  stopAudio();
  storyStatus.value = reason;
}

function advanceStory(playAudioNow: boolean): boolean {
  const clip = storyClip.value;
  if (!clip || !storyState || storyState.blocked || storyState.complete) return false;
  const previousOffset = storyState.lastOffset;
  try { stepStorySession(storyState); }
  catch (cause) { haltStory(`片段在來源停點停止：${cause instanceof Error ? cause.message : String(cause)}`); void drawStory(); return false; }
  storyDialogue.value = storyState.dialogue ?? '';
  if (storyState.lastOffset !== previousOffset) {
    const audioClip = storyAudioData?.clips?.find((row: Row) => row.id === clip.id);
    const events = [...(audioClip?.events ?? []), ...(audioClip?.extensionEvents ?? []).filter((row: Row) => row.kind === 'audio')];
    for (const cue of events) if (cue.offset === storyState.lastOffset) storyAudio.cue(cue, { play: playAudioNow, speed: playbackSpeed.value });
  }
  if (storyState.blocked || storyState.complete) { stopAudio(); storyStatus.value = `片段停止：${storyState.blocked?.reason ?? clip.stop?.reason ?? '來源片段完成'}`; return false; }
  if (storyState.dialogue) { storyStatus.value = `對話原文 · offset 0x${Number(storyState.lastOffset).toString(16).toUpperCase()} · 按「下一步」繼續`; return false; }
  storyStatus.value = `R_00 原事件 ${storyState.eventIndex}/${clip.events.length} · offset 0x${Number(storyState.lastOffset ?? clip.startOffset).toString(16).toUpperCase()}`;
  return true;
}

async function drawPoseFrame() {
  const canvas = storyCanvas.value, ctx = canvas?.getContext('2d');
  if (!ctx || !storyMeta.value) return;
  const render = ++storyRenderToken;
  const personIndex = storyPerson.value, actionIndex = storyAction.value, directionIndex = storyDirection.value;
  const frameIndex = storyFrame.value, portraitPath = storyPortraitPath.value;
  try {
    const { sheet, frame, mirror } = poseFrame(personIndex, actionIndex, directionIndex, frameIndex);
    const image = await bitmap(sheet.imageFile);
    if (storyMode.value !== 'pose' || render !== storyRenderToken || personIndex !== storyPerson.value || actionIndex !== storyAction.value || directionIndex !== storyDirection.value || frameIndex !== storyFrame.value) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#dce4e5'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (mirror) { ctx.save(); ctx.translate(192, 0); ctx.scale(-1, 1); ctx.drawImage(image, 0, frame * 64, 48, 64, 0, 48, 48, 64); ctx.restore(); }
    else ctx.drawImage(image, 0, frame * 64, 48, 64, 96, 48, 48, 64);
    const person = storyMeta.value.people[personIndex];
    const face = portraitPath || person?.portrait?.imageFile;
    if (face) {
      const portrait = await bitmap(face);
      if (storyMode.value !== 'pose' || render !== storyRenderToken || face !== (storyPortraitPath.value || person?.portrait?.imageFile)) return;
      if (portrait.width !== 64 || portrait.height !== 80) throw new Error('頭像PNG尺寸不符');
      ctx.drawImage(portrait, 544, 8, 64, 80);
    }
    ctx.fillStyle = '#33434b'; ctx.font = '13px sans-serif';
    ctx.fillText(`${person.name || `人物 ${person.ordinal}`} · ${storyMeta.value.actions[actionIndex].label} · ${storyMeta.value.directions[directionIndex].label} · 影格 ${frame}`, 8, 132);
    storyStatus.value = `${person.name || '未命名人物'} · 原動作 ${actionIndex} · ${storyMeta.value.directions[directionIndex].label} · 影格 ${frame}`;
  } catch (cause) { storyPlaying.value = false; storyStatus.value = `動作影格無法載入：${cause instanceof Error ? cause.message : String(cause)}`; }
}

function startStory() {
  if (!storyClip.value || (storyMode.value === 'clip' && storyState?.blocked)) return;
  if (storyMode.value === 'clip' && storyState?.dialogue) acknowledgeStoryDialogue(storyState);
  storyDialogue.value = '';
  if (storyMode.value === 'clip') {
    const audioClip = storyAudioData?.clips?.find((row: Row) => row.id === storyClip.value?.id);
    if (!storyAudioPrimed && audioClip) {
      storyAudioPrimed = true;
      for (const cue of audioClip.initialAudio ?? []) if (cue.reachabilityStatus === 'CONFIRMED_LOCAL_SEQUENCE') storyAudio.cue(cue, { play: true, speed: playbackSpeed.value });
    }
  }
  if (storyPlayer.active && storyPlayer.playing) return;
  storyPlayer.setSpeed(playbackSpeed.value);
  if (storyPlayer.active) storyPlayer.resume();
  else { storyLastFrame = -1; storyPlayer.start(100000, 50, true); }
  storyPlaying.value = true;
  resumeAudio();
}

function singleStoryStep() {
  if (storyMode.value !== 'clip') return;
  storyPlayer.pause();
  storyPlaying.value = false;
  if (storyState?.dialogue) acknowledgeStoryDialogue(storyState);
  storyDialogue.value = '';
  advanceStory(false); void drawStory();
}

function pauseStory() {
  storyPlayer.pause();
  storyPlaying.value = false;
  pauseAudio();
}

function pausePose() {
  storyPlayer.pause();
  storyPlaying.value = false;
}

function stepPose() {
  pausePose();
  if (storyPlayer.active) storyPlayer.step();
  else { storyFrame.value++; void drawPoseFrame(); }
}

function resetStory() {
  storyToken++;
  storyPlayer.stop();
  storyPlaying.value = false;
  storyDialogue.value = '';
  storyFrame.value = 0;
  storyPortraitPath.value = selectedStoryPerson.value?.portrait?.imageFile ?? storyPortraitVariants.value[0]?.imageFile ?? '';
  storyState = storyClip.value ? createStorySession(storyClip.value) : undefined;
  storyAudioPrimed = false;
  storyLastFrame = -1;
  stopAudio();
  storyStatus.value = storyMode.value === 'clip' ? 'R_00 起始狀態，等待播放。' : '獨立動作影格試看。';
  void drawStory();
}

async function drawWorld() {
  const canvas = worldCanvas.value;
  const ctx = canvas?.getContext('2d');
  const session = worldState;
  const clip = session?.clip ?? selectedWorldClip.value;
  if (!canvas || !ctx || !clip || !session) return;
  const token = worldToken;
  const render = ++worldRenderToken;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle = '#000'; ctx.fillRect(0,0,canvas.width,canvas.height);
  if (session.scene) {
    try {
      const bg = await bitmap(session.scene);
      if (token !== worldToken || render !== worldRenderToken) return;
      ctx.drawImage(bg,0,0,canvas.width,canvas.height);
    } catch (cause) { playing.value = false; worldStatus.value = `場景底圖無法載入：${cause instanceof Error ? cause.message : String(cause)}`; return; }
  }
  for (const person of session.people.values()) {
    try {
      const img = await bitmap(person.portrait.path);
      if (token !== worldToken || render !== worldRenderToken) return;
      const y = worldScreenToSceneY(person.y, clip.viewport);
      ctx.drawImage(img,person.x,y,64,80);
    } catch (cause) { playing.value = false; worldStatus.value = `頭像無法載入：${cause instanceof Error ? cause.message : String(cause)}`; return; }
  }
  if (session.visibility === 'black') { ctx.fillStyle='#000'; ctx.fillRect(0,0,canvas.width,canvas.height); }
  if (session.shortTitle) {
    const title = session.shortTitle, layout = title.layout;
    let tile: ImageBitmap;
    try { tile = await bitmap(title.asset.path); }
    catch (cause) { worldStatus.value = `短標題素材無法載入：${cause instanceof Error ? cause.message : String(cause)}`; playing.value = false; timelineAudio.stop(); return; }
    if (token !== worldToken || render !== worldRenderToken) return;
    if (tile.width !== 48 || tile.height !== 48) throw new Error('短標題圖塊尺寸不符');
    for (let x=layout.frameX; x<layout.frameX+layout.frameWidth; x+=48) ctx.drawImage(tile,x,layout.worldCanvasY,48,48);
    ctx.fillStyle=layout.colors.topLeft; ctx.fillRect(layout.frameX,layout.worldCanvasY-1,layout.frameWidth,1); ctx.fillRect(layout.frameX-1,layout.worldCanvasY-1,1,49);
    for(let edge=0;edge<3;edge++){ctx.fillStyle=layout.colors.bottomRight[edge];ctx.fillRect(layout.frameX+edge,layout.worldCanvasY+48+edge,layout.frameWidth,1);ctx.fillRect(layout.frameX+layout.frameWidth+edge,layout.worldCanvasY+edge,1,49);}
    ctx.fillStyle=layout.colors.text;ctx.font='16px SimSun, "宋體", serif';ctx.textBaseline='top';ctx.fillText(title.text,layout.textX,layout.worldCanvasTextY);
  }
  worldCaption.value = session.caption;
  worldEventIndex.value = session.index;
  const current = clip.events[Math.max(0,session.index-1)];
  const location = Number.isInteger(session.stop?.offset) ? `停點 0x${session.stop.offset.toString(16).toUpperCase()}`
    : Number.isInteger(current?.offset) ? `來源 offset 0x${current.offset.toString(16).toUpperCase()}` : '來源 offset 未提供';
  const stateText = session.stopped ? `已停：${session.stop?.description ?? session.stop?.reason ?? '使用者停止'}`
    : !playing.value ? '暫停' : session.pending?.kind === 'review-hold' ? '使用者指定畫面停留中' : '播放中';
  const review = isWorldManualReviewPassed(clip.recordId) ? '人工預覽驗收通過（來源研究仍未閉合）'
    : clip.previewStatus === 'PARTIAL' ? '來源待核對' : '選定來源片段';
  worldStatus.value = `${review} · ${clip.sourcePath.split('/').at(-1)} · SHA ${clip.sourceSha256?.slice(0,12) ?? '未提供'} · ${location} · 原事件 ${session.index}/${clip.events.length} · ${stateText}`;
  for (const sound of timelineAudio.status().filter(item=>item.playing)) worldStatus.value += ` · ${sound.channel==='bgm'?'配樂':'音訊'} ${sound.path.split('/').at(-1)} ${sound.currentTime.toFixed(1)}秒`;
}

function clearWorldTimer() {
  if(worldTimer) clearTimeout(worldTimer);
  worldTimer=undefined; worldActiveWait=undefined;
}

function createSelectedWorldSession() {
  const clip=selectedWorldClip.value;
  if(!clip?.playbackEligible||!Array.isArray(clip.events)||!clip.events.length) throw new Error('此片段沒有確認的播放資料');
  if(!worldMeta.value?.records?.some((row:Row)=>row.id===clip.recordId)) throw new Error('片段索引沒有對應的來源 record');
  return createWorldSession(clip,{colorDepth:worldDepth.value,textSpeed:worldTextSpeed.value,manualAdvance:worldEndMode.value==='input'});
}

async function prepareWorldClip(token:number) {
  const clip=selectedWorldClip.value;
  if(!clip?.playbackEligible) return;
  const paths=new Set<string>([clip.background.imageFile]);
  for(const event of clip.events){
    if(event.kind==='appear'){
      if(event.portrait?.path) paths.add(event.portrait.path);
      const selected=event.portrait?.candidates?.find((item:Row)=>item.id===clip.researchPortraitDefault);
      if(selected?.path) paths.add(selected.path);
    }
    if(event.kind==='short-title'&&event.asset?.path) paths.add(event.asset.path);
  }
  await Promise.all([...paths].map(path=>bitmap(path)));
  if(token!==worldToken)return;
  const sounds=[...(clip.entryAudio?[clip.entryAudio]:[]),...clip.events.filter((event:Row)=>event.kind==='audio')];
  await timelineAudio.prepare(sounds);
  if(token!==worldToken)return;
  worldState=createSelectedWorldSession();
  await drawWorld();
}

function worldReset() {
  worldToken++; clearWorldTimer(); worldPausedWait=undefined; playing.value=false; timelineAudio.stop();
  const token=worldToken;
  worldState=undefined; worldCaption.value=''; worldEventIndex.value=0;
  worldStatus.value='載入已確認的大地圖素材…';
  void prepareWorldClip(token).catch(error=>{if(token===worldToken)worldStatus.value=`大地圖素材無法載入：${error instanceof Error?error.message:String(error)}`;});
}

function cueWorldEvents(events:Row[]) { for(const event of events) if(event.kind==='audio') timelineAudio.cue(event,{play:true}); }
function applyWorldStep(finishCurrentEvent=false) {
  if(!worldState||playing.value)return;
  clearWorldTimer();worldPausedWait=undefined;
  try{
    if(worldState.clip.entryAudio&&!worldState.entryAudioApplied){timelineAudio.cue(worldState.clip.entryAudio,{play:true});worldState.entryAudioApplied=true;}
    if(finishCurrentEvent&&worldState.pending?.kind==='caption-end-input'){skipWorldCaption(worldState);void drawWorld();return;}
    let emitted:Row|undefined;
    const limit=finishCurrentEvent?1000:1;
    for(let guard=0;guard<limit;guard++){
      stepWorldSession(worldState);
      if(finishCurrentEvent&&worldState.pending?.kind==='caption-end-input')skipWorldCaption(worldState);
      if(worldState.lastEvent){emitted=worldState.lastEvent;if(emitted.kind==='audio')timelineAudio.cue(emitted,{play:true});if(!finishCurrentEvent)break;}
      if(!finishCurrentEvent||!worldState.pending)break;
    }
    if(!worldState.stopped&&finishCurrentEvent&&worldState.pending)throw new Error('逐事件步進超過原事件影格上限');
    void emitted;void drawWorld();
    if(worldState.stopped&&worldState.stop?.reason!=='NEXT_SCENE_BOUNDARY'&&worldState.stop?.reason!=='NEXT_SCENE_OUTSIDE_SELECTED_CLIP')timelineAudio.stop();
  }catch(error){worldState.stopped=true;worldState.stop={reason:error instanceof Error?error.message:String(error)};playing.value=false;timelineAudio.stop();void drawWorld();}
}

function stepWorldEvent() { applyWorldStep(true); }
function stepWorldFrame() { applyWorldStep(false); }

function armWorldWait(token:number,pending:any,remainingMs:number){
  const wait={pending,deadline:performance.now()+remainingMs};worldActiveWait=wait;
  const poll=()=>{
    if(token!==worldToken||!playing.value||!worldState||worldActiveWait!==wait)return;
    const remaining=remainingNativeWait(wait.deadline,performance.now());
    if(remaining>0){worldTimer=setTimeout(poll,remaining);return;}
    worldActiveWait=undefined;worldTimer=undefined;
    if(['delay','review-hold','short-title'].includes(pending?.kind)&&worldState.pending===pending)pending.frames=1;
    tickWorld(token);
  };
  worldTimer=setTimeout(poll,remainingMs);
}

function tickWorld(token=worldToken){
  if(token!==worldToken||!playing.value||!worldState)return;
  try{
    if(worldState.clip.entryAudio&&!worldState.entryAudioApplied){timelineAudio.cue(worldState.clip.entryAudio,{play:true});worldState.entryAudioApplied=true;}
    cueWorldEvents(advanceWorldSession(worldState));
    void drawWorld();
    if(worldState.stopped){playing.value=false;if(worldState.clip.previewFinalCaptionHold?.stopMusicAtBoundary||!['NEXT_SCENE_BOUNDARY','NEXT_SCENE_OUTSIDE_SELECTED_CLIP'].includes(worldState.stop?.reason))timelineAudio.stop();void drawWorld();return;}
    if(worldState.pending?.kind==='caption-end-input')return;
    const pending=worldState.pending,ticks=['delay','review-hold','short-title'].includes(pending?.kind)?pending.frames:1;
    const now=performance.now();armWorldWait(token,pending,nativeDeadlineDelay(now,ticks));
  }catch(error){playing.value=false;timelineAudio.stop();clearWorldTimer();worldState.stopped=true;worldState.stop={reason:error instanceof Error?error.message:String(error)};void drawWorld();}
}

function startWorld(){
  if(!worldState)return;
  if(worldState.stopped){timelineAudio.stop();try{worldState=createSelectedWorldSession();}catch(error){worldStatus.value=String(error);return;}}
  if(playing.value)return;
  playing.value=true;timelineAudio.resume(1);
  if(worldPausedWait&&worldPausedWait.pending===worldState.pending){const saved=worldPausedWait;worldPausedWait=undefined;armWorldWait(worldToken,saved.pending,saved.remainingMs);}
  else{worldPausedWait=undefined;tickWorld(worldToken);}
}

function pauseWorld(){
  if(!playing.value)return;
  worldPausedWait=worldActiveWait?{pending:worldActiveWait.pending,remainingMs:remainingNativeWait(worldActiveWait.deadline,performance.now())}:undefined;
  clearWorldTimer();playing.value=false;timelineAudio.pause();void drawWorld();
}

function skipWorldWait(){if(!worldState||!skipWorldCaption(worldState))return;clearWorldTimer();worldPausedWait=undefined;void drawWorld();if(playing.value)tickWorld(worldToken);}

function replayWorld(){
  const token=worldToken;clearWorldTimer();worldPausedWait=undefined;timelineAudio.stop();
  try{worldState=createSelectedWorldSession();playing.value=true;void timelineAudio.prepare([...(worldState.clip.entryAudio?[worldState.clip.entryAudio]:[]),...worldState.clip.events.filter((event:Row)=>event.kind==='audio')]).then(ok=>{if(ok&&token===worldToken&&playing.value)tickWorld(token);});void drawWorld();}
  catch(error){playing.value=false;worldStatus.value=String(error);}
}

function stopWorld(){worldToken++;clearWorldTimer();worldPausedWait=undefined;playing.value=false;timelineAudio.stop();if(worldState){worldState.stopped=true;worldState.stop={reason:'使用者停止'};}void drawWorld();}

function prepareStoryAudio(){
  const clip=storyClip.value;
  storyAudioData=props.catalogs['story-audio'] as Row|undefined;
  const audioClip=storyAudioData?.clips?.find((row:Row)=>row.id===clip?.id);
  if(!audioClip)return;
  const token=storyToken;
  void storyAudio.prepare([...(audioClip.initialAudio??[]),...(audioClip.events??[]),...(audioClip.extensionEvents??[]).filter((row:Row)=>row.kind==='audio')]).then(ok=>{if(ok&&token===storyToken)storyStatus.value+=' · 已驗證片段音源';}).catch(error=>{if(token===storyToken)storyStatus.value=`片段音源載入失敗：${error instanceof Error?error.message:String(error)}`;});
}

function selectedStoryPersonChanged() { storyFrame.value = 0; void drawStory(); }
function setPlaybackSpeed(value: number) {
  if (!allowedSpeed.includes(value)) { playbackSpeed.value = 1; return; }
  storyPlayer.setSpeed(value);
  storyAudio.setSpeed(value);
  void drawStory();
}

function toggleStoryMode() { resetStory(); }
watch(() => [props.catalogs['story-actors'], props.catalogs['story-audio'], storyMode.value, storyPerson.value, storyAction.value, storyDirection.value], () => { resetStory(); prepareStoryAudio(); }, { deep: false, flush: 'post' });
watch(() => [props.catalogs['world-timeline'], worldClipId.value, worldDepth.value, worldTextSpeed.value, worldEndMode.value], () => { worldReset(); }, { deep: false, flush: 'post' });
watch([clips, filteredWorldClips], ([all, filtered]) => {
  if (!all.length) { worldClipId.value = ''; return; }
  if (!all.some(clip => clip.id === worldClipId.value)) worldClipId.value = all[0].id;
  if (filtered.length && !filtered.some(clip => clip.id === worldClipId.value)) worldClipId.value = filtered[0].id;
}, { immediate: true, flush: 'post' });
watch(playbackSpeed, setPlaybackSpeed);
onUnmounted(() => {
  storyToken++; worldToken++;
  if (worldTimer) clearTimeout(worldTimer);
  storyPlaying.value = false; playing.value = false;
  stopAudio();
  timelineAudio.dispose();
  storyAudio.dispose();
  storyPlayer.stop();
  for (const image of imageCache.values()) void image.then(bitmap => bitmap.close()).catch(() => {});
  imageCache.clear();
});
</script>

<template>
  <section class="playback-panel" aria-labelledby="story-world-heading" @keydown="isolateStoryActorArrow">
    <div class="panel-heading"><h2 id="story-world-heading">劇情人偶與原事件片段</h2><span>{{ storyMeta?.people?.filter((person: Row) => person.eligible).length ?? 0 }} 位人物 · {{ storyMeta?.actions?.length ?? 0 }} 種原動作</span></div>
    <div class="playback-controls">
      <label>模式<select v-model="storyMode" @change="toggleStoryMode"><option value="pose">人偶動作試看</option><option value="clip">R_00 原事件片段</option></select></label>
      <template v-if="storyMode === 'pose'">
        <label>人物<select v-model.number="storyPerson"><option v-for="person in storyMeta?.people?.filter((item: Row) => item.eligible) ?? []" :key="person.ordinal" :value="person.ordinal">{{ person.ordinal }} · {{ person.name || '未命名人物' }} · 造型{{ person.appearanceKey }}</option></select></label>
        <label>動作<select v-model.number="storyAction"><option v-for="action in storyMeta?.actions ?? []" :key="action.id" :value="action.id">{{ action.label }}</option></select></label>
        <label>方向<select v-model.number="storyDirection"><option v-for="direction in storyMeta?.directions ?? []" :key="direction.id" :value="direction.id">{{ direction.label }}</option></select></label>
        <label>頭像樣式<select v-model="storyPortraitPath" @change="void drawStory()"><option v-for="variant in storyPortraitVariants" :key="variant.imageFile" :value="variant.imageFile">{{ variant.label }}</option></select></label>
      </template>
      <label>速度<select v-model.number="playbackSpeed"><option v-for="speed in allowedSpeed" :key="speed" :value="speed">{{ speed }}倍</option></select></label>
      <button type="button" @click="startStory">{{ storyPlaying ? '繼續播放' : '播放' }}</button>
      <button type="button" @click="pauseStory">暫停</button>
      <button v-if="storyMode === 'clip'" type="button" @click="singleStoryStep">逐事件／下一步</button>
      <button v-if="storyMode === 'pose'" type="button" @click="stepPose">逐影格</button>
      <button v-if="storyMode === 'pose'" type="button" @click="pausePose">暫停動作</button>
      <button type="button" @click="resetStory">停止／重設</button>
    </div>
    <canvas ref="storyCanvas" class="story-canvas" width="640" height="400" aria-label="劇情人偶或原事件畫面" />
    <pre v-if="storyDialogue" class="dialogue-text">{{ storyDialogue }}</pre>
    <p class="playback-status" role="status">{{ storyStatus }}</p>
    <p class="playback-note">512 人物、原始人偶影格與 19 種動作。單一人偶模式只展示已解碼動作影格；R_00 依已確認事件播放，遇未知路徑或選擇分支即停止。未確認的表情名稱不推定。</p>
  </section>

  <slot name="between-story-world" />

  <section class="playback-panel" aria-labelledby="world-heading">
    <div class="panel-heading"><h2 id="world-heading">大地圖音畫片段</h2><span>{{ worldCoverage.candidateCount }} 筆來源候選 · {{ worldCoverage.confirmedCount }} 段確認播放 · {{ worldCoverage.partialCount }} 段有界預覽</span></div>
    <p v-if="worldCoverage.error" class="playback-status" role="alert">世界地圖片段目錄未能完整核對：{{ worldCoverage.error }}</p>
    <p v-else class="playback-note">候選來源全部列入下方搜尋選單。標示「有界預覽」的 93 段仍是 PARTIAL，會依各自來源停點停止；不代表原事件分支或完整場景已確認。</p>
    <div class="playback-controls">
      <label>搜尋片段<input v-model="worldClipSearch" type="search" placeholder="劇本、來源記錄或停點" aria-label="搜尋大地圖來源片段"></label>
      <label>片段<select v-model="worldClipId" aria-label="選擇大地圖演出片段"><option v-for="clip in filteredWorldClips" :key="clip.id" :value="clip.id">{{ clip.sourcePath?.split('/').at(-1) }} · 節 {{ clip.sectionIndex }}／段 {{ clip.recordIndex }} · {{ clip.previewStatus === 'PARTIAL' ? '有界預覽' : '確認片段' }}</option></select></label>
      <label>原色深<select v-model="worldDepth"><option value="unknown">未知（遇淡入淡出停止）</option><option value="8bpp">256 色研究分支</option><option value="other">非 256 色研究分支</option></select></label>
      <label>文字速度<select v-model.number="worldTextSpeed"><option :value="0">快（原設定值 0）</option><option :value="1">中（研究預設）</option><option :value="2">慢（其他設定）</option></select></label>
      <label>句末等待<select v-model="worldEndMode"><option value="timed">計時</option><option value="input">等輸入（旗標 0x800）</option></select></label>
      <button type="button" @click="startWorld">播放／繼續</button>
      <button type="button" @click="pauseWorld">暫停</button>
      <button type="button" @click="skipWorldWait">略過字幕／標題等待</button>
      <button type="button" @click="stepWorldEvent">逐事件</button>
      <button type="button" @click="stepWorldFrame">逐影格</button>
      <button type="button" @click="replayWorld">重播</button>
      <button type="button" @click="worldReset">停止／重設</button>
      <button type="button" @click="stopWorld">停止</button>
    </div>
    <canvas ref="worldCanvas" class="world-canvas" width="640" height="400" aria-label="大地圖已確認片段畫面" />
    <p v-if="worldCaption" class="world-caption" aria-live="polite">{{ worldCaption }}</p>
    <p class="playback-status" role="status">{{ worldStatus }} · 原事件 {{ worldEventIndex }}/{{ selectedWorldClip?.events?.length ?? 0 }}</p>
    <p class="playback-note">{{ selectedWorldClip?.previewNote ?? '' }} 字幕原版字形、精確色值／座標及顯隱時點尚未核對；文字速度與句末模式設定未知，預設「中／計時」僅供預覽。原機色深未知，需選擇研究分支；依 50 ms 量化時間等待。片段止點、未知事件依資料停止，不補造下一段劇情。{{ selectedWorldClip?.previewFinalCaptionHold ? '最後一句依核准的預覽節奏保留至少 5 秒，不代表來源另有等待命令。' : '' }}</p>
  </section>
</template>

<style scoped>
.playback-panel { min-width: 0; margin: 18px 0; padding: 18px; border: 1px solid #d7e0e5; border-radius: 12px; background: #fff; color: #283640; }
.panel-heading { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 12px; }
.panel-heading h2 { margin: 0; font-size: 1.2rem; }
.panel-heading span,.playback-note,.playback-status { color: #61717b; font-size: .85rem; }
.playback-controls { display: flex; flex-wrap: wrap; align-items: end; gap: 8px; margin: 12px 0; }
.playback-controls label { display: grid; gap: 4px; color: #43535c; font-size: .8rem; }
.playback-controls select,.playback-controls input[type=search] { box-sizing: border-box; width: min(310px,100%); min-width: 0; min-height: 36px; padding: 5px 8px; border: 1px solid #cbd5db; border-radius: 6px; background: white; color: inherit; font: inherit; }
.playback-controls button { min-height: 36px; padding: 6px 10px; border: 1px solid #bdcbd2; border-radius: 6px; background: #f7f9fa; color: #25343d; cursor: pointer; }
.playback-controls button:focus-visible,.playback-controls select:focus-visible { outline: 3px solid #e09c36; outline-offset: 2px; }
.check-control { display: flex !important; min-height: 36px; align-items: center; }
.story-canvas,.world-canvas { display: block; width: min(100%, 640px); height: auto; border: 1px solid #aebbc2; background: #dce4e5; image-rendering: pixelated; }
.world-caption,.dialogue-text { max-width: 640px; min-height: 1.5em; margin: 8px 0; padding: 8px 10px; white-space: pre-wrap; background: #f4f7f8; }
.playback-status { overflow-wrap: anywhere; }
@media (max-width: 520px) { .playback-panel { padding: 12px; } .playback-controls label { flex: 1 1 140px; min-width: 0; } .playback-controls select,.playback-controls input[type=search] { width: 100%; max-width: 100%; } }
</style>
