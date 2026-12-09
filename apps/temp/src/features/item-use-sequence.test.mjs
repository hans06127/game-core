import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildItemUseVisualSequence, createItemUseCueChannel } from './item-use-sequence.ts';
import { createNativeUiSession } from './item-use-native-ui.ts';
import { resolveVisualEntry, bytesFromHex, createPaletteLookup, prepareEffectData } from './preview-render-logic.ts';

const dataRoot = new URL('../../node_modules/@ekd5/game-data-2010/data/', import.meta.url);
const json = async path => JSON.parse(await readFile(new URL(path, dataRoot), 'utf8'));
const mappings = await json('render-mappings.json');
const items = await json('item-use-effects.json');
const nativeData = await json('item-use-native-ui.json');
const person = mappings.people.find(row => row.ordinal === 0);
const classId = person.classId;
const entry = resolveVisualEntry(mappings, classId, 0, 0);
const unit = async (kind, index) => {
  const ref = kind === 'mov' ? mappings.unitEntries.find(row => row.entryIndex === index)
    : mappings.actionEntries.find(row => row.entryIndex === index && row.kind === kind);
  assert.ok(ref, `${kind} entry ${index} mapping`);
  const source = await json(ref.file);
  assert.equal(source.entryIndex, index);
  return source.frames.map(frame => bytesFromHex(frame.hex, 48 * 48));
};
const mov = await unit('mov', entry), spc = await unit('spc', entry);
const palette = bytesFromHex(mappings.palettes.find(row => row.mapIndex === 0).nibblesHex, 768);
const lookup = createPaletteLookup(palette);
const terrain = mappings.terrains.find(row => row.paletteMapIndex === 0 && row.tileHex);
const tile = bytesFromHex(terrain.tileHex, 48 * 48);
const background = Uint8Array.from({ length: 640 * 400 }, (_, i) => tile[(Math.floor(i / 640) % 48) * 48 + (i % 640) % 48]);
const baseContext = { classId, personOrdinal: 0, level: 45, mode: 3, nativeUnitByte0C: 2, tileRenderCode: 0, targetFrame: 0,
  mapIndex: 0, variant: 0, healthy: true, facing: 'south', globalPhaseParity: 0, statusFlags: 0, selfUse: true,
  objects: [], overlays: [], currentHP: 50, maxHP: 100, currentMP: 10, maxMP: 100, storedExperience: 0,
  noticeSettingRaw: 0, panelUnitByte5: 0, equipmentSlots: [255,255], selectionStyle: 0 };
async function sequenceFor(itemId) {
  const row = items.entries.find(item => item.itemId === itemId);
  const context = { ...baseContext };
  if (row.visualPostlude?.kind === 'state') {
    const i = items.visualSequence.stateItems.itemIds.indexOf(itemId);
    context.nativeStatusByte1E = items.visualSequence.stateItems.sampleStatusBytes[i];
    context.globalPhaseRaw = items.visualSequence.stateItems.globalPhaseRaw;
  }
  const effectIndex = row.visualPostlude?.effectEntry;
  const effect = Number.isInteger(effectIndex) ? prepareEffectData(await json(`render-effects/meff-${String(effectIndex).padStart(2,'0')}.json`), effectIndex) : undefined;
  const nextClass = row.visualPostlude?.kind === 'promotion' ? resolveVisualEntry(mappings, classId + 1, 0, 0) : null;
  const newSpc = nextClass === null ? undefined : await unit('spc', nextClass);
  return buildItemUseVisualSequence({ row, profile: items.visualSequence, mov, spc, newSpc, palette, lookup, background,
    width: 640, height: 400, x: 96, y: 48, effect, context });
}

test('all 17 item rows produce source-bounded sequence lengths and stop semantics', async () => {
  const expected = new Map([[87,31],[88,31],[89,31],[90,31],[91,31],[92,51],[93,51],[94,51],[95,51],[96,51],[97,81],[98,51],[99,51],[100,51],[101,51],[102,51],[103,49]]);
  for (const row of items.entries) {
    const sequence = await sequenceFor(row.itemId);
    assert.equal(sequence.frames.length, expected.get(row.itemId), `item ${row.itemId} frames`);
    assert.equal(sequence.labels.length, sequence.frames.length);
    assert.ok(sequence.stopReason.length > 0);
    assert.ok(sequence.frames.every(frame => frame.length === 640 * 400));
  }
});

test('all 17 item rows keep the confirmed cue IDs, source files, hashes, and sequence ticks', async () => {
  const expected = new Map([
    ...[87,88,89,90,91].map(id => [id, [[41,5]]]),
    ...[92,93,94,95,96].map(id => [id, [[41,5],[132,31]]]),
    [97, [[41,5],[33,49],[12,65]]],
    ...[98,99,100,101,102].map(id => [id, [[41,5],[133,31]]]),
    [103, [[41,5],[11,49]]],
  ]);
  for (const row of items.entries) {
    const sequence = await sequenceFor(row.itemId);
    const actual = sequence.cues.map(cue => [cue.soundId, cue.tick]);
    assert.deepEqual(actual, expected.get(row.itemId), `item ${row.itemId} cue schedule`);
    for (const cue of sequence.cues) {
      const pinned = items.visualSequence.sounds[cue.soundId];
      assert.equal(cue.file, pinned.file);
      assert.equal(cue.sourceSha256, pinned.sourceSha256);
    }
  }
});

test('single cue channel replaces sounds, preserves pause position, stays silent while stepping, and restarts on loop', () => {
  const calls = [[], []];
  const players = calls.map(log => ({
    frame: (...args) => log.push(['frame', ...args]),
    pause: () => log.push(['pause']),
    resume: (...args) => log.push(['resume', ...args]),
    setSpeed: value => log.push(['speed', value]),
    stop: () => log.push(['stop']),
    dispose: () => log.push(['dispose']),
  }));
  const channel = createItemUseCueChannel([{ tick: 5 }, { tick: 11 }], players);
  channel.frame(4, 200, 0, true, 1);
  assert.equal(calls.flat().some(([kind]) => kind === 'frame'), false);
  channel.frame(5, 250, 0, true, 1);
  channel.frame(6, 300, 0, true, 1);
  assert.deepEqual(calls[0].filter(([kind]) => kind === 'frame'), [['frame',0,0,0,50,1]]);
  channel.pause(400);
  channel.resume(450, 2);
  assert.deepEqual(calls[0].filter(([kind]) => kind === 'resume'), [['resume',200,2]]);
  channel.frame(11, 550, 0, true, 1);
  assert.equal(channel.activeIndex, 1);
  assert.ok(calls[0].some(([kind]) => kind === 'stop'));
  assert.deepEqual(calls[1].filter(([kind]) => kind === 'frame'), [['frame',0,0,0,50,1]]);
  channel.frame(5, 250, 1, true, 1);
  assert.equal(channel.activeIndex, 0);
  assert.deepEqual(calls[0].filter(([kind]) => kind === 'frame').at(-1), ['frame',0,1,0,50,1]);
  channel.frame(6, 300, 1, false, 1);
  assert.ok(calls[0].some(([kind]) => kind === 'pause'));
  channel.stop();
  assert.equal(channel.activeIndex, -1);
  assert.throws(() => createItemUseCueChannel([{ tick: 11 }, { tick: 5 }], players), /cue/);
});

test('source-confirmed native HP/MP panel and notice sessions stop at bounded states', async () => {
  for (const itemId of [87,88,89,90,91,97,103]) {
    const sequence = await sequenceFor(itemId);
    const row = items.entries.find(item => item.itemId === itemId);
    const idle = Uint8Array.from(background);
    for (let y=0;y<48;y++) for(let x=0;x<48;x++) { const pixel=mov[0][y*48+x]; if(pixel) idle[(48+y)*640+96+x]=pixel; }
    let newIdle, newMovPlane;
    if(itemId===97) {
      const newEntry=resolveVisualEntry(mappings,classId+1,0,0), newMov=await unit('mov',newEntry);newMovPlane=newMov[0];
      newIdle=Uint8Array.from(background);for(let y=0;y<48;y++)for(let x=0;x<48;x++){const p=newMov[0][y*48+x];if(p)newIdle[(48+y)*640+96+x]=p;}
    }
    const session=createNativeUiSession({row,uiData:nativeData,context:{...baseContext},background,palette,lookup,width:640,height:400,x:96,y:48,
      incomingFrame:sequence.finalFrame,movIdle:idle,newMovIdle:newIdle,movPlane:mov[0],newMovPlane});
    const first=session.current();
    assert.ok(first.kind==='panel'||first.kind==='notice',`item ${itemId} native UI stage`);
    if ([87,88,89,90,91].includes(itemId)) {
      assert.match(sequence.stopReason, /0x450984入口.*後段會顯示 bounded 原面板及明示工具目前／上限值/,
        `item ${itemId} must describe its supported native panel tail accurately`);
      assert.equal(first.kind,'panel');
      assert.equal(first.pixels.length, 640 * 400);
      assert.notDeepEqual(first.pixels, sequence.finalFrame, `item ${itemId} native panel must render beyond the main-sequence boundary`);
      assert.match(first.label, /原HP|原MP/);
      assert.equal(session.maximumNativeTicks,17);
      assert.ok(session.recovery.actual > 0);
    } else {
      assert.equal(first.kind,'notice');
      assert.equal(first.waitTicks,20);
      assert.equal(first.canDismiss,true);
      assert.equal(session.dismissNotice(),true);
      session.advanceTick();
      assert.equal(session.current().kind,'notice','native input is checked on the next even two-tick boundary');
      session.advanceTick();
      assert.equal(session.nativeTicks,2);
    }
    let guard=0;while(!session.done&&guard++<1000)session.advanceTick();assert.ok(guard<1000,`item ${itemId} bounded session`);
    assert.equal(session.current().kind,'final');
  }
});

test('unsupported native status and HP branches reject rather than infer', async () => {
  const sequence=await sequenceFor(87), row=items.entries.find(item=>item.itemId===87);
  const idle=Uint8Array.from(background);for(let y=0;y<48;y++)for(let x=0;x<48;x++){const p=mov[0][y*48+x];if(p)idle[(48+y)*640+96+x]=p;}
  assert.throws(()=>createNativeUiSession({row,uiData:nativeData,context:{...baseContext,currentHP:10},background,palette,lookup,width:640,height:400,x:96,y:48,incomingFrame:sequence.finalFrame,movIdle:idle,movPlane:mov[0]}),/healthy/);
});
