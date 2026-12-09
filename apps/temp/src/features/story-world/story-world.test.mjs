import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createStorySession, acknowledgeStoryDialogue, stepStorySession } from './story-session.js';
import { advanceWorldSession, createWorldSession, nativeDeadlineDelay, remainingNativeWait, skipWorldCaption, stepWorldSession } from './world-session.js';
import { createTimelineAudio } from './timeline-audio.js';
import { buildWorldPreviewClips, isWorldManualReviewPassed } from './world-review.js';
import { isolateStoryActorArrow } from './keyboard-controls.js';

const packageData = new URL('../../../node_modules/@ekd5/game-data-2010/data/', import.meta.url);
const readCatalog = name => readFile(fileURLToPath(new URL(name, packageData)), 'utf8').then(JSON.parse);

test('R_00 plays confirmed actor events and halts at the recorded unknown choice', async () => {
  const meta = await readCatalog('story-actors.json');
  const clip = meta.clips[0];
  const state = createStorySession(clip);
  let sawDialogue = false;
  for (let ticks = 0; ticks < 300 && !state.blocked; ticks++) {
    stepStorySession(state);
    if (state.dialogue) {
      sawDialogue = true;
      acknowledgeStoryDialogue(state);
    }
  }
  assert.ok(sawDialogue, 'confirmed R_00 dialogue is reached');
  assert.equal(state.blocked?.offset, clip.stop.offset);
  assert.match(state.blocked?.reason ?? '', /選擇／條件分支/);
});

test('all installed world clips are pinned to source records and unknown depth stops at fade', async () => {
  const meta = await readCatalog('world-timeline.json');
  const diagnostics = await readCatalog('t029/world-diagnostics.json');
  const coverage = buildWorldPreviewClips(meta, diagnostics);
  assert.equal(coverage.candidateCount, 96);
  assert.equal(coverage.confirmedCount, 3);
  assert.equal(coverage.partialCount, 93);
  assert.equal(coverage.clips.length, 96);
  assert.equal(meta.playableCount, meta.clips.filter(clip => clip.playbackEligible).length);
  for (const clip of meta.clips.filter(row => row.playbackEligible)) {
    assert.ok(meta.records.some(record => record.id === clip.recordId), clip.id);
    const state = createWorldSession(clip, { colorDepth: 'unknown' });
    for (let count = 0; count < 3000 && !state.stopped; count++) stepWorldSession(state);
    assert.equal(state.stopped, true, clip.id);
    assert.equal(state.stop.code, 'DISPLAY_DEPTH_UNKNOWN', clip.id);
    assert.equal(state.clip.events[state.index - 1].kind, 'fade-in', clip.id);
  }
});

test('world picker preserves all 96 rows and each partial candidate source stop', async () => {
  const meta = await readCatalog('world-timeline.json');
  const diagnostics = await readCatalog('t029/world-diagnostics.json');
  const coverage = buildWorldPreviewClips(meta, diagnostics);
  const sourceRows = new Map(diagnostics.rows.map(row => [row.id, row]));
  const partial = coverage.clips.filter(clip => clip.previewStatus === 'PARTIAL');
  assert.equal(partial.length, 93);
  for (const clip of partial) {
    assert.equal(clip.playbackEligible, true);
    assert.equal(clip.recordId, sourceRows.get(clip.recordId)?.id, clip.id);
    assert.equal(clip.stop.offset, sourceRows.get(clip.recordId)?.previewPlan.clip.stop.offset, clip.id);
    assert.match(clip.previewNote, /.+/);
  }
  assert.ok(partial.every(clip => !clip.previewFinalCaptionHold
    || clip.previewFinalCaptionHold.status === 'USER_REQUESTED_REVIEW_ONLY'));
});

test('world catalog rejects duplicate or mismatched diagnostic identities', async () => {
  const meta = await readCatalog('world-timeline.json');
  const diagnostics = await readCatalog('t029/world-diagnostics.json');
  const malformed = { ...diagnostics, rows: [...diagnostics.rows.slice(0, -1), diagnostics.rows[0]] };
  assert.throws(() => buildWorldPreviewClips(meta, malformed), /重複或不一致 ID/);
});

test('manual caption-end waits remain pending until the explicit skip control', async () => {
  const meta = await readCatalog('world-timeline.json');
  const clip = meta.clips.find(row => row.playbackEligible && row.events.some(event => event.kind === 'caption' && event.flags?.[2]));
  const state = createWorldSession(clip, { colorDepth: 'other', manualAdvance: true });
  for (let count = 0; count < 2000 && state.pending?.kind !== 'caption-end-input' && !state.stopped; count++)
    advanceWorldSession(state);
  assert.equal(state.pending?.kind, 'caption-end-input');
  const caption = state.pending.fullText;
  assert.equal(skipWorldCaption(state), true);
  assert.equal(state.pending, null);
  assert.equal(state.caption, caption);
});

test('world timer preserves the native 50 ms deadline and remaining wait', () => {
  assert.equal(nativeDeadlineDelay(123, 2), 77);
  assert.equal(nativeDeadlineDelay(150, 1), 50);
  assert.equal(remainingNativeWait(200, 123), 77);
  assert.equal(remainingNativeWait(100, 123), 0);
});

test('known display-depth branches preserve source fade endpoints and selected clip boundaries', async () => {
  const meta = await readCatalog('world-timeline.json');
  for (const clip of meta.clips.filter(row => row.playbackEligible)) {
    const state = createWorldSession(clip, { colorDepth: 'other' });
    for (let count = 0; count < 500 && state.lastEvent?.kind !== 'fade-in'; count++) stepWorldSession(state);
    assert.equal(state.lastEvent?.kind, 'fade-in', clip.id);
    assert.equal(state.visibility, 'visible', clip.id);
    assert.equal(state.pending?.kind, 'delay', clip.id);
    assert.equal(state.pending.frames, 3, clip.id);
    for (let count = 0; count < 500 && !state.stopped; count++) stepWorldSession(state);
    assert.equal(state.stop.reason, 'NEXT_SCENE_OUTSIDE_SELECTED_CLIP', clip.id);
    assert.equal(state.stop.offset, clip.stop.offset, clip.id);
  }
  const first = meta.clips.find(row => row.playbackEligible);
  const eightBit = createWorldSession(first, { colorDepth: '8bpp' });
  for (let count = 0; count < 500 && eightBit.lastEvent?.kind !== 'fade-in'; count++) stepWorldSession(eightBit);
  assert.equal(eightBit.pending?.kind, 'fade');
  assert.equal(eightBit.pending.frames, 10);
  for (let count = 0; count < 10; count++) stepWorldSession(eightBit);
  assert.equal(eightBit.visibility, 'visible');
});

test('manual-review status is limited to the Preview pinned record list', () => {
  assert.equal(isWorldManualReviewPassed('R_38.eex:2:0:world:4257'), false);
  assert.equal(isWorldManualReviewPassed('R_38.eex:4:0:world:8333'), true);
});

test('story actor arrows do not leak into the global battlefield controls', async () => {
  const source = await readFile(new URL('../StoryWorldPlayback.vue', import.meta.url), 'utf8');
  assert.match(source, /aria-labelledby="story-world-heading"\s+@keydown="isolateStoryActorArrow"/);
  assert.doesNotMatch(source, /aria-labelledby="world-heading"[^>]*@keydown/);
  for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
    let stopped = false;
    assert.equal(isolateStoryActorArrow({ key, target: { tagName: 'BUTTON' },
      altKey: false, ctrlKey: false, metaKey: false, shiftKey: false,
      stopPropagation: () => { stopped = true; } }), true);
    assert.equal(stopped, true, key);
  }
});

test('story actor native form keyboard behavior and modified keys remain untouched', () => {
  for (const tagName of ['INPUT', 'SELECT', 'TEXTAREA']) {
    let stopped = false;
    assert.equal(isolateStoryActorArrow({ key: 'ArrowDown', target: { tagName },
      altKey: false, ctrlKey: false, metaKey: false, shiftKey: false,
      stopPropagation: () => { stopped = true; } }), false);
    assert.equal(stopped, false, tagName);
  }
  for (const key of ['Enter', ' ', 'Escape']) {
    let stopped = false;
    assert.equal(isolateStoryActorArrow({ key, target: { tagName: 'BUTTON' },
      altKey: false, ctrlKey: false, metaKey: false, shiftKey: false,
      stopPropagation: () => { stopped = true; } }), false);
    assert.equal(stopped, false, key);
  }
  let stopped = false;
  assert.equal(isolateStoryActorArrow({ key: 'ArrowRight', target: { tagName: 'BUTTON' },
    altKey: true, ctrlKey: false, metaKey: false, shiftKey: false,
    stopPropagation: () => { stopped = true; } }), false);
  assert.equal(stopped, false);
});

test('verified audio channels keep separate cue lifetimes and speed controls', async () => {
  const created = [];
  const urls = { createObjectURL: () => `blob:${created.length}`, revokeObjectURL: value => created.push(`revoked:${value}`) };
  const media = () => {
    const listeners = new Map();
    const player = { src: '', loop: false, paused: true, currentTime: 0, playbackRate: 1,
      addEventListener: (name, handler) => listeners.set(name, handler),
      play: async () => { player.paused = false; }, pause: () => { player.paused = true; } };
    created.push(player);
    return player;
  };
  const audio = createTimelineAudio({ readBytes: async () => Uint8Array.of(1, 2, 3) }, { urls, createMedia: media });
  const bgm = { channel: 'bgm', operation: 'loop', asset: { path: 'audio/test.mp3' } };
  const wav = { channel: 'event-wav', operation: 'play', asset: { path: 'audio/test.wav' } };
  await audio.prepare([bgm, wav]);
  audio.cue(bgm);
  audio.cue(wav);
  assert.deepEqual(audio.status().map(row => row.channel).sort(), ['bgm', 'event-wav']);
  audio.setSpeed(2);
  assert.deepEqual(created.filter(row => typeof row === 'object').map(row => row.playbackRate), [2, 2]);
  audio.pause();
  assert.ok(audio.status().every(row => !row.playing));
  audio.resume();
  assert.ok(audio.status().every(row => row.playing));
  audio.stop();
  assert.equal(audio.status().length, 0);
  audio.dispose();
});
