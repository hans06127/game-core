import test from 'node:test';
import assert from 'node:assert/strict';
import { createAudioCuePlayer, createFramePlayer } from '../dist/index.js';

function clockFixture(onFrame = () => {}, onStop = () => {}) {
  let time = 0, id = 0;
  const queue = new Map();
  const player = createFramePlayer({ onFrame, onStop, now: () => time,
    request: callback => { queue.set(++id, callback); return id; }, cancel: handle => queue.delete(handle) });
  return { player, queue, setTime(value) { time = value; }, advance(ms) { time += ms; const callbacks = [...queue.values()]; queue.clear(); callbacks.forEach(callback => callback(time)); } };
}

test('frame player pauses, steps, resumes at the same clock, loops and disposes its scheduler', () => {
  const frames = [], stopped = [];
  const clock = clockFixture((index, position) => frames.push([index, position]), () => stopped.push(true));
  clock.player.start(3, 100);
  clock.advance(40); clock.player.pause(); clock.advance(500);
  assert.deepEqual(frames.map(([index]) => index), [0]); assert.equal(clock.queue.size, 0);
  clock.player.step(); clock.player.resume(); clock.advance(99);
  assert.deepEqual(frames.map(([index]) => index), [0, 1]);
  clock.advance(1); assert.deepEqual(frames.map(([index]) => index), [0, 1, 2]);
  clock.advance(100); assert.equal(clock.player.active, false); assert.equal(stopped.length, 1);
  clock.player.start(2, 50, true); clock.advance(100);
  assert.deepEqual(frames.slice(-2).map(([index]) => index), [0, 0]);
  assert.equal(frames.at(-1)[1].cycle, 1);
  clock.player.dispose(); assert.equal(clock.queue.size, 0);
  assert.throws(() => clock.player.start(1, 50), /disposed/);
});

test('speed change accounts for elapsed time at the old speed and seek selects a frame', () => {
  const frames = [];
  const clock = clockFixture((index, position) => frames.push([index, position]));
  clock.player.start(4, 100, true);
  clock.setTime(40); clock.player.setSpeed(2); clock.advance(30);
  assert.equal(frames.at(-1)[0], 1);
  clock.player.pause(); clock.player.seek(275);
  assert.equal(frames.at(-1)[0], 2); assert.equal(frames.at(-1)[1].positionMs, 275);
});

class FakeMedia {
  src = ''; currentTime = 0; duration = 20; playbackRate = 1; loop = false; paused = true; ended = false;
  errors = [];
  async play() { this.paused = false; }
  pause() { this.paused = true; }
  addEventListener(_type, callback) { this.errors.push(callback); }
}

test('audio cue player only plays loaded bytes, synchronizes cue position and releases media URL', async () => {
  const media = new FakeMedia();
  const created = [], revoked = [], statuses = [], errors = [];
  const player = createAudioCuePlayer({ loadBytes: async id => { assert.equal(id, 'asset:walk'); return Uint8Array.of(1, 2, 3); },
    createMedia: () => media, createObjectUrl: (bytes, type) => { created.push([bytes, type]); return { url: 'blob:test', revoke: () => revoked.push(true) }; },
    onStatus: status => statuses.push(status), onError: error => errors.push(error) });
  assert.equal(await player.load({ assetId: 'asset:walk', mimeType: 'audio/wav', cueFrames: [0, 3] }), true);
  assert.equal(media.src, 'blob:test'); assert.equal(media.loop, false); assert.equal(player.ready, true);
  await player.frame(0, 0, 0, 100); assert.equal(player.playing, true);
  await player.frame(3, 0, 350, 100); assert.equal(media.currentTime, 0.05);
  player.setEnabled(false); assert.equal(media.paused, true);
  player.setEnabled(true); await player.resume(500, 1); assert.equal(media.currentTime, 0.2);
  player.stop(); assert.equal(media.currentTime, 0); player.dispose();
  assert.equal(revoked.length, 1); assert.equal(player.ready, false); assert.equal(errors.length, 0);
  assert.deepEqual(created[0], [Uint8Array.of(1, 2, 3), 'audio/wav']);
  assert.ok(statuses.some(status => status.state === 'playing'));
});

test('audio preparation cancels a stale asynchronous asset request and validates cue order', async () => {
  let resolveFirst;
  let mediaCount = 0;
  const player = createAudioCuePlayer({ loadBytes: id => id === 'first'
    ? new Promise(resolve => { resolveFirst = resolve; }) : Promise.resolve(Uint8Array.of(9)),
    createMedia: () => { mediaCount++; return new FakeMedia(); },
    createObjectUrl: () => ({ url: 'blob:test', revoke() {} }) });
  const first = player.load({ assetId: 'first', mimeType: 'audio/wav', cueFrames: [0] });
  const second = player.load({ assetId: 'second', mimeType: 'audio/wav', cueFrames: [0] });
  resolveFirst(Uint8Array.of(1));
  assert.equal(await first, false); assert.equal(await second, true); assert.equal(mediaCount, 1);
  await assert.rejects(player.load({ assetId: 'bad', mimeType: 'audio/wav', cueFrames: [2, 1] }), /cue frames/);
});
