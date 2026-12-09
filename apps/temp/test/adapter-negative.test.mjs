import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fetchVerifiedJsonAsset, validateGameProjectDefinition } from '@ekd5/game-core';
import { validateInstalledPackage, validatePinnedPackages } from '../src/package-validation.mjs';

const snapshot = 'a'.repeat(64);
const contentHash = 'b'.repeat(64);
const pinned = { sourceSnapshotSha256: snapshot, sourceT020ContentHash: contentHash };
const expected = { env: 'TEST_ASSET_DIR', name: '@ekd5/test-assets', version: '1.0.0', folder: 'test-assets' };
const bytes = Buffer.from('{"ok":true}', 'utf8');
const sha = value => createHash('sha256').update(value).digest('hex');

async function makePackage(root, overrides = {}, packageSpec = expected) {
  await mkdir(path.join(root, 'data'), { recursive: true });
  await writeFile(path.join(root, 'data/catalog.json'), bytes);
  const pkg = { name: overrides.packageName ?? packageSpec.name, version: packageSpec.version, files: ['data', 'manifest.json'] };
  const manifest = { schemaVersion: 1, packageName: overrides.packageName ?? packageSpec.name, packageVersion: packageSpec.version,
    sourceSnapshotSha256: snapshot, sourceT020ContentHash: contentHash, exportVersion: 'fixture',
    files: [{ id: 'catalog:test', path: 'data/catalog.json', sizeBytes: bytes.length, sha256: sha(bytes), source: 'fixture', evidenceStatus: 'CONFIRMED' }] };
  await writeFile(path.join(root, 'package.json'), JSON.stringify(pkg));
  await writeFile(path.join(root, 'manifest.json'), JSON.stringify({ ...manifest, ...overrides }));
  return root;
}

test('installed package validation rejects two mutually consistent packages from a wrong pinned source', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ekd5-wrong-pin-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const a = await makePackage(path.join(root, 'a'), { sourceSnapshotSha256: 'c'.repeat(64), sourceT020ContentHash: 'd'.repeat(64) });
  const b = await makePackage(path.join(root, 'b'), { packageName: '@ekd5/test-assets-b', sourceSnapshotSha256: 'c'.repeat(64), sourceT020ContentHash: 'd'.repeat(64) });
  await assert.rejects(validateInstalledPackage(a, expected, pinned), /source snapshot/);
  await assert.rejects(validateInstalledPackage(b, { ...expected, name: '@ekd5/test-assets-b' }, pinned), /source snapshot/);
  const rejectedA = { root: a, folder: 'test-a', manifest: JSON.parse(await readFile(path.join(a, 'manifest.json'), 'utf8')) };
  const rejectedB = { root: b, folder: 'test-b', manifest: JSON.parse(await readFile(path.join(b, 'manifest.json'), 'utf8')) };
  assert.throws(() => validatePinnedPackages([rejectedA, rejectedB], pinned), /pinned snapshot\/content hashes/);
});

test('complete package inventory rejects an unregistered top-level rogue file', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ekd5-rogue-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await makePackage(root);
  await writeFile(path.join(root, 'rogue.txt'), 'unregistered');
  await assert.rejects(validateInstalledPackage(root, expected, pinned), /inventory mismatch.*rogue\.txt/);
});

test('catalog loading rejects package-external IDs and corrupted manifest bytes', async () => {
  const record = { id: 'catalog:test', path: 'data/catalog.json', sizeBytes: bytes.length, sha256: sha(bytes), source: 'fixture', evidenceStatus: 'CONFIRMED',
    packageName: expected.name, packageVersion: expected.version, url: 'https://example.test/catalog.json', layer: 'project-base' };
  const calls = [];
  const fetcher = async url => { calls.push(url); return new Response(bytes); };
  const cryptoImpl = { subtle: { digest: async (_algorithm, data) => webcrypto.subtle.digest('SHA-256', data) } };
  await assert.rejects(fetchVerifiedJsonAsset('/data/catalog.json', new Map([[record.id, record]]), { fetcher, cryptoImpl }), /not registered/);
  assert.equal(calls.length, 0, 'unregistered ID fails before any URL is fetched');
  assert.deepEqual(await fetchVerifiedJsonAsset(record.id, new Map([[record.id, record]]), { fetcher, cryptoImpl }), { ok: true });
  await assert.rejects(fetchVerifiedJsonAsset(record.id, new Map([[record.id, { ...record, sha256: 'c'.repeat(64) }]]), { fetcher, cryptoImpl }), /SHA-256/);
});

test('project definition rejects external and legacy package manifest routes', () => {
  const definition = { projectId: 'fixture', version: '1', displayName: 'Fixture', mode: 'baseline',
    assetPackages: [{ packageName: '@ekd5/game-base-assets', packageVersion: '0.1.0',
      baseUrl: '/temp/assets/packages/game-base-assets/', manifestUrl: '/temp/assets/packages/game-base-assets/manifest.json' }],
    catalogUrls: { characters: 't020:characters.json' } };
  assert.doesNotThrow(() => validateGameProjectDefinition(definition));
  assert.throws(() => validateGameProjectDefinition({ ...definition, assetPackages: [{ ...definition.assetPackages[0],
    baseUrl: 'https://example.test/assets/', manifestUrl: 'https://example.test/assets/manifest.json' }] }), /local \/temp\/assets\/packages/);
  assert.throws(() => validateGameProjectDefinition({ ...definition, assetPackages: [{ ...definition.assetPackages[0],
    baseUrl: '/data/', manifestUrl: '/data/manifest.json' }] }), /local \/temp\/assets\/packages/);
});

test('Vite rejects two mutually wrong-source packages without replacing existing temp output', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ekd5-vite-preserve-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const badPin = { sourceSnapshotSha256: 'c'.repeat(64), sourceT020ContentHash: 'd'.repeat(64) };
  const core = await makePackage(path.join(root, 'core'), badPin,
    { env: 'EKD5_CORE_ASSETS_DIR', name: '@ekd5/game-base-assets', version: '0.1.0', folder: 'game-base-assets' });
  const project = await makePackage(path.join(root, 'project'), badPin,
    { env: 'EKD5_PROJECT_ASSETS_DIR', name: '@ekd5/game-data-2010', version: '0.3.0', folder: 'game-data-2010' });
  const outDir = path.join(root, 'dist', 'temp');
  await mkdir(outDir, { recursive: true });
  const sentinel = path.join(outDir, 'existing-build.txt');
  await writeFile(sentinel, 'preserve me');
  const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const viteCli = path.join(appRoot, 'node_modules', 'vite', 'bin', 'vite.js');
  const result = spawnSync(process.execPath, [viteCli, 'build', '--config', path.join(appRoot, 'vite.config.ts')], {
    cwd: appRoot, encoding: 'utf8', env: { ...process.env,
      EKD5_CORE_ASSETS_DIR: core, EKD5_PROJECT_ASSETS_DIR: project,
      EKD5_TEMP_OUT_DIR: outDir, EKD5_PINNED_SOURCE_SNAPSHOT_SHA256: snapshot,
      EKD5_PINNED_T020_CONTENT_SHA256: contentHash },
  });
  assert.notEqual(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.match(`${result.stdout}\n${result.stderr}`, /source snapshot/);
  assert.equal(await readFile(sentinel, 'utf8'), 'preserve me');
});
