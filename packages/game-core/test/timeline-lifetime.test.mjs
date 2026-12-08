import test from 'node:test';
import assert from 'node:assert/strict';
import { compileVisualActionTimeline, createPlaybackLifetime, createVisualActionPlayer } from '../dist/index.js';

const evidence = { status: 'CONFIRMED', source: 'verified action mapping', sourceSha256: 'a'.repeat(64) };
const definition = kind => ({ id: `sample-${kind}`, kind, evidence, frameDurationMs: 50,
  frames: [{ frameIndex: 0, state: { actor: 'windup', target: 'idle' } }, { frameIndex: 1, state: { actor: 'impact', target: 'react' } },
    { frameIndex: 2, state: { actor: 'recover', target: 'idle' } }],
  cues: [{ frameIndex: 1, channel: 'impact', assetId: 'audio:impact', mimeType: 'audio/wav', source: 'verified cue mapping', evidenceStatus: 'CONFIRMED' }] });

test('data-driven attack and spell timelines retain state and exact sound cue timing', () => {
  for (const kind of ['attack', 'spell']) {
    const timeline = compileVisualActionTimeline(definition(kind));
    assert.equal(timeline.kind, kind);
    assert.equal(timeline.frameCount, 3);
    assert.equal(timeline.durationMs, 150);
    assert.equal(timeline.frameAt(1).positionMs, 50);
    assert.deepEqual(timeline.frameAt(1).state, { actor: 'impact', target: 'react' });
    assert.deepEqual(timeline.frameAt(1).cues[0], definition(kind).cues[0]);
    assert.equal(timeline.frameAt(2).cues.length, 0);
    assert.throws(() => timeline.frameAt(3), /out of range/);
  }
});

test('action timelines refuse unconfirmed, malformed or ambiguous rows', () => {
  assert.throws(() => compileVisualActionTimeline({ ...definition('spell'), evidence: { ...evidence, status: 'UNKNOWN' } }), /not backed/);
  assert.throws(() => compileVisualActionTimeline({ ...definition('attack'), frames: [{ frameIndex: 1, state: {} }] }), /out of order/);
  assert.throws(() => compileVisualActionTimeline({ ...definition('spell'), cues: [{ ...definition('spell').cues[0], frameIndex: 9 }] }), /outside/);
  assert.throws(() => compileVisualActionTimeline({ ...definition('attack'), cues: [definition('attack').cues[0], definition('attack').cues[0]] }), /multiple cues/);
  assert.throws(() => compileVisualActionTimeline({ ...definition('spell'), cues: [{ ...definition('spell').cues[0], evidenceStatus: 'HYPOTHESIS' }] }), /confirmed source/);
});

test('playback lifetime aborts stale work and runs all cleanups in reverse order', async () => {
  const cleanupErrors = [];
  const lifetime = createPlaybackLifetime({ onCleanupError: error => cleanupErrors.push(error) });
  let finish;
  const pending = lifetime.runLatest(signal => new Promise(resolve => {
    assert.equal(signal.aborted, false);
    finish = resolve;
  }));
  const token = lifetime.generation;
  const calls = [];
  lifetime.register(token, () => calls.push('first'));
  lifetime.register(token, () => { calls.push('second'); throw new Error('cleanup'); });
  const next = lifetime.begin();
  assert.equal(lifetime.isCurrent(token), false);
  assert.equal(next.signal.aborted, false);
  assert.deepEqual(calls, ['second', 'first']);
  assert.equal(cleanupErrors.length, 1);
  finish('stale result');
  assert.deepEqual(await pending, { status: 'STALE', token });
  lifetime.dispose();
  assert.throws(() => lifetime.begin(), /disposed/);
});

test('visual action player synchronizes explicit cue frames, pause, step and media cleanup', async () => {
  const timeline = compileVisualActionTimeline(definition('spell'));
  let scheduled, handle = 0, now = 0;
  const mediaInstances = [], revoked = [];
  const states = [];
  const player = createVisualActionPlayer(timeline, {
    async loadBytes(assetId) { assert.equal(assetId, 'audio:impact'); return Uint8Array.of(1, 2, 3); },
    renderFrame(frame, position) { states.push({ frame: frame.frameIndex, state: frame.state, position: position.positionMs }); },
    framePlayerOptions: { request(callback) { scheduled = callback; return ++handle; }, cancel() { scheduled = undefined; }, now: () => now },
    audioPlayerOptions: {
      createMedia() {
        const media = { src: '', currentTime: 0, duration: 10, playbackRate: 1, loop: false, paused: true, ended: false,
          play() { this.paused = false; }, pause() { this.paused = true; }, addEventListener() {} };
        mediaInstances.push(media); return media;
      },
      createObjectUrl() { const id = `blob:${mediaInstances.length}`; return { url: id, revoke: () => revoked.push(id) }; },
    },
  });
  assert.equal(await player.start(false), true);
  assert.equal(states[0].frame, 0);
  now = 50; const tick1 = scheduled; scheduled = undefined; tick1(now);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(states.at(-1).frame, 1);
  assert.equal(mediaInstances[0].paused, false);
  player.pause(); assert.equal(mediaInstances[0].paused, true);
  player.resume(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(mediaInstances[0].paused, false);
  player.step();
  assert.equal(states.at(-1).frame, 2);
  assert.equal(mediaInstances[0].paused, true, 'manual stepping remains silent');
  player.dispose();
  assert.deepEqual(revoked, ['blob:0']);
  assert.equal(mediaInstances[0].paused, true);
});
