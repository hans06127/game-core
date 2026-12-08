import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { fetchVerifiedGameAsset, resolveGameAsset, validateGameAssetMappingTable, verifyAssetPackageInventory } from '../dist/index.js';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const bytes = new TextEncoder().encode('frame bytes');
const record = { id: 'asset:portrait-a', path: 'data/portraits/a.bin', sizeBytes: bytes.length, sha256: hash(bytes),
  source: 'fixture asset evidence', evidenceStatus: 'CONFIRMED' };
const asset = { ...record, packageName: '@fixture/data', packageVersion: '2.0.0',
  url: 'https://example.test/packages/data/data/portraits/a.bin', layer: 'project-base' };
const table = { schemaVersion: 1, mappings: [
  { gameId: 'person:7', assetId: record.id, evidenceStatus: 'CONFIRMED', source: 'mapping-ledger.json', sourceSha256: 'a'.repeat(64) },
  { gameId: 'person:8', assetId: 'candidate:portrait', evidenceStatus: 'HYPOTHESIS', source: 'candidate-ledger.json' },
  { gameId: 'person:9', evidenceStatus: 'UNKNOWN', source: 'mapping-gap.md', note: 'No confirmed mapping' },
] };

test('gameId resolves only by exact confirmed asset ID and returns package/URL/hash trace', async () => {
  validateGameAssetMappingTable(table);
  const assets = new Map([[record.id, asset]]);
  const resolved = resolveGameAsset('person:7', table, assets);
  assert.equal(resolved.status, 'RESOLVED');
  assert.deepEqual(resolved.trace, { gameId: 'person:7', assetId: record.id, packageName: '@fixture/data', packageVersion: '2.0.0',
    path: record.path, url: asset.url, sizeBytes: bytes.length, sha256: hash(bytes), assetSource: record.source,
    mappingSource: 'mapping-ledger.json', mappingSourceSha256: 'a'.repeat(64), evidenceStatus: 'CONFIRMED' });
  const result = await fetchVerifiedGameAsset('person:7', table, assets, {
    fetcher: async url => { assert.equal(url, asset.url); return new Response(bytes); },
    cryptoImpl: webcrypto,
  });
  assert.deepEqual(result.bytes, bytes);
  assert.equal(resolveGameAsset('unmapped:1', table, assets).reason, 'no-mapping');
  assert.deepEqual(resolveGameAsset('person:8', table, assets), { status: 'UNKNOWN', gameId: 'person:8', reason: 'mapping-unconfirmed', evidenceStatus: 'HYPOTHESIS', source: 'candidate-ledger.json' });
  assert.equal(resolveGameAsset('person:7', table, new Map()).reason, 'asset-unavailable');
  await assert.rejects(fetchVerifiedGameAsset('person:8', table, assets), /UNKNOWN/);
});

test('mapping table rejects duplicate IDs and malformed confirmation metadata', () => {
  assert.throws(() => validateGameAssetMappingTable({ schemaVersion: 1, mappings: [table.mappings[0], table.mappings[0]] }), /duplicate gameId/);
  assert.throws(() => validateGameAssetMappingTable({ schemaVersion: 1, mappings: [{ ...table.mappings[0], assetId: 12 }] }), /invalid assetId/);
  assert.throws(() => validateGameAssetMappingTable({ schemaVersion: 1, mappings: [{ gameId: 'confirmed', evidenceStatus: 'CONFIRMED', source: 'ledger' }] }), /requires assetId/);
  assert.throws(() => validateGameAssetMappingTable({ schemaVersion: 1, mappings: [{ ...table.mappings[0], sourceSha256: 'bad' }] }), /source SHA-256/);
});

test('asset package closure rejects missing, extra, duplicate and corrupted bytes', async () => {
  const manifest = { schemaVersion: 1, packageName: '@fixture/data', packageVersion: '2.0.0', sourceSnapshotSha256: 'b'.repeat(64),
    exportVersion: 'fixture', files: [record] };
  const files = [{ path: record.path, bytes }];
  assert.deepEqual(await verifyAssetPackageInventory(manifest, files, webcrypto), { verifiedFiles: 1, verifiedBytes: bytes.length });
  await assert.rejects(verifyAssetPackageInventory(manifest, [], webcrypto), /missing=.*portraits\/a.bin/);
  await assert.rejects(verifyAssetPackageInventory(manifest, [...files, { path: 'rogue.txt', bytes }], webcrypto), /extra=rogue\.txt/);
  await assert.rejects(verifyAssetPackageInventory(manifest, [...files, ...files], webcrypto), /duplicate path/);
  await assert.rejects(verifyAssetPackageInventory(manifest, [{ path: record.path, bytes: new TextEncoder().encode('wrong bytes') }], webcrypto), /byte length|SHA-256/);
});
