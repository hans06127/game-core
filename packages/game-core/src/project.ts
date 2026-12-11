import type { GameProjectDefinition } from './types.js';

export function validateGameProjectDefinition(value: unknown): asserts value is GameProjectDefinition {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Project definition must be an object');
  const project = value as Partial<GameProjectDefinition>;
  if (!project.projectId || !project.version || !project.displayName) throw new TypeError('Project definition requires projectId, version, and displayName');
  if (project.mode !== 'baseline' && project.mode !== 'draft') throw new TypeError('Project definition mode must be baseline or draft');
  if (!Array.isArray(project.assetPackages)) throw new TypeError('Project definition assetPackages must be an array');
  const names = new Set<string>();
  for (const item of project.assetPackages) {
    if (typeof item.packageName !== 'string' || !item.packageName.trim()
      || typeof item.packageVersion !== 'string' || !item.packageVersion.trim()
      || typeof item.manifestUrl !== 'string' || typeof item.baseUrl !== 'string') {
      throw new TypeError('Project asset package descriptor is incomplete');
    }
    if (!/^\/(?:[a-z0-9-]+\/)*assets\/packages\/[a-z0-9-]+\/$/.test(item.baseUrl)
      || item.manifestUrl !== `${item.baseUrl}manifest.json`) {
      throw new TypeError(`Project asset package ${item.packageName} must use a local /assets/packages/ manifest route`);
    }
    if (names.has(item.packageName)) throw new TypeError(`Project definition has duplicate asset package: ${item.packageName}`);
    names.add(item.packageName);
  }
  if (project.catalogUrls !== undefined) {
    if (!project.catalogUrls || typeof project.catalogUrls !== 'object' || Array.isArray(project.catalogUrls)) {
      throw new TypeError('Project definition catalogUrls must be an object mapping catalog names to manifest asset IDs');
    }
    for (const [key, id] of Object.entries(project.catalogUrls)) {
      if (!key.trim() || typeof id !== 'string' || !id.trim()) throw new TypeError(`Project catalog ${key} requires a non-empty manifest asset ID`);
    }
  }
}

export function readGameProjectDefinition(source: { __EKD5_GAME_PROJECT__?: unknown } = globalThis as typeof globalThis & { __EKD5_GAME_PROJECT__?: unknown }): GameProjectDefinition | undefined {
  const value = source.__EKD5_GAME_PROJECT__;
  if (value === undefined) return undefined;
  validateGameProjectDefinition(value);
  return value;
}
