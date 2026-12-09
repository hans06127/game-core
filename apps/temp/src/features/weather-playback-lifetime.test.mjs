import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveIfCurrent } from './resolve-if-current.ts';

test('stale weather cue bytes are discarded before creating audio', async () => {
  let resolveBytes;
  let current = true;
  let audioCreated = false;
  const pending = new Promise(resolve => { resolveBytes = resolve; });
  const guarded = resolveIfCurrent(pending, () => current);

  current = false;
  resolveBytes(Uint8Array.of(1, 2, 3));
  const bytes = await guarded;
  if (bytes) audioCreated = true;

  assert.equal(bytes, undefined);
  assert.equal(audioCreated, false);
});

test('current weather cue bytes remain available', async () => {
  const bytes = Uint8Array.of(4, 5, 6);
  assert.equal(await resolveIfCurrent(Promise.resolve(bytes), () => true), bytes);
});
