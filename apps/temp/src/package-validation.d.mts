import type { AssetPackageManifest } from '@ekd5/game-core';

export interface PackageExpectation { env: string; name: string; version: string; folder: string }
export interface PinnedSource { sourceSnapshotSha256: string; sourceT020ContentHash: string }
export interface ValidatedPackage { root: string; folder: string; manifest: AssetPackageManifest }
export function validateInstalledPackage(root: string | undefined, expected: PackageExpectation, pinned: PinnedSource): Promise<ValidatedPackage>;
export function validatePinnedPackages(packages: ValidatedPackage[], pinned: PinnedSource): void;
