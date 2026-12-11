import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateDamage, composeAssetLayers, composeDataLayers, fetchVerifiedAsset, validateAssetManifest, validateGameProjectDefinition } from '../dist/index.js';

const sha = 'a'.repeat(64);
const manifest = (packageName, packageVersion, files) => ({ schemaVersion: 1, packageName, packageVersion,
  sourceSnapshotSha256: sha, exportVersion: 'test', files });
const row = (id, value = id) => ({ id, path: `data/${id}.json`, sizeBytes: 2, sha256: sha, source: `source:${value}`, evidenceStatus: 'CONFIRMED' });

test('asset manifests reject duplicate IDs, invalid paths and malformed hashes', () => {
  assert.throws(() => validateAssetManifest(manifest('a', '1', [row('same'), row('same')])), /duplicate id/);
  assert.throws(() => validateAssetManifest(manifest('a', '1', [{ ...row('a'), path: '../escape' }])), /unsafe/);
  assert.throws(() => validateAssetManifest(manifest('a', '1', [{ ...row('a'), sha256: 'bad' }])), /SHA-256/);
  assert.throws(() => validateAssetManifest({ ...manifest(17, '1', []), packageName: 17 }), /packageName.*non-empty string/);
  assert.throws(() => validateAssetManifest(manifest('a', ' ', [])), /packageVersion.*non-empty string/);
  assert.throws(() => validateAssetManifest(manifest('a', '1', [{ ...row('a'), id: 9 }])), /missing or duplicate id/);
});

test('asset package resolution follows explicit Core → project precedence and reports provenance', () => {
  const core = manifest('@ekd5/game-base-assets', '0.1.0', [row('shared', 'core'), row('core-only')]);
  const project = manifest('@ekd5/game-data-2010', '0.3.0', [row('shared', 'project')]);
  const result = composeAssetLayers([
    { kind: 'core-default', manifest: core, baseUrl: '/assets/packages/game-base-assets/' },
    { kind: 'project-base', manifest: project, baseUrl: '/assets/packages/game-data-2010/' },
  ]);
  assert.equal(result.assets.get('shared').packageName, '@ekd5/game-data-2010');
  assert.equal(result.assets.get('shared').url, 'http://localhost/assets/packages/game-data-2010/data/shared.json');
  assert.equal(result.conflicts.length, 1);
  assert.deepEqual(result.conflicts[0], { id: 'shared', winnerPackage: '@ekd5/game-data-2010', winnerPackageVersion: '0.3.0',
    winnerSource: 'source:project', winnerLayer: 'project-base', replacedPackage: '@ekd5/game-base-assets',
    replacedPackageVersion: '0.1.0', replacedSource: 'source:core', replacedLayer: 'core-default', resolution: 'later-layer-wins' });
});

test('project asset routes are local and independent of the retired Temp app', () => {
  const descriptor = { packageName: 'assets', packageVersion: '1', baseUrl: '/assets/packages/assets/',
    manifestUrl: '/assets/packages/assets/manifest.json' };
  const definition = { projectId: 'test', version: '1', displayName: 'Test', mode: 'baseline', assetPackages: [descriptor] };
  assert.doesNotThrow(() => validateGameProjectDefinition(definition));
  assert.doesNotThrow(() => validateGameProjectDefinition({ ...definition, assetPackages: [{ ...descriptor,
    baseUrl: '/app/assets/packages/assets/', manifestUrl: '/app/assets/packages/assets/manifest.json' }] }));
  for (const baseUrl of ['https://example.test/assets/packages/assets/', '/../assets/packages/assets/']) {
    assert.throws(() => validateGameProjectDefinition({ ...definition, assetPackages: [{ ...descriptor,
      baseUrl, manifestUrl: `${baseUrl}manifest.json` }] }), /local \/assets\/packages\//);
  }
});

test('unconfirmed assets are omitted and out-of-order layers are rejected', () => {
  const hypothetical = manifest('project', '1.0', [{ ...row('maybe'), evidenceStatus: 'HYPOTHESIS' }]);
  const result = composeAssetLayers([{ kind: 'project-base', manifest: hypothetical, baseUrl: '/project/' }]);
  assert.equal(result.assets.size, 0);
  assert.throws(() => composeAssetLayers([
    { kind: 'project-base', manifest: hypothetical, baseUrl: '/project/' },
    { kind: 'core-default', manifest: manifest('core', '1.0', []), baseUrl: '/core/' },
  ]), /order/);
});

test('runtime asset bytes are checked against both manifest size and SHA-256', async () => {
  const record = { ...row('sample'), packageName: 'core', packageVersion: '1.0', url: 'https://example.test/sample', layer: 'core-default' };
  const bytes = new TextEncoder().encode('ok');
  const cryptoImpl = { subtle: { digest: async (_algorithm, input) => {
    const { createHash } = await import('node:crypto');
    const digest = createHash('sha256').update(input).digest();
    return digest.buffer.slice(digest.byteOffset, digest.byteOffset + digest.byteLength);
  } } };
  const fetcher = async () => new Response(bytes);
  const expected = await cryptoImpl.subtle.digest('SHA-256', bytes);
  record.sha256 = [...new Uint8Array(expected)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  assert.deepEqual(await fetchVerifiedAsset(record, { fetcher, cryptoImpl }), bytes);
  await assert.rejects(fetchVerifiedAsset({ ...record, sizeBytes: 3 }, { fetcher, cryptoImpl }), /byte length/);
  await assert.rejects(fetchVerifiedAsset({ ...record, sha256: 'b'.repeat(64) }, { fetcher, cryptoImpl }), /SHA-256/);
});

test('project overrides can edit, add, and remove values while recording conflicts and source', () => {
  const base = [{ layer: 'core-default', packageName: 'core', packageVersion: '1.0', source: 'core manifest', records: [{ id: 'existing', value: { hp: 10 } }] },
    { layer: 'project-base', packageName: 'project', packageVersion: '1.0', source: 'project manifest', records: [{ id: 'existing', value: { hp: 12 } }, { id: 'removed', value: { hp: 3 } }] }];
  const overlay = { schemaVersion: 1, projectId: 'project', version: 'draft-1', source: 'local draft', evidenceStatus: 'CONFIRMED',
    records: [{ id: 'existing', value: { hp: 20 } }, { id: 'new', value: { hp: 5 } }, { id: 'removed', value: null }] };
  const sourceManifests = JSON.stringify(base);
  const edited = composeDataLayers(base, [overlay]);
  assert.deepEqual(edited.records.get('existing').value, { hp: 20 });
  assert.equal(edited.records.get('existing').source, 'local draft');
  assert.equal(edited.records.get('existing').packageVersion, 'draft-1');
  assert.deepEqual(edited.records.get('new').value, { hp: 5 });
  assert.equal(edited.records.has('removed'), false);
  assert.equal(edited.conflicts.length, 3);
  assert.deepEqual(edited.conflicts[0], { id: 'existing', previousSource: 'core manifest', previousPackage: 'core', previousVersion: '1.0',
    winnerSource: 'project manifest', winnerPackage: 'project', winnerVersion: '1.0', layer: 'project-base', action: 'replaced' });
  assert.deepEqual(edited.conflicts[1], { id: 'existing', previousSource: 'project manifest', previousPackage: 'project', previousVersion: '1.0',
    winnerSource: 'local draft', winnerPackage: 'project', winnerVersion: 'draft-1', layer: 'project-override', action: 'replaced' });
  assert.deepEqual(edited.conflicts[2], { id: 'removed', previousSource: 'project manifest', previousPackage: 'project', previousVersion: '1.0',
    winnerSource: 'local draft', winnerPackage: 'project', winnerVersion: 'draft-1', layer: 'project-override', action: 'removed' });
  const reset = composeDataLayers(base);
  assert.deepEqual(reset.records.get('existing').value, { hp: 12 });
  assert.equal(reset.records.has('new'), false);
  assert.equal(reset.records.has('removed'), true);
  assert.equal(JSON.stringify(base), sourceManifests, 'editing overlay must not mutate installed package layers');
});

test('damage contract reports UNKNOWN and never returns a guessed value', () => {
  const result = calculateDamage({ attackerId: 'a', defenderId: 'b' });
  assert.equal(result.status, 'UNKNOWN');
  assert.equal(result.available, false);
  assert.equal('amount' in result, false);
  assert.throws(() => calculateDamage({ attackerId: '', defenderId: 'b' }), /requires/);
});

test('confirmed damage rules must have confirmed evidence and return a finite non-negative value', () => {
  const rule = { status: 'CONFIRMED', evidence: { status: 'CONFIRMED', source: 'approved rule' }, calculate: () => 7 };
  assert.deepEqual(calculateDamage({ attackerId: 'a', defenderId: 'b' }, rule), { status: 'AVAILABLE', available: true, amount: 7, evidence: rule.evidence });
  assert.equal(calculateDamage({ attackerId: 'a', defenderId: 'b' }, { ...rule, evidence: { status: 'HYPOTHESIS', source: 'candidate' } }).status, 'UNKNOWN');
  assert.throws(() => calculateDamage({ attackerId: 'a', defenderId: 'b' }, { ...rule, calculate: () => Infinity }), /finite/);
});
