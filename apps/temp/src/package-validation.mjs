import { createHash } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { validateAssetManifest } from '@ekd5/game-core';

const SHA256 = /^[a-f0-9]{64}$/;
const AUTO_METADATA = new Set(['README.md', 'LICENSE', 'LICENSE.txt', 'LICENSE.md', 'LICENCE', 'LICENCE.txt', 'NOTICE', 'NOTICE.txt']);

function safeRelative(value) {
  return typeof value === 'string' && value.length > 0 && !value.startsWith('/')
    && !/[\\%?#:\u0000-\u001f]/.test(value)
    && value.split('/').every(part => part && part !== '.' && part !== '..');
}

async function inventory(root, prefix = '') {
  const files = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    const absolute = path.join(root, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Installed package contains symlink: ${relative}`);
    if (entry.isDirectory()) files.push(...await inventory(absolute, relative));
    else if (entry.isFile()) files.push(relative);
    else throw new Error(`Unsupported package filesystem entry: ${relative}`);
  }
  return files;
}

export async function validateInstalledPackage(rootValue, expected, pinned) {
  if (!pinned || !SHA256.test(pinned.sourceSnapshotSha256 ?? '') || !SHA256.test(pinned.sourceT020ContentHash ?? '')) {
    throw new Error('Pinned source snapshot and T-020 content SHA-256 values are required');
  }
  const root = path.resolve(rootValue ?? '');
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
  validateAssetManifest(manifest);
  if (pkg.name !== expected.name || manifest.packageName !== expected.name) throw new Error(`${expected.env}: package name must be ${expected.name}`);
  if (pkg.version !== expected.version || manifest.packageVersion !== expected.version) throw new Error(`${expected.env}: package version must be ${expected.version}; package=${pkg.version}, manifest=${manifest.packageVersion}`);
  if (manifest.sourceSnapshotSha256 !== pinned.sourceSnapshotSha256) throw new Error(`${expected.name}: source snapshot does not match the pinned project input`);
  if (manifest.sourceT020ContentHash !== pinned.sourceT020ContentHash) throw new Error(`${expected.name}: T-020 content hash does not match the pinned project input`);
  if (!Array.isArray(pkg.files) || pkg.files.length === 0) throw new Error(`${expected.name}: package.json must declare an explicit files allowlist`);

  const assetPaths = new Set();
  const ids = new Set();
  for (const row of manifest.files) {
    if (!safeRelative(row.path) || assetPaths.has(row.path)) throw new Error(`${expected.name}: duplicate or unsafe manifest path ${row.path}`);
    if (ids.has(row.id)) throw new Error(`${expected.name}: duplicate asset ID ${row.id}`);
    assetPaths.add(row.path);
    ids.add(row.id);
    const bytes = await readFile(path.join(root, ...row.path.split('/')));
    const digest = createHash('sha256').update(bytes).digest('hex');
    if (bytes.byteLength !== row.sizeBytes || digest !== row.sha256) throw new Error(`${expected.name}: size/hash mismatch for ${row.path}`);
  }

  const actual = new Set(await inventory(root));
  const permitted = new Set(['package.json', 'manifest.json', ...assetPaths]);
  const declaredDirectories = [];
  for (const entry of pkg.files) {
    if (!safeRelative(entry)) throw new Error(`${expected.name}: unsafe package.json files entry ${entry}`);
    const absolute = path.join(root, ...entry.split('/'));
    const info = await stat(absolute).catch(() => undefined);
    if (!info) throw new Error(`${expected.name}: package.json files entry is missing: ${entry}`);
    if (info.isFile()) permitted.add(entry);
    else if (info.isDirectory()) declaredDirectories.push(`${entry}/`);
    else throw new Error(`${expected.name}: unsupported package files entry: ${entry}`);
  }
  for (const assetPath of assetPaths) {
    if (!pkg.files.includes(assetPath) && !declaredDirectories.some(prefix => assetPath.startsWith(prefix))) {
      throw new Error(`${expected.name}: package.json files allowlist omits registered asset ${assetPath}`);
    }
  }
  for (const name of AUTO_METADATA) if (actual.has(name)) permitted.add(name);
  const missing = [...permitted].filter(file => !actual.has(file));
  const extra = [...actual].filter(file => !permitted.has(file));
  if (missing.length || extra.length) throw new Error(`${expected.name}: complete package inventory mismatch; missing=${missing.join(',') || 'none'}; extra=${extra.join(',') || 'none'}`);
  return { root, folder: expected.folder, manifest };
}

export function validatePinnedPackages(packages, pinned) {
  if (packages.some(item => item.manifest.sourceSnapshotSha256 !== pinned.sourceSnapshotSha256
    || item.manifest.sourceT020ContentHash !== pinned.sourceT020ContentHash)) {
    throw new Error('Installed asset packages do not match the project-injected pinned snapshot/content hashes');
  }
  const ids = new Set();
  for (const item of packages) for (const row of item.manifest.files) {
    if (ids.has(row.id)) throw new Error(`Core/project packages overlap asset ID ${row.id}; resolve ownership before build`);
    ids.add(row.id);
  }
}
