import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(here, '..');
const sourceRoot = process.env.T020_DATA_ROOT;
const expectedSnapshot = '8a0b2e6755cbec7f59b6f23cba441616a79cbfb518b563f29d2c032957b59898';
const expectedExportVersion = '0.2.12';
const allowlist = JSON.parse(await readFile(path.join(packageRoot, 'source-allowlist.json'), 'utf8'));
const classification = JSON.parse(await readFile(path.join(packageRoot, 'classification.json'), 'utf8'));
let templateManifest;
try {
  templateManifest = JSON.parse(await readFile(path.join(packageRoot, 'manifest.json'), 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  templateManifest = JSON.parse(await readFile(path.join(packageRoot, '.manifest-previous.json'), 'utf8'));
}

if (!sourceRoot) throw new Error('T020_DATA_ROOT must point to the approved pinned T-020 data directory');
const source = path.resolve(sourceRoot);
const sourceManifest = JSON.parse(await readFile(path.join(source, 'manifest.json'), 'utf8'));
if (sourceManifest.sourceSnapshotHash !== expectedSnapshot || sourceManifest.exportVersion !== expectedExportVersion) {
  throw new Error(`T-020 source mismatch: expected ${expectedSnapshot} / ${expectedExportVersion}, got ${sourceManifest.sourceSnapshotHash} / ${sourceManifest.exportVersion}`);
}
if (!/^[a-f0-9]{64}$/.test(sourceManifest.deterministicContentHash ?? '')
  || templateManifest.sourceT020ContentHash !== sourceManifest.deterministicContentHash) {
  throw new Error('T-020 content hash differs from the base-assets package template');
}
if (!Array.isArray(allowlist.t020Paths) || new Set(allowlist.t020Paths).size !== allowlist.t020Paths.length) throw new Error('Allowlist must contain unique t020Paths');
if (allowlist.t020Paths.length !== classification.items.length || templateManifest.files.length !== classification.items.length) throw new Error('Allowlist, classification, and manifest counts must agree');
const outputIndex = new Map(sourceManifest.outputFiles.map(row => [row.path, row]));
const packageIndex = new Map(templateManifest.files.map(row => [row.id, row]));
const classificationIndex = new Map(classification.items.map(row => [row.t020Path, row]));
const stage = path.join(packageRoot, '.data-next');
const current = path.join(packageRoot, 'data');
const previous = path.join(packageRoot, '.data-previous');
const manifestPath = path.join(packageRoot, 'manifest.json');
const manifestNext = path.join(packageRoot, '.manifest-next.json');
const manifestPrevious = path.join(packageRoot, '.manifest-previous.json');

async function exists(pathname) { return stat(pathname).then(() => true, error => error.code === 'ENOENT' ? false : Promise.reject(error)); }
async function installedDataMatchesManifest() {
  try {
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    if (!Array.isArray(manifest.files)) return false;
    for (const row of manifest.files) {
      const relative = row.path?.startsWith('data/') ? row.path.slice('data/'.length) : '';
      if (!relative || relative.split('/').some(part => !part || part === '.' || part === '..')) return false;
      const bytes = await readFile(path.join(current, ...relative.split('/')));
      if (bytes.byteLength !== row.sizeBytes || createHash('sha256').update(bytes).digest('hex') !== row.sha256) return false;
    }
    return true;
  } catch { return false; }
}

// Recover a prior two-step swap before removing any staging or backup directory.
if (await exists(previous)) {
  if (await installedDataMatchesManifest()) {
    await rm(previous, { recursive: true, force: true });
    await rm(manifestPrevious, { force: true });
  } else {
    await rm(current, { recursive: true, force: true });
    await rename(previous, current);
    if (await exists(manifestPrevious)) {
      await rm(manifestPath, { force: true });
      await rename(manifestPrevious, manifestPath);
    }
  }
} else if (!(await exists(current)) && await exists(manifestPrevious)) {
  await rename(manifestPrevious, manifestPath);
}
await rm(stage, { recursive: true, force: true });
await rm(manifestNext, { force: true });
await mkdir(stage, { recursive: true });
const actualRows = [];
try {
  for (const sourcePath of allowlist.t020Paths) {
    const sourceRow = outputIndex.get(sourcePath);
    if (!sourceRow) throw new Error(`Allowlisted source path is absent from T-020 manifest: ${sourcePath}`);
    const classificationRow = classificationIndex.get(sourcePath);
    const targetRow = packageIndex.get(`t020:${sourcePath}`);
    if (!classificationRow || classificationRow.evidenceStatus !== 'CONFIRMED' || !targetRow) throw new Error(`No confirmed scoped classification/manifest row for ${sourcePath}`);
    if (targetRow.sizeBytes !== sourceRow.sizeBytes || targetRow.sha256 !== sourceRow.sha256) throw new Error(`Pinned manifest bytes/hash differ for ${sourcePath}`);
    const relativeTarget = targetRow.path;
    if (!relativeTarget.startsWith('data/') || relativeTarget.includes('..')) throw new Error(`Unsafe package path: ${relativeTarget}`);
    const bytes = await readFile(path.join(source, ...sourcePath.split('/')));
    const hash = createHash('sha256').update(bytes).digest('hex');
    if (bytes.byteLength !== sourceRow.sizeBytes || hash !== sourceRow.sha256) throw new Error(`Source file failed size/hash check: ${sourcePath}`);
    const destination = path.join(stage, ...relativeTarget.slice('data/'.length).split('/'));
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, bytes, { flag: 'wx' });
    actualRows.push({ id: targetRow.id, path: relativeTarget, sizeBytes: bytes.byteLength, sha256: hash,
      source: targetRow.source, evidenceStatus: targetRow.evidenceStatus, scope: targetRow.scope });
  }
  if (actualRows.length !== sourceManifest.outputFiles.filter(row => allowlist.t020Paths.includes(row.path)).length) throw new Error('A registered allowlist source file was not packaged');
  const allowed = new Set(templateManifest.files.map(row => row.path.slice('data/'.length)));
  const walk = async folder => {
    const rows = [];
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const absolute = path.join(folder, entry.name);
      if (entry.isDirectory()) rows.push(...await walk(absolute)); else rows.push(path.relative(stage, absolute).split(path.sep).join('/'));
    }
    return rows;
  };
  const written = await walk(stage);
  if (written.length !== allowed.size || written.some(file => !allowed.has(file))) throw new Error('Generated data file list differs from manifest');

  const outputManifest = { ...templateManifest, sourceT020ContentHash: sourceManifest.deterministicContentHash, files: actualRows };
  await writeFile(manifestNext, `${JSON.stringify(outputManifest, null, 2)}\n`);
  let movedData = false;
  let movedManifest = false;
  try {
    if (await exists(current)) { await rename(current, previous); movedData = true; }
    if (await exists(manifestPath)) { await rename(manifestPath, manifestPrevious); movedManifest = true; }
    await rename(stage, current);
    await rename(manifestNext, manifestPath);
    await rm(previous, { recursive: true, force: true });
    await rm(manifestPrevious, { force: true });
  } catch (error) {
    await rm(current, { recursive: true, force: true });
    if (movedData) try { await rename(previous, current); } catch { /* retain original build error */ }
    if (movedManifest) {
      await rm(manifestPath, { force: true });
      try { await rename(manifestPrevious, manifestPath); } catch { /* retain original build error */ }
    }
    throw error;
  }
  console.log(`Built ${actualRows.length} scoped assets from ${expectedExportVersion}: ${actualRows.map(row => row.id).join(', ')}`);
} catch (error) {
  await rm(stage, { recursive: true, force: true });
  await rm(manifestNext, { force: true });
  throw error;
}
