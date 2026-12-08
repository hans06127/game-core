import test from 'node:test';
import assert from 'node:assert/strict';
import { composeIndexedLayers, decodeHexBytes, drawIndexedFrame, indexedFrameToRgba } from '../dist/index.js';

test('hex decoding preserves bytes and rejects malformed lengths/content', () => {
  assert.deepEqual([...decodeHexBytes('00aF10', 3)], [0, 175, 16]);
  assert.throws(() => decodeHexBytes('a', 1), /length or content/);
  assert.throws(() => decodeHexBytes('xx', 1), /length or content/);
  assert.throws(() => decodeHexBytes('00', 4_097 * 4_097), /limit/);
});

test('indexed layers clip at canvas edges, preserve transparent pixels and mirror in bounds', () => {
  const pixels = composeIndexedLayers(3, 2, [
    { pixels: Uint8Array.of(1, 2, 3, 4), width: 2, height: 2, x: -1, y: 0, transparentIndex: 0 },
    { pixels: Uint8Array.of(7, 0, 9), width: 3, height: 1, x: 0, y: 1, mirrorX: true, transparentIndex: 0 },
  ], 0);
  assert.deepEqual([...pixels], [2, 0, 0, 9, 0, 7]);
});

test('indexed frames expand explicit RGBA colors and transparent index without palette assumptions', () => {
  const paletteRgba = new Uint8Array(1024);
  paletteRgba.set([20, 30, 40, 255], 4);
  paletteRgba.set([50, 60, 70, 128], 8);
  const frame = { width: 2, height: 1, pixels: Uint8Array.of(1, 2), paletteRgba, transparentIndex: 1 };
  assert.deepEqual([...indexedFrameToRgba(frame)], [20, 30, 40, 0, 50, 60, 70, 128]);
  assert.throws(() => indexedFrameToRgba({ ...frame, paletteRgba: new Uint8Array(12) }), /256 colors/);
});

test('Canvas draw helper applies image mirroring and integer placement', () => {
  const draws = [];
  const context = {
    createImageData(width, height) { return { width, height, data: new Uint8ClampedArray(width * height * 4) }; },
    putImageData(image, x, y) { draws.push({ image, x, y }); },
  };
  const paletteRgba = new Uint8Array(1024);
  paletteRgba.set([255, 0, 0, 255], 4);
  drawIndexedFrame(context, { width: 2, height: 1, pixels: Uint8Array.of(1, 1), paletteRgba }, { x: 4, y: 7, mirrorX: true });
  assert.equal(draws[0].x, 4); assert.equal(draws[0].y, 7);
  assert.deepEqual([...draws[0].image.data], [255, 0, 0, 255, 255, 0, 0, 255]);
  assert.throws(() => drawIndexedFrame(context, { width: 0, height: 1, pixels: new Uint8Array(), paletteRgba }), /dimensions/);
});
