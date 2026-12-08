import type { AssetPackageManifest, LocatedAsset } from './types.js';

const SHA256 = /^[a-f0-9]{64}$/;

export function validateAssetManifest(value: unknown): asserts value is AssetPackageManifest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Asset manifest must be an object');
  const manifest = value as Partial<AssetPackageManifest>;
  if (manifest.schemaVersion !== 1) throw new TypeError('Unsupported asset manifest schemaVersion');
  for (const [field, entry] of [['packageName', manifest.packageName], ['packageVersion', manifest.packageVersion], ['exportVersion', manifest.exportVersion]] as const) {
    if (typeof entry !== 'string' || !entry.trim()) throw new TypeError(`Asset manifest ${field} must be a non-empty string`);
  }
  if (!SHA256.test(manifest.sourceSnapshotSha256 ?? '')) throw new TypeError('Asset manifest sourceSnapshotSha256 must be SHA-256');
  if (!Array.isArray(manifest.files)) throw new TypeError('Asset manifest files must be an array');
  const ids = new Set<string>();
  const paths = new Set<string>();
  for (const [index, file] of manifest.files.entries()) {
    if (!file || typeof file !== 'object') throw new TypeError(`Asset manifest row ${index} must be an object`);
    if (typeof file.id !== 'string' || !file.id.trim() || ids.has(file.id)) throw new TypeError(`Asset manifest has missing or duplicate id at row ${index}: ${String(file.id ?? '')}`);
    if (typeof file.source !== 'string' || !file.source.trim()) throw new TypeError(`Asset manifest row ${file.id} has no source`);
    if (!isSafeAssetPath(file.path) || paths.has(file.path)) throw new TypeError(`Asset manifest has unsafe or duplicate path at row ${index}: ${file.path}`);
    if (!Number.isSafeInteger(file.sizeBytes) || file.sizeBytes < 0) throw new TypeError(`Asset manifest row ${file.id} has invalid sizeBytes`);
    if (!SHA256.test(file.sha256)) throw new TypeError(`Asset manifest row ${file.id} has invalid SHA-256`);
    if (!['CONFIRMED', 'HYPOTHESIS', 'UNKNOWN', 'REJECTED'].includes(file.evidenceStatus)) throw new TypeError(`Asset manifest row ${file.id} has invalid evidence status`);
    ids.add(file.id);
    paths.add(file.path);
  }
}

export interface AssetPackageBytes { path: string; bytes: Uint8Array }

/** Validates the complete asset-file closure supplied by an installed package. */
export async function verifyAssetPackageInventory(manifest: AssetPackageManifest, files: readonly AssetPackageBytes[], cryptoImpl: Crypto = crypto): Promise<{ verifiedFiles: number; verifiedBytes: number }> {
  validateAssetManifest(manifest);
  if (!Array.isArray(files)) throw new TypeError('Asset package inventory must be an array');
  const provided = new Map<string, Uint8Array>();
  for (const [index, row] of files.entries()) {
    if (!row || typeof row !== 'object' || !isSafeAssetPath(row.path) || !(row.bytes instanceof Uint8Array)) {
      throw new TypeError(`Asset package inventory row ${index} must contain a safe path and Uint8Array bytes`);
    }
    if (provided.has(row.path)) throw new Error(`Asset package inventory has duplicate path ${row.path}`);
    provided.set(row.path, row.bytes);
  }
  const expected = new Set(manifest.files.map(row => row.path));
  const missing = [...expected].filter(path => !provided.has(path));
  const extra = [...provided.keys()].filter(path => !expected.has(path));
  if (missing.length || extra.length) {
    throw new Error(`Asset package inventory differs from manifest; missing=${missing.join(',') || 'none'}; extra=${extra.join(',') || 'none'}`);
  }
  let verifiedBytes = 0;
  for (const record of manifest.files) {
    const bytes = provided.get(record.path)!;
    if (bytes.byteLength !== record.sizeBytes) throw new Error(`Asset ${record.id} byte length does not match its manifest`);
    const digest = await cryptoImpl.subtle.digest('SHA-256', bytes);
    const actual = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    if (actual !== record.sha256) throw new Error(`Asset ${record.id} SHA-256 does not match its manifest`);
    verifiedBytes += bytes.byteLength;
  }
  return { verifiedFiles: provided.size, verifiedBytes };
}

export function isSafeAssetPath(path: string): boolean {
  if (typeof path !== 'string' || path.length === 0 || path.startsWith('/') || /[\\%?#:\u0000-\u001f]/.test(path)) return false;
  return path.split('/').every(segment => segment.length > 0 && segment !== '.' && segment !== '..');
}

export async function loadAssetManifest(url: string, fetcher: typeof fetch = fetch): Promise<AssetPackageManifest> {
  if (!url) throw new TypeError('Asset manifest URL is required');
  const response = await fetcher(url);
  if (!response.ok) throw new Error(`Could not load asset manifest ${url}: HTTP ${response.status}`);
  const manifest: unknown = await response.json();
  validateAssetManifest(manifest);
  return manifest;
}

export function locateAsset(manifest: AssetPackageManifest, id: string, baseUrl: string,
  layer: LocatedAsset['layer']): LocatedAsset | undefined {
  validateAssetManifest(manifest);
  if (!baseUrl.endsWith('/')) throw new TypeError('Asset package baseUrl must end in /');
  const file = manifest.files.find(row => row.id === id);
  if (!file) return undefined;
  if (file.evidenceStatus !== 'CONFIRMED') throw new Error(`Asset ${id} is ${file.evidenceStatus}; refusing to resolve it as established content`);
  const origin = typeof location === 'undefined' ? 'http://localhost/' : location.origin;
  return { ...file, packageName: manifest.packageName, packageVersion: manifest.packageVersion,
    url: new URL(file.path, new URL(baseUrl, origin)).href, layer };
}

export async function fetchVerifiedAsset(record: LocatedAsset, options: {
  fetcher?: typeof fetch;
  cryptoImpl?: Crypto;
} = {}): Promise<Uint8Array> {
  const fetcher = options.fetcher ?? fetch;
  const cryptoImpl = options.cryptoImpl ?? crypto;
  if (!record || record.evidenceStatus !== 'CONFIRMED') throw new Error('Asset provenance is not confirmed');
  const response = await fetcher(record.url);
  if (!response.ok) throw new Error(`Asset request failed for ${record.id}: HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength !== record.sizeBytes) throw new Error(`Asset ${record.id} byte length does not match its manifest`);
  const digest = await cryptoImpl.subtle.digest('SHA-256', bytes);
  const actual = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  if (actual !== record.sha256) throw new Error(`Asset ${record.id} SHA-256 does not match its manifest`);
  return bytes;
}

export async function fetchVerifiedJsonAsset<T = unknown>(id: string, assets: ReadonlyMap<string, LocatedAsset>, options: {
  fetcher?: typeof fetch;
  cryptoImpl?: Crypto;
} = {}): Promise<T> {
  if (typeof id !== 'string' || !id.trim()) throw new TypeError('Catalog asset ID must be a non-empty string');
  const record = assets.get(id);
  if (!record || record.id !== id) throw new Error(`Catalog asset ID is not registered in an installed manifest: ${id}`);
  const bytes = await fetchVerifiedAsset(record, options);
  const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  try {
    return JSON.parse(source) as T;
  } catch (error) {
    throw new Error(`Catalog asset ${id} is not valid JSON`, { cause: error });
  }
}
