import { validateAssetManifest } from './assets.js';
import type { AssetPackageManifest, LayeredAssetsResult, LocatedAsset } from './types.js';

export interface AssetLayer {
  kind: LocatedAsset['layer'];
  manifest: AssetPackageManifest;
  baseUrl: string;
}

const ORDER: LocatedAsset['layer'][] = ['core-default', 'project-base', 'project-override'];

export function composeAssetLayers(layers: AssetLayer[]): LayeredAssetsResult {
  const assets = new Map<string, LocatedAsset>();
  const conflicts: LayeredAssetsResult['conflicts'] = [];
  let previousRank = -1;
  for (const layer of layers) {
    const rank = ORDER.indexOf(layer.kind);
    if (rank < 0 || rank < previousRank) throw new TypeError('Asset layers must follow Core default → project base → project override order');
    previousRank = rank;
    if (!layer.baseUrl.endsWith('/')) throw new TypeError(`Asset base URL for ${layer.manifest.packageName} must end in /`);
    validateAssetManifest(layer.manifest);
    for (const file of layer.manifest.files) {
      if (file.evidenceStatus !== 'CONFIRMED') continue;
      const origin = typeof location === 'undefined' ? 'http://localhost/' : location.origin;
      const next: LocatedAsset = { ...file, packageName: layer.manifest.packageName,
        packageVersion: layer.manifest.packageVersion, url: new URL(file.path, new URL(layer.baseUrl, origin)).href, layer: layer.kind };
      const current = assets.get(file.id);
      if (current) conflicts.push({ id: file.id, winnerPackage: next.packageName, winnerLayer: next.layer,
        winnerPackageVersion: next.packageVersion, winnerSource: next.source,
        replacedPackage: current.packageName, replacedPackageVersion: current.packageVersion,
        replacedSource: current.source, replacedLayer: current.layer, resolution: 'later-layer-wins' });
      assets.set(file.id, next);
    }
  }
  return { assets, conflicts };
}

export interface ProjectOverride<T> {
  schemaVersion: 1;
  projectId: string;
  version: string;
  source: string;
  evidenceStatus: 'CONFIRMED' | 'HYPOTHESIS' | 'UNKNOWN' | 'REJECTED';
  records: Array<{ id: string; value: T | null }>;
}

export interface DataLayer<T> {
  layer: 'core-default' | 'project-base' | 'project-override';
  packageName: string;
  packageVersion: string;
  source: string;
  evidenceStatus?: 'CONFIRMED' | 'HYPOTHESIS' | 'UNKNOWN' | 'REJECTED';
  records: Array<{ id: string; value: T }>;
}

export interface DataConflict {
  id: string;
  previousSource: string;
  previousPackage: string;
  previousVersion: string;
  winnerSource: string;
  winnerPackage: string;
  winnerVersion: string;
  layer: DataLayer<unknown>['layer'];
  action: 'replaced' | 'removed';
}

export function composeDataLayers<T>(layers: DataLayer<T>[], overrides: ProjectOverride<T>[] = []) {
  const output = new Map<string, { value: T; source: string; packageName: string; packageVersion: string;
    layer: DataLayer<T>['layer']; evidenceStatus: 'CONFIRMED' | 'HYPOTHESIS' | 'UNKNOWN' | 'REJECTED' }>();
  const conflicts: DataConflict[] = [];
  let rank = -1;
  for (const layer of layers) {
    const nextRank = ORDER.indexOf(layer.layer);
    if (nextRank < rank) throw new TypeError('Data layers must follow Core default → project base → project override order');
    rank = nextRank;
    for (const record of layer.records) {
      if (!record.id) throw new TypeError(`Data layer ${layer.packageName} contains an empty id`);
      const previous = output.get(record.id);
      if (previous) conflicts.push({ id: record.id, previousSource: previous.source, previousPackage: previous.packageName,
        previousVersion: previous.packageVersion, winnerSource: layer.source, winnerPackage: layer.packageName,
        winnerVersion: layer.packageVersion, layer: layer.layer, action: 'replaced' });
      output.set(record.id, { value: record.value, source: layer.source, packageName: layer.packageName, packageVersion: layer.packageVersion, layer: layer.layer,
        evidenceStatus: layer.evidenceStatus ?? 'UNKNOWN' });
    }
  }
  for (const overlay of overrides) {
    if (!overlay.projectId || !overlay.version || !overlay.source) throw new TypeError('Project override requires projectId, version, and source');
    if (overlay.schemaVersion !== 1 || !['CONFIRMED', 'HYPOTHESIS', 'UNKNOWN', 'REJECTED'].includes(overlay.evidenceStatus)) {
      throw new TypeError(`Project override ${overlay.projectId} has unsupported schema or evidence status`);
    }
    const seen = new Set<string>();
    for (const row of overlay.records) {
      if (!row.id || seen.has(row.id)) throw new TypeError(`Project override ${overlay.projectId} contains empty or duplicate id: ${row.id}`);
      seen.add(row.id);
      const previous = output.get(row.id);
      if (previous) conflicts.push({ id: row.id, previousSource: previous.source, previousPackage: previous.packageName,
        previousVersion: previous.packageVersion, winnerSource: overlay.source, winnerPackage: overlay.projectId,
        winnerVersion: overlay.version, layer: 'project-override', action: row.value === null ? 'removed' : 'replaced' });
      if (row.value === null) output.delete(row.id);
      else output.set(row.id, { value: row.value, source: overlay.source, packageName: overlay.projectId,
        packageVersion: overlay.version, layer: 'project-override', evidenceStatus: overlay.evidenceStatus });
    }
  }
  return { records: output, conflicts };
}
