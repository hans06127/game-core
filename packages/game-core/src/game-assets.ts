import { fetchVerifiedAsset } from './assets.js';
import type { GameAssetMappingRecord, GameAssetMappingTable, GameAssetTrace, LocatedAsset } from './types.js';

const SHA256 = /^[a-f0-9]{64}$/;
const EVIDENCE = ['CONFIRMED', 'HYPOTHESIS', 'UNKNOWN', 'REJECTED'] as const;

export function validateGameAssetMappingTable(value: unknown): asserts value is GameAssetMappingTable {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Game asset mapping table must be an object');
  const table = value as Partial<GameAssetMappingTable>;
  if (table.schemaVersion !== 1) throw new TypeError('Unsupported game asset mapping schemaVersion');
  if (!Array.isArray(table.mappings)) throw new TypeError('Game asset mapping table mappings must be an array');
  const gameIds = new Set<string>();
  for (const [index, raw] of table.mappings.entries()) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError(`Game asset mapping row ${index} must be an object`);
    const row = raw as Partial<GameAssetMappingRecord>;
    if (typeof row.gameId !== 'string' || !row.gameId.trim() || gameIds.has(row.gameId)) {
      throw new TypeError(`Game asset mapping has missing or duplicate gameId at row ${index}`);
    }
    if (!EVIDENCE.includes(row.evidenceStatus as typeof EVIDENCE[number])) throw new TypeError(`Game asset mapping ${row.gameId} has invalid evidenceStatus`);
    if (typeof row.source !== 'string' || !row.source.trim()) throw new TypeError(`Game asset mapping ${row.gameId} has no source`);
    if (row.sourceSha256 !== undefined && (typeof row.sourceSha256 !== 'string' || !SHA256.test(row.sourceSha256))) {
      throw new TypeError(`Game asset mapping ${row.gameId} has an invalid source SHA-256`);
    }
    if (row.assetId !== undefined && (typeof row.assetId !== 'string' || !row.assetId.trim())) {
      throw new TypeError(`Game asset mapping ${row.gameId} has an invalid assetId`);
    }
    if (row.evidenceStatus === 'CONFIRMED' && !row.assetId) throw new TypeError(`Confirmed game asset mapping ${row.gameId} requires assetId`);
    if (row.note !== undefined && (typeof row.note !== 'string' || !row.note.trim())) throw new TypeError(`Game asset mapping ${row.gameId} has an invalid note`);
    gameIds.add(row.gameId);
  }
}

export type GameAssetResolution =
  | { status: 'RESOLVED'; mapping: GameAssetMappingRecord; trace: GameAssetTrace; asset: LocatedAsset }
  | { status: 'UNKNOWN'; gameId: string; reason: 'no-mapping' | 'mapping-unconfirmed' | 'asset-unavailable'; evidenceStatus?: GameAssetMappingRecord['evidenceStatus']; source?: string };

/**
 * Resolves only an exact, explicit gameId mapping. It never searches by names,
 * filenames, ordinals, or similarity; the package and URL come from the loaded
 * manifest layer that owns the mapped asset ID.
 */
export function resolveGameAsset(gameId: string, table: GameAssetMappingTable,
  assets: ReadonlyMap<string, LocatedAsset>): GameAssetResolution {
  if (typeof gameId !== 'string' || !gameId.trim()) throw new TypeError('gameId must be a non-empty string');
  validateGameAssetMappingTable(table);
  const mapping = table.mappings.find(row => row.gameId === gameId);
  if (!mapping) return { status: 'UNKNOWN', gameId, reason: 'no-mapping' };
  if (mapping.evidenceStatus !== 'CONFIRMED' || !mapping.assetId) {
    return { status: 'UNKNOWN', gameId, reason: 'mapping-unconfirmed', evidenceStatus: mapping.evidenceStatus, source: mapping.source };
  }
  const asset = assets.get(mapping.assetId);
  if (!asset || asset.id !== mapping.assetId || asset.evidenceStatus !== 'CONFIRMED') {
    return { status: 'UNKNOWN', gameId, reason: 'asset-unavailable', evidenceStatus: mapping.evidenceStatus, source: mapping.source };
  }
  return {
    status: 'RESOLVED', mapping, asset,
    trace: {
      gameId, assetId: asset.id, packageName: asset.packageName, packageVersion: asset.packageVersion,
      path: asset.path, url: asset.url, sizeBytes: asset.sizeBytes, sha256: asset.sha256,
      assetSource: asset.source, mappingSource: mapping.source,
      ...(mapping.sourceSha256 ? { mappingSourceSha256: mapping.sourceSha256 } : {}), evidenceStatus: 'CONFIRMED',
    },
  };
}

export async function fetchVerifiedGameAsset(gameId: string, table: GameAssetMappingTable,
  assets: ReadonlyMap<string, LocatedAsset>, options: { fetcher?: typeof fetch; cryptoImpl?: Crypto } = {}) {
  const resolution = resolveGameAsset(gameId, table, assets);
  if (resolution.status !== 'RESOLVED') throw new Error(`Game asset ${gameId} is ${resolution.status}: ${resolution.reason}`);
  const bytes = await fetchVerifiedAsset(resolution.asset, options);
  return { trace: resolution.trace, bytes };
}
