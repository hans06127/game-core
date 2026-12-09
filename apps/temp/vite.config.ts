import { copyFile, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import vue from '@vitejs/plugin-vue';
import { defineConfig, type Plugin, type UserConfig } from 'vite';
import type { AssetPackageManifest } from '@ekd5/game-core';
import { validateInstalledPackage, validatePinnedPackages, type ValidatedPackage } from './src/package-validation.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = process.env.EKD5_TEMP_OUT_DIR
  ? path.resolve(process.env.EKD5_TEMP_OUT_DIR)
  : path.resolve(here, '../../../../site-workbench/dist/temp');
const sourcePackages = [
  { env: 'EKD5_CORE_ASSETS_DIR', name: '@ekd5/game-base-assets', version: process.env.EKD5_CORE_ASSET_VERSION ?? '0.1.0', folder: 'game-base-assets' },
  { env: 'EKD5_PROJECT_ASSETS_DIR', name: '@ekd5/game-data-2010', version: process.env.EKD5_PROJECT_ASSET_VERSION ?? '0.3.0', folder: 'game-data-2010' },
] as const;

const mime = (file: string) => ({ '.json': 'application/json', '.png': 'image/png', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.css': 'text/css' }[path.extname(file).toLowerCase()] ?? 'application/octet-stream');

function safeRelative(value: string): boolean {
  return typeof value === 'string' && value.length > 0 && !value.startsWith('/')
    && !/[\\%?#:\u0000-\u001f]/.test(value) && value.split('/').every(part => part && part !== '.' && part !== '..');
}

function scopeElementPlusCss(): Plugin {
  return {
    name: 'ekd5-scope-element-plus',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes('element-plus') || !id.endsWith('.css')) return null;
      const result = postcss([{
        postcssPlugin: 'scope-element-plus-to-temp',
        Rule(rule) {
          if (rule.parent?.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return;
          if (!rule.selector) return;
          rule.selectors = rule.selectors.map(selector => {
            const clean = selector.trim();
            if (clean === ':root' || clean === 'html' || clean === 'body') return '#temp-page';
            if (clean.startsWith('#temp-page')) return clean;
            return `#temp-page ${clean}`;
          });
        },
      }]).process(code, { from: id, map: false });
      return result.css;
    },
  };
}

function installedAssetsPlugin(packages: ValidatedPackage[], projectDefinitionFile: string | undefined,
  isBuild: boolean, stageOutDir: string): Plugin {
  const byFolder = new Map(packages.map(item => [item.folder, item]));
  validatePinnedPackages(packages, {
    sourceSnapshotSha256: process.env.EKD5_PINNED_SOURCE_SNAPSHOT_SHA256 ?? '',
    sourceT020ContentHash: process.env.EKD5_PINNED_T020_CONTENT_SHA256 ?? '',
  });
  const definitionPath = projectDefinitionFile ? path.resolve(projectDefinitionFile) : undefined;
  const readDefinition = async () => definitionPath ? await readFile(definitionPath) : Buffer.from('window.__EKD5_GAME_PROJECT__ = undefined;\n');

  return {
    name: 'ekd5-installed-asset-packages',
    enforce: 'pre',
    transformIndexHtml(html) {
      // Vite rewrites base-relative URLs for module scripts, but the plain
      // project-definition script is intentionally unbundled. Give production
      // output its explicit mount path; dev HTML is already rewritten by Vite.
      return isBuild ? html.replace('src="project-definition.js"', 'src="/temp/project-definition.js"') : html;
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        let pathname: string;
        try { pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname); }
        catch { res.statusCode = 400; res.end('Invalid URL encoding'); return; }
        if (pathname === '/temp/project-definition.js' || pathname === '/project-definition.js') {
          try {
            const bytes = await readDefinition();
            res.statusCode = 200; res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); res.end(bytes);
          } catch (error) { res.statusCode = 500; res.end(error instanceof Error ? error.message : String(error)); }
          return;
        }
        const prefixes = ['/temp/assets/packages/', '/assets/packages/'];
        const prefix = prefixes.find(candidate => pathname.startsWith(candidate));
        if (!prefix) return next();
        const [folder, ...parts] = pathname.slice(prefix.length).split('/');
        const source = byFolder.get(folder);
        if (!source || parts.length === 0 || parts.some(part => !safeRelative(part))) { res.statusCode = 404; res.end('Not found'); return; }
        const relative = parts.join('/');
        const manifestRow = source.manifest.files.find(row => row.path === relative);
        const isManifest = relative === 'manifest.json';
        if (!isManifest && !manifestRow) { res.statusCode = 404; res.end('Not found'); return; }
        try {
          const bytes = isManifest ? Buffer.from(JSON.stringify(source.manifest)) : await readFile(path.join(source.root, ...relative.split('/')));
          res.statusCode = 200; res.setHeader('Content-Type', mime(relative)); res.setHeader('Content-Length', String(bytes.byteLength)); res.end(bytes);
        } catch (error) { res.statusCode = 500; res.end(error instanceof Error ? error.message : String(error)); }
      });
    },
    async closeBundle() {
      if (!isBuild) return;
      await mkdir(stageOutDir, { recursive: true });
      for (const source of packages) {
        const destination = path.join(stageOutDir, 'assets', 'packages', source.folder);
        await mkdir(destination, { recursive: true });
        await writeFile(path.join(destination, 'manifest.json'), `${JSON.stringify(source.manifest, null, 2)}\n`);
        for (const row of source.manifest.files) {
          const target = path.join(destination, ...row.path.split('/'));
          await mkdir(path.dirname(target), { recursive: true });
          await copyFile(path.join(source.root, ...row.path.split('/')), target);
        }
      }
      await writeFile(path.join(stageOutDir, 'project-definition.js'), await readDefinition());
      const parent = path.dirname(outDir);
      const backup = `${outDir}.backup-${Date.now()}`;
      await mkdir(parent, { recursive: true });
      let hadPrevious = false;
      try {
        const previous = await stat(outDir);
        if (!previous.isDirectory()) throw new Error(`Temp output exists and is not a directory: ${outDir}`);
        await rename(outDir, backup);
        hadPrevious = true;
      } catch (error) {
        if (error && typeof error === 'object' && 'code' in error && error.code !== 'ENOENT') throw error;
      }
      try {
        await rename(stageOutDir, outDir);
        if (hadPrevious) await rm(backup, { recursive: true, force: true });
      } catch (error) {
        if (hadPrevious) {
          await rm(outDir, { recursive: true, force: true });
          await rename(backup, outDir);
        }
        await rm(stageOutDir, { recursive: true, force: true });
        throw error;
      }
    },
  };
}

const projectDefinitionFile = process.env.EKD5_PROJECT_DEFINITION_FILE;

export default defineConfig(async ({ command }): Promise<UserConfig> => {
  const pinned = {
    sourceSnapshotSha256: process.env.EKD5_PINNED_SOURCE_SNAPSHOT_SHA256 ?? '',
    sourceT020ContentHash: process.env.EKD5_PINNED_T020_CONTENT_SHA256 ?? '',
  };
  if (!/^[a-f0-9]{64}$/.test(pinned.sourceSnapshotSha256) || !/^[a-f0-9]{64}$/.test(pinned.sourceT020ContentHash)) {
    throw new Error('EKD5_PINNED_SOURCE_SNAPSHOT_SHA256 and EKD5_PINNED_T020_CONTENT_SHA256 are required SHA-256 values');
  }
  const validatedPackages = await Promise.all(sourcePackages.map(item => validateInstalledPackage(process.env[item.env], item, pinned)));
  let stageOutDir = outDir;
  if (command === 'build') {
    await mkdir(path.dirname(outDir), { recursive: true });
    stageOutDir = await mkdtemp(path.join(path.dirname(outDir), '.temp-build-'));
  }
  const config: UserConfig = {
    base: '/temp/',
    root: here,
    plugins: [scopeElementPlusCss(), vue(), installedAssetsPlugin(validatedPackages, projectDefinitionFile, command === 'build', stageOutDir)],
    publicDir: false,
    resolve: { dedupe: ['vue'] },
    css: { preprocessorOptions: { scss: { quietDeps: true } } },
    build: {
      outDir: stageOutDir,
      emptyOutDir: true,
      assetsDir: 'assets/app',
      rollupOptions: { input: path.join(here, 'index.html') },
    },
    server: { host: '127.0.0.1', port: 5178, strictPort: true },
    preview: { host: '127.0.0.1', port: 4178, strictPort: true },
  };
  return config;
});
