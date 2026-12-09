import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Temp exposes the analysis return link in its header', async () => {
  const app = await readFile(new URL('../src/App.vue', import.meta.url), 'utf8');
  const appHeader = app.slice(app.indexOf('<header class="temp-header">'), app.indexOf('</header>'));

  assert.ok(appHeader.includes('href="/#demo">返回解析成果展示</a>'));
  assert.ok(appHeader.indexOf('素材試看，不計算傷害。') < appHeader.indexOf('返回解析成果展示'));
  assert.ok(appHeader.indexOf('返回解析成果展示') < appHeader.indexOf('source-status'));
  assert.match(app, /\.return-link\s*\{[^}]*font-size:\s*12px/);
});

test('Temp preserves Preview operation order and item-list density', async () => {
  const [featureView, storyWorld, battlePreview] = await Promise.all([
    readFile(new URL('../src/features/FeatureView.vue', import.meta.url), 'utf8'),
    readFile(new URL('../src/features/StoryWorldPlayback.vue', import.meta.url), 'utf8'),
    readFile(new URL('../src/features/BattlePreview.vue', import.meta.url), 'utf8'),
  ]);

  assert.ok(featureView.indexOf('<StoryWorldPlayback') < featureView.indexOf('道具／裝備</h2>'));
  assert.ok(featureView.indexOf('道具／裝備</h2>') < featureView.indexOf('<ItemUsePreview'));
  assert.ok(storyWorld.indexOf('<slot name="between-story-world" />') < storyWorld.indexOf('aria-labelledby="world-heading"'));
  assert.match(featureView, /<template #between-story-world>[\s\S]*?class="feature-card-grid item-list"/);
  assert.match(featureView, /數值面板與通知見下方「道具／裝備原演出」/);
  assert.match(featureView, /\.feature-card-grid\.item-list\s*\{\s*grid-template-columns:\s*minmax\(0,1fr\)/);
  assert.doesNotMatch(battlePreview, /OPERATIONS PREVIEW|class="status-pill">不計算傷害/);
  assert.match(featureView, /resolveIfCurrent\(fetchVerifiedAsset\(record\), \(\) => weatherPlaying\.value && generation === weatherGeneration\)/);
  assert.match(featureView, /function stopWeather\(reset = false\)\s*\{[\s\S]*?weatherGeneration\+\+[\s\S]*?weatherAudioElement\.value = undefined[\s\S]*?URL\.revokeObjectURL\(weatherAudioUrl\)/);
  assert.match(featureView, /if \(weatherPlaying\.value\)\s*\{\s*weatherGeneration\+\+/);
  assert.match(featureView, /if \(!weatherPlaying\.value \|\| weatherAudioElement\.value !== audio\) audio\.pause\(\)/);
});

test('Temp maps walking cues by selected class and terrain and keeps weather pixels at source size', async () => {
  const [featureView, battlePreview, coreManifestText, manifestText, mappingText, weatherText] = await Promise.all([
    readFile(new URL('../src/features/FeatureView.vue', import.meta.url), 'utf8'),
    readFile(new URL('../src/features/BattlePreview.vue', import.meta.url), 'utf8'),
    readFile(new URL('../node_modules/@ekd5/game-base-assets/manifest.json', import.meta.url), 'utf8'),
    readFile(new URL('../node_modules/@ekd5/game-data-2010/manifest.json', import.meta.url), 'utf8'),
    readFile(new URL('../node_modules/@ekd5/game-data-2010/data/render-mappings.json', import.meta.url), 'utf8'),
    readFile(new URL('../node_modules/@ekd5/game-data-2010/data/render-weather.json', import.meta.url), 'utf8'),
  ]);
  const manifests = [JSON.parse(coreManifestText), JSON.parse(manifestText)];
  const mappings = JSON.parse(mappingText);
  const infantry = mappings.movementSounds.find(row => row.classId === 3);
  const plain = infantry.terrains.find(row => row.terrainId === 0);
  const forest = infantry.terrains.find(row => row.terrainId === 2);

  assert.ok(battlePreview.includes("const soundTerrainId = Number(/^terrain-(\\d+)$/.exec(terrainId.value)?.[1]);"));
  assert.match(battlePreview, /movementSounds\?\.find\(\(item: Row\) => item\.classId === actorClass\('actor'\)\)[\s\S]*?item\.terrainId === soundTerrainId/);
  assert.match(battlePreview, /moveAudio\.load\(\{ assetId: asset\.id, mimeType: 'audio\/wav', cueFrames: row\.cueSteps \}\)/);
  const frameCallbacks = battlePreview.slice(battlePreview.indexOf('const player = createFramePlayer('), battlePreview.indexOf('function unitEntry('));
  const frameCallback = frameCallbacks.slice(0, frameCallbacks.indexOf('}, onStop()'));
  const stopCallback = frameCallbacks.slice(frameCallbacks.indexOf('}, onStop()'));
  assert.doesNotMatch(frameCallback, /moveAudio\.frame\(/, 'movement cue does not play on the first walking frame');
  assert.match(stopCallback, /previous\?\.kind === 'move'[\s\S]*?actor\.value = \{ \.\.\.actor\.value, x: previous\.toX, y: previous\.toY \}[\s\S]*?moveAudio\.frame\(0, 0, 0, 1, 1\)/,
    'the selected terrain cue plays after the move completes, matching Original Preview onStop timing');
  assert.ok(plain?.file && forest?.file && plain.file !== forest.file,
    'the installed mapping has terrain-specific footstep cues for a generic soldier class');
  for (const sound of [plain, forest]) {
    assert.ok(manifests.some(manifest => manifest.files.some(file => file.path === `data/${sound.file}` && file.sha256 === sound.sourceSha256)),
      `${sound.file} and its SHA-256 are installed package assets`);
    assert.deepEqual(sound.cueSteps, [0], `${sound.file} retains its source cue step`);
  }

  const paletteHex = mappings.palettes[0].nibblesHex;
  const paletteBytes = Buffer.from(paletteHex, 'hex');
  const weather = JSON.parse(weatherText).entries.find(row => row.entryIndex === 0);
  const legacyNibblePalette = Uint8Array.from(paletteHex, channel => Number.parseInt(channel, 16));
  let correctedPixel; let legacyPixel;
  for (let offset = 0; offset < weather.frames[0].hex.length; offset += 2) {
    const index = Number.parseInt(weather.frames[0].hex.slice(offset, offset + 2), 16);
    const paletteOffset = index * 3;
    correctedPixel = [paletteBytes[paletteOffset + 1] << 4, paletteBytes[paletteOffset + 2] << 4,
      paletteBytes[paletteOffset] << 4, 255];
    legacyPixel = [legacyNibblePalette[paletteOffset + 1] << 4, legacyNibblePalette[paletteOffset + 2] << 4,
      legacyNibblePalette[paletteOffset] << 4, 255];
    if (correctedPixel.some((value, channel) => value !== legacyPixel[channel])) break;
    correctedPixel = undefined; legacyPixel = undefined;
  }
  assert.equal(paletteBytes.length, 768);
  assert.match(featureView, /return decodeHexBytes\(hex, 768\)/);
  assert.match(featureView, /const pixel = Number\.parseInt\(frame\.hex\.slice\(i \* 2, i \* 2 \+ 2\), 16\), p = pixel \* 3/);
  assert.ok(correctedPixel && legacyPixel, 'weather source pixels exercise a palette channel where nibble parsing changes color');
  assert.notDeepEqual(legacyPixel, correctedPixel, 'per-character parsing changes the RGB output');

  assert.match(featureView, /<canvas ref="weatherCanvas" class="weather-canvas" width="216" height="50"/);
  assert.match(featureView, /\.weather-canvas\s*\{[^}]*width:\s*216px;[^}]*height:\s*auto/);
  assert.doesNotMatch(featureView, /\.weather-canvas\s*\{[^}]*width:\s*min\(100%,\s*648px\)/);
});

test('BattlePreview exposes mapped portrait styles and loads the selected image', async () => {
  const [component, manifestText, mappingText] = await Promise.all([
    readFile(new URL('../src/features/BattlePreview.vue', import.meta.url), 'utf8'),
    readFile(new URL('../node_modules/@ekd5/game-data-2010/manifest.json', import.meta.url), 'utf8'),
    readFile(new URL('../node_modules/@ekd5/game-data-2010/data/render-mappings.json', import.meta.url), 'utf8'),
  ]);
  const manifest = JSON.parse(manifestText);
  const mappings = JSON.parse(mappingText);

  assert.match(component, /<label class="portrait-style-control" for="actor-portrait-style">頭像樣式/);
  assert.match(component, /<label class="portrait-style-control" for="actor-portrait-style">頭像樣式/);
  assert.match(component, /v-model\.number="actorPortraitVariant"/);
  assert.match(component, /:disabled="actorPortraitVariants\.length <= 1"/);
  assert.match(component, /\{\{ variant\.label \}\}/);
  assert.match(component, /const portrait = variants\[actorPortraitVariant\.value\] \?\? person\?\.portrait/);
  assert.match(component, /actorPortraitVariant\.value = 0/);
  assert.match(component, /VerifiedAssetImage v-if="actorPortrait" :path="actorPortrait"/);
  assert.match(component, /\.portrait-style-control \{ display:grid;/);
  assert.match(component, /\.battle-layout \{ display:grid; grid-template-columns:minmax\(240px,260px\) minmax\(0,1fr\)/);
  assert.match(component, /@media\(max-width:700px\) \{ \.battle-layout \{ grid-template-columns:minmax\(0,1fr\)/);

  const person = mappings.people.find(row => row.portrait?.variants?.length > 1);
  assert.ok(person, 'installed mapping includes a person with multiple labeled portrait styles');
  assert.ok(person.portrait.variants.every(variant =>
    manifest.files.some(file => file.id === `t020:${variant.imageFile}` && file.path === `data/${variant.imageFile}`)),
  'each selectable portrait variant is registered in the project asset manifest');
});
