export type EvidenceStatus = 'CONFIRMED' | 'HYPOTHESIS' | 'UNKNOWN' | 'REJECTED';

export interface EvidenceReference {
  status: EvidenceStatus;
  source: string;
  sourceSha256?: string;
  note?: string;
}

export interface AssetFileRecord {
  id: string;
  path: string;
  sizeBytes: number;
  sha256: string;
  source: string;
  evidenceStatus: EvidenceStatus;
  mediaType?: string;
  scope?: string;
  licenseStatus?: 'CONFIRMED' | 'NOT_REVIEWED' | 'RESTRICTED';
}

export interface AssetPackageManifest {
  schemaVersion: 1;
  packageName: string;
  packageVersion: string;
  sourceSnapshotSha256: string;
  sourceT020ContentHash?: string;
  exportVersion: string;
  files: AssetFileRecord[];
}

export interface GameProjectDefinition {
  projectId: string;
  version: string;
  displayName: string;
  mode: 'baseline' | 'draft';
  assetPackages: Array<{
    packageName: string;
    packageVersion: string;
    manifestUrl: string;
    baseUrl: string;
  }>;
  catalogUrls?: Record<string, string>;
}

export interface LocatedAsset extends AssetFileRecord {
  packageName: string;
  packageVersion: string;
  url: string;
  layer: 'core-default' | 'project-base' | 'project-override';
}

export interface GameAssetMappingRecord {
  gameId: string;
  assetId?: string;
  evidenceStatus: EvidenceStatus;
  source: string;
  sourceSha256?: string;
  note?: string;
}

export interface GameAssetMappingTable {
  schemaVersion: 1;
  mappings: GameAssetMappingRecord[];
}

export interface GameAssetTrace {
  gameId: string;
  assetId: string;
  packageName: string;
  packageVersion: string;
  path: string;
  url: string;
  sizeBytes: number;
  sha256: string;
  assetSource: string;
  mappingSource: string;
  mappingSourceSha256?: string;
  evidenceStatus: 'CONFIRMED';
}

export interface LayerConflict {
  id: string;
  winnerPackage: string;
  winnerPackageVersion: string;
  winnerSource: string;
  winnerLayer: LocatedAsset['layer'];
  replacedPackage: string;
  replacedPackageVersion: string;
  replacedSource: string;
  replacedLayer: LocatedAsset['layer'];
  resolution: 'later-layer-wins';
}

export interface LayeredAssetsResult {
  assets: Map<string, LocatedAsset>;
  conflicts: LayerConflict[];
}

export interface DamageInput {
  attackerId: string;
  defenderId: string;
  context?: Record<string, unknown>;
}

export interface DamageResult {
  status: 'UNKNOWN' | 'AVAILABLE';
  available: boolean;
  amount?: number;
  evidence?: EvidenceReference;
  reason?: string;
}
