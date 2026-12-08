import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = process.env.T020_DATA_ROOT;

async function fixture(t) {
  assert.ok(source, 'set T020_DATA_ROOT to the approved pinned T-020 data root');
  const temp = await mkdtemp(path.join(os.tmpdir(), 'ekd5-base-recovery-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const root = path.join(temp, 'package');
  await cp(packageRoot, root, { recursive: true, filter: src => !src.includes(`${path.sep}node_modules${path.sep}`) });
  return root;
}

function runBuild(root, sourceRoot = source) {
  const result = spawnSync(process.execPath, [path.join(root, 'scripts', 'build.mjs')], {
    cwd: root, encoding: 'utf8', env: { ...process.env, T020_DATA_ROOT: sourceRoot },
  });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
}

async function assertBuiltData(root) {
  const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
  assert.equal(manifest.sourceT020ContentHash, JSON.parse(await readFile(path.join(source, 'manifest.json'), 'utf8')).deterministicContentHash);
  for (const row of manifest.files) {
    const bytes = await readFile(path.join(root, ...row.path.split('/')));
    assert.equal(bytes.byteLength, row.sizeBytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), row.sha256);
  }
}

test('builder restores old data after interruption immediately after data→previous', async t => {
  const root = await fixture(t);
  await rename(path.join(root, 'data'), path.join(root, '.data-previous'));
  runBuild(root);
  await assertBuiltData(root);
});

test('builder restores both old data and manifest after interrupted two-part replacement', async t => {
  const root = await fixture(t);
  await rename(path.join(root, 'data'), path.join(root, '.data-previous'));
  await rename(path.join(root, 'manifest.json'), path.join(root, '.manifest-previous.json'));
  await mkdir(path.join(root, 'data'), { recursive: true });
  await writeFile(path.join(root, 'data', 'partial'), 'interrupted');
  runBuild(root);
  await assertBuiltData(root);
});

test('invalid source input fails before changing the prior package', async t => {
  const root = await fixture(t);
  const beforeManifest = await readFile(path.join(root, 'manifest.json'));
  const beforeData = await readFile(path.join(root, 'data/images/units/Unit_mov/entry-0000/frame-000.png'));
  const result = spawnSync(process.execPath, [path.join(root, 'scripts', 'build.mjs')], {
    cwd: root, encoding: 'utf8', env: { ...process.env, T020_DATA_ROOT: path.join(root, 'missing-source') },
  });
  assert.notEqual(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.deepEqual(await readFile(path.join(root, 'manifest.json')), beforeManifest);
  assert.deepEqual(await readFile(path.join(root, 'data/images/units/Unit_mov/entry-0000/frame-000.png')), beforeData);
});
