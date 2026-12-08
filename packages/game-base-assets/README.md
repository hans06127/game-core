# @ekd5/game-base-assets

This version contains three real files from the pinned T-020 0.2.12 output. Their default use is bounded to the `ekd5-2010` sample and is not evidence that another series has the same IDs, appearance, terrain behavior, or sound mapping. Per-file source and scope are in `manifest.json` and `classification.json`.

Regenerate the checked-in package files with `pnpm --filter @ekd5/game-base-assets build:assets`, setting `T020_DATA_ROOT` to the pinned `0.2.12/data` directory. The source directory is read-only. The script verifies the source snapshot, export version, allowlist membership, byte lengths, and SHA-256 before replacing package files. It does not read the source directory at runtime.

Create a local package archive with `pnpm --filter @ekd5/game-base-assets pack --pack-destination <destination>`. The archive is self-contained and has no link to the export directory.
