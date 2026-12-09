import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { decodeHexBytes } from '@ekd5/game-core';

function renderIndexedRgba(pixels, palette) {
  const rgba = new Uint8ClampedArray(pixels.length * 4);
  for (let i = 0; i < pixels.length; i++) {
    const offset = pixels[i] * 3;
    rgba[i * 4] = palette[offset + 1] << 4;
    rgba[i * 4 + 1] = palette[offset + 2] << 4;
    rgba[i * 4 + 2] = palette[offset] << 4;
    rgba[i * 4 + 3] = 255;
  }
  return rgba;
}

test('BattlePreview terrain decoding reproduces the verified 48x48 source pixels', async () => {
  const component = await readFile(new URL('../src/features/BattlePreview.vue', import.meta.url), 'utf8');
  assert.ok(component.includes('bytesFromHex(indexed.tileHex, 2304)'));
  assert.match(component, /palette\s*=\s*pal\?\.nibblesHex\s*\?\s*bytesFromHex\(pal\.nibblesHex,\s*768\)/);
  assert.doesNotMatch(component, /Uint8Array\.from\(pal\.nibblesHex/);

  const mappings = JSON.parse(await readFile(new URL('../node_modules/@ekd5/game-data-2010/data/render-mappings.json', import.meta.url), 'utf8'));
  const terrain = mappings.terrains.find(row => row.id === 'terrain-00');
  assert.ok(terrain, 'terrain-00 mapping is installed');
  const paletteRow = mappings.palettes.find(row => row.mapIndex === terrain.paletteMapIndex);
  assert.equal(paletteRow?.mapIndex, 0);
  const palette = decodeHexBytes(paletteRow.nibblesHex, 768);
  assert.equal(palette.length, 768);
  assert.ok(palette.every(component => component < 16));
  const tile = decodeHexBytes(terrain.tileHex, 2304);
  assert.equal(tile.length, 2304);
  assert.deepEqual([...tile.subarray(0, 10)], [211, 197, 194, 195, 193, 199, 197, 190, 197, 199]);
  assert.match(component, /indexedRgba\(field,\s*palette/);
  const rgba = renderIndexedRgba(tile, palette);
  // Full RGBA pixels match the pinned PNG after decoding its image data.
  // PNG SHA-256: 62e4a757946108faed179a34cd20b9ccfcf53f0b7598309229031b4831c3388a.
  assert.equal(createHash('sha256').update(rgba).digest('hex'), '7f14b3e1e5bb08618333c6f1cbdf0042af1fe3ea06296d805091023addd45ee5');
  assert.equal(paletteRow.evidence.sourcePath, '遊戲檔/ekd5-2010/Spalet.e5');
  assert.equal(paletteRow.evidence.decodedSha256, '6d8423ebf7878dd35079591f96b84a66010972c9519ddb2613a67329ef156f27');
});
