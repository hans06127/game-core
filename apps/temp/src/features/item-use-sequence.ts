// @ts-nocheck
import { bytesFromHex, blendIndex, stampPlane, brightenPlane, compositeEffectIndex } from './preview-render-logic.ts';

const ITEM_TYPES = Object.freeze([63, 63, 63, 64, 64, 66, 65, 67, 68, 69, 76, 70, 71, 72, 73, 74, 75]);
const FRUIT_EFFECTS = Object.freeze([34, 34, 35, 36, 37]);
const SOUND_IDS = Object.freeze([11, 12, 33, 41, 133]);
const STATE_ITEMS = Object.freeze([92, 93, 94, 95, 96]);
const STATE_MASKS = Object.freeze([16, 8, 2, 4, 30]);
const STATE_SAMPLES = Object.freeze([16, 8, 2, 4, 16]);
const STATE_GLYPHS = Object.freeze({
  8: { offset: 0x1a2c0, sha: 'b8fb84535ae39d0e2801b9508101685f95c5eb3686d23fdf30720a1c8942fcf5' },
  2: { offset: 0x1a4c0, sha: 'd64522fdd7926bc2364d7cf1ff808bab7fc883051ec93642ee03b1bb075099a1' },
  4: { offset: 0x1a3c0, sha: 'a9ae7e1ebd794b184654f43b2830ceee7736663320137f411531a4393d2bb6f3' },
});
const fail = message => { throw new Error(`道具角色演出：${message}`); };
const requireValue = (condition, message) => { if (!condition) fail(message); };
const isBytes = (value, length) => value instanceof Uint8Array && value.length === length;
const isHash = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

// This profile describes an explicit bounded self-use sample, not historical game state.
// Assets/entry provenance and class/person selectors are verified by the caller's hash loader.
export function validateItemUseVisualSequence(profile) {
  requireValue(profile?.version === 1 && profile.selfUseOnly === true && profile.commonTicks === 31
    && profile.ordinaryTileRenderCode === 0 && profile.nativeUnitByte0C === 2 && profile.targetFrame === 0,
  '研究序列版本／自用場景配置不符');
  requireValue(profile.sounds && typeof profile.sounds === 'object' && !Array.isArray(profile.sounds), '缺原音源清單');
  for (const id of SOUND_IDS) {
    const row = profile.sounds[id], expected = id === 133 ? 'audio/se_m_33.wav' : `audio/se${id}.wav`;
    requireValue(row?.soundId === id && typeof row.file === 'string' && row.file.toLowerCase() === expected
      && isHash(row.sourceSha256), `原音源${id}映射不符`);
  }
  if (profile.stateItems !== undefined) {
    const state = profile.stateItems, exact = (values, expected) => Array.isArray(values)
      && values.length === expected.length && values.every((v, i) => v === expected[i]);
    requireValue(state?.version === 1 && state.globalPhaseRaw === 0
      && exact(state.itemIds, STATE_ITEMS) && exact(state.clearMasks, STATE_MASKS)
      && exact(state.sampleStatusBytes, STATE_SAMPLES), '狀態道具原ID／mask／明示phase0不符');
    const idle = state.previewCompletion;
    requireValue(idle?.kind === 'TOOL_IDLE_RESET' && idle.unitKind === 'mov' && idle.frame === 0
      && idle.usesAfterClass === false && idle.nativeEvent === false && idle.timedTicks === 0, '狀態道具工具收尾宣告不符');
    requireValue(profile.sounds[132]?.soundId === 132 && profile.sounds[132].file === 'audio/Se_m_32.wav'
      && profile.sounds[132].sourceSha256 === '545450a4603c3e5d36c71e03279dcac7eafece93974c403e35dde6dc9cb6f2e7', '狀態道具原132音源不符');
    requireValue(state.glyphs && Object.keys(state.glyphs).length === 3, '狀態道具缺原三符號');
    for (const [bit, pin] of Object.entries(STATE_GLYPHS)) {
      const glyph = state.glyphs[bit], e = glyph?.evidence;
      requireValue(glyph?.width === 16 && glyph.height === 16 && glyph.decodedSha256 === pin.sha
        && e?.sourcePath === '遊戲檔/ekd5-2010/Mark.e5'
        && e.sourceSha256 === 'c182371ea2478721bf64962f206eb4b984bda2c28107ecc0bdd5526d94f120a9'
        && e.offsetSpace === 'file' && e.offset === pin.offset && e.length === 256 && e.status === 'CONFIRMED'
        && e.hex === glyph.hex, `狀態道具原符號${bit}來源不符`);
      bytesFromHex(glyph.hex, 256);
    }
  }
  return profile;
}

function validateContext(context) {
  requireValue(context && Number.isInteger(context.classId) && context.classId >= 0 && context.classId < 53
    && (context.personOrdinal === null || Number.isInteger(context.personOrdinal) && context.personOrdinal >= 0 && context.personOrdinal < 512)
    && Number.isInteger(context.level) && context.level >= 1 && context.level <= 50,
  '人物／兵種／明示工具等級不符');
  requireValue(context.mode === 3 && context.nativeUnitByte0C === 2 && context.tileRenderCode === 0 && context.targetFrame === 0,
    '僅支援明示mode3／state2／普通地格／固定Mov0研究樣本');
  // Optional explicit fields must agree with this fixed tool scenario.
  for (const [key, expected] of Object.entries({ mapIndex: 0, variant: 0, healthy: true, facing: 'south',
    globalPhaseParity: 0, statusFlags: 0, selfUse: true })) {
    if (Object.hasOwn(context, key)) requireValue(context[key] === expected, `未支援工具場景${key}`);
  }
  for (const key of ['objects', 'overlays']) if (Object.hasOwn(context, key))
    requireValue(Array.isArray(context[key]) && context[key].length === 0, `未支援場景${key}`);
}

function validatePlanes(frames, count, name) {
  requireValue(Array.isArray(frames) && frames.length === count && frames.every(frame => isBytes(frame, 48 * 48)),
    `${name}原48×48影格不符`);
}

function validateRow(row, profile) {
  requireValue(Number.isInteger(row?.itemId) && row.itemId >= 87 && row.itemId <= 103
    && row.nativeType === ITEM_TYPES[row.itemId - 87], '道具ID／原生類型不符');
  requireValue(row.icon?.width === 32 && row.icon.height === 32, '道具圖示尺寸不符');
  const icon = bytesFromHex(row.icon.hex, 32 * 32);
  const expectedKind = row.itemId === 97 ? 'promotion' : row.itemId === 103 ? 'experience'
    : row.itemId >= 98 && row.itemId <= 102 ? 'meff' : profile.stateItems && STATE_ITEMS.includes(row.itemId) ? 'state' : 'none';
  requireValue(row.visualPostlude?.kind === expectedKind, '道具後段類型映射不符');
  if (expectedKind === 'meff') requireValue(row.visualPostlude.effectEntry === FRUIT_EFFECTS[row.itemId - 98], '能力果後段entry不符');
  else if (expectedKind === 'state') requireValue(row.visualPostlude.effectEntry === 44, '狀態道具Meff44 entry不符');
  else requireValue(row.visualPostlude.effectEntry === undefined || row.visualPostlude.effectEntry === null, '非Meff道具不能套特效entry');
  return { icon, kind: expectedKind };
}

function validateFruitEffect(effect, row, sound, soundId = 133) {
  requireValue(effect && (effect.kind === undefined || effect.kind === 'meff')
    && effect.effectEntryIndex === row.visualPostlude.effectEntry && effect.width === 64 && effect.height === 64
    && effect.rawDelay === 50 && effect.frameDurationMs === 50 && effect.steps?.length === 20
    && effect.pixels?.length === 20 && effect.pixels.every(plane => isBytes(plane, 4096))
    && Array.isArray(effect.maskPixels) && effect.maskPixels.length === 0
    && Array.isArray(effect.sourcePalettes) && effect.sourcePalettes.length === 0,
  '能力果Meff素材／時序不符');
  for (const [index, step] of effect.steps.entries()) {
    requireValue(step.stepIndex === index && step.imageIndex === index && step.maskFlagRaw === 0
      && step.paletteSelectorRaw === 255 && step.cueByteRaw === 0
      && [step.blendByte2Raw, step.blendByte3Raw].every(value => Number.isInteger(value) && value >= 0 && value <= 16)
      && [step.xRawSignedLE, step.yRawSignedLE].every(value => Number.isInteger(value) && value >= -2147483648 && value <= 2147483647),
    '能力果Meff影格／有界signed offset不符');
  }
  requireValue(effect.sound?.soundId === soundId && effect.sound.file === sound.file
    && effect.sound.sourceSha256 === sound.sourceSha256 && effect.sound.cueSteps?.length === 1
    && effect.sound.cueSteps[0] === 0, '能力果Meff音效與原清單不符');
}

function commonStopReason(type) {
  if (type === 63 || type === 64) return `已到原${type === 63 ? 'HP' : 'MP'}數值面板0x450984入口；符合本工具已確認條件時，後段會顯示 bounded 原面板及明示工具目前／上限值。不模擬原輸入等待或遊戲狀態寫回，不能視為完整使用演出。`;
  return '已到原狀態道具額外Meff44載入界線；本輪未含該後段，尚未到原狀態寫入，不代表完整使用流程。';
}

// All waits expand into one entry per native nominal 50ms quantum. A zero-wait
// draw is folded into the next visible tick or returned as finalFrame, never held
// for an invented extra tick. The caller keeps the selected tool context visible.
export function buildItemUseVisualSequence({ row, profile, mov, spc, newSpc, palette, lookup, background,
  width = 240, height = 144, x = 96, y = 48, effect, context }) {
  validateItemUseVisualSequence(profile); validateContext(context);
  const { icon, kind } = validateRow(row, profile);
  requireValue([width, height, x, y].every(Number.isSafeInteger) && width > 0 && height > 0
    && (width <= 512 && height <= 512 || width === 640 && height === 400) && x >= -48 && y >= -48 && x < width && y < height
    && isBytes(background, width * height), '畫布尺寸／人物座標／背景超出有界預算');
  requireValue(isBytes(palette, 768) && palette.every(value => value <= 15) && isBytes(lookup, 4096), '原索引色盤／量化表不符');
  validatePlanes(mov, 11, 'Unit_mov'); validatePlanes(spc, 5, 'Unit_spc');
  if (kind === 'promotion') {
    requireValue(context.classId <= 38 && context.classId % 3 !== 2
      && context.level >= 15 * (context.classId % 3 + 1), '印绶原成功條件未滿足，停止相依演出');
    validatePlanes(newSpc, 5, '進階Unit_spc');
  }
  if (kind === 'experience') requireValue(Number.isInteger(context.personOrdinal) && context.personOrdinal < 26
    && context.level < 50 && context.storedExperience === 0,
  '經驗果需原person0..25、未滿50級及明示工具EXP0成功分支');
  if (kind === 'meff') validateFruitEffect(effect, row, profile.sounds[133]);
  let stateGlyph = null, stateTransition;
  if (kind === 'state') {
    const index = row.itemId - 92, before = STATE_SAMPLES[index];
    requireValue(context.nativeStatusByte1E === before && context.globalPhaseRaw === 0
      && context.statusFlags === 0 && context.healthy === true && context.facing === 'south'
      && context.selfUse === true && context.globalPhaseParity === 0 && context.mapIndex === 0 && context.variant === 0
      && Array.isArray(context.objects) && context.objects.length === 0 && Array.isArray(context.overlays) && context.overlays.length === 0,
    '狀態道具需明示最小unit+1E／byte0D0／完整phaseRaw0／自用普通場景，不猜治癒成功');
    requireValue(Number.isInteger(context.maxHP) && context.maxHP >= 1 && context.maxHP <= 65535
      && Number.isInteger(context.currentHP) && context.currentHP >= 1 && context.currentHP <= context.maxHP
      && context.currentHP >= Math.floor(context.maxHP / 5), '狀態道具healthy Mov0與明示HP不符');
    validateFruitEffect(effect, row, profile.sounds[132], 132);
    requireValue(effect.steps.every((s, i) => s.xRawSignedLE === 0 && s.yRawSignedLE === 0
      && s.blendByte2Raw === 16 && s.blendByte3Raw === (i < 15 ? 16 : [12, 9, 6, 4, 0][i - 15])), '狀態Meff44原step參數不符');
    if (before !== 16) stateGlyph = bytesFromHex(profile.stateItems.glyphs[before].hex, 256);
    stateTransition = { byteOffset: 30, before, clearMask: STATE_MASKS[index], after: before & (255 ^ STATE_MASKS[index]), applied: false };
  }

  const frames = [], labels = [], cues = [];
  const cue = (soundId, tick) => cues.push({ tick, ...profile.sounds[soundId] });
  const hold = (field, ticks, label) => {
    requireValue(Number.isInteger(ticks) && ticks > 0 && frames.length + ticks <= 256, '演出tick超出預算');
    for (let i = 0; i < ticks; i++) { frames.push(Uint8Array.from(field)); labels.push(label); }
  };
  const pose = (plane, mirror = false) => {
    const field = Uint8Array.from(background); stampPlane(field, width, height, plane, 48, 48, x, y, { mirror }); return field;
  };
  const first = pose(mov[6]); stampPlane(first, width, height, icon, 32, 32, x + 8, y + 16);
  hold(first, 5, '角色使用前奏・原Mov6與道具圖示');
  cue(41, 5);
  const second = pose(spc[4]); stampPlane(second, width, height, icon, 32, 32, x + 8, y);
  hold(second, 10, '角色使用前奏・原SPC4與道具圖示');
  // Source SPC4-without-icon at tick15 has no wait and is immediately replaced by
  // the state2 target redraw for this explicitly self-targeted tool scenario.
  for (let phase = 0; phase < 16; phase++) {
    const field = pose(mov[0]);
    // 43EB1F symbols belong to target redraw, not the earlier manual source
    // Mov6/SPC4 poses. This bounded sample uses exact globalPhaseRaw0.
    if (stateGlyph) stampPlane(field, width, height, stateGlyph, 16, 16, x + 4, y);
    stampPlane(field, width, height, icon, 32, 32, x + 8, y,
      { blend: (source, bg) => blendIndex(source, bg, palette, lookup, phase, 1) });
    hold(field, 1, `原道具圖示混合・相位${phase}/15`);
  }
  requireValue(frames.length === 31, '共用原等待長度不符');
  let finalFrame = Uint8Array.from(frames.at(-1)), stopReason = commonStopReason(row.nativeType), afterClassId = context.classId;
  const reaction = () => {
    const scratch = [{ plane: mov[6] }, { plane: mov[8] }, { plane: mov[7] }, { plane: mov[8], mirror: true }];
    for (let i = 0; i <= 8; i++) { const entry = scratch[i % 4];
      hold(pose(entry.plane, entry.mirror), 2, `原角色反應・${i + 1}/9`); }
    return pose(spc[4]); // Native restore, zero wait, before the next stage/cue.
  };
  if (kind === 'promotion') {
    reaction(); cue(33, frames.length);
    let plane = Uint8Array.from(spc[4]);
    for (let i = 0; i < 16; i++) {
      plane = brightenPlane(plane, palette, lookup, (i >> 1) + 1);
      hold(pose(plane), 1, `印绶前段原亮化・相位${i}/15`);
    }
    cue(12, frames.length);
    for (let i = 0; i < 16; i++) hold(pose(brightenPlane(newSpc[4], palette, lookup, (16 - i) >> 1)), 1,
      `印绶後段原亮化・相位${i}/15`);
    afterClassId = context.classId + 1; finalFrame = Uint8Array.from(frames.at(-1));
    stopReason = '已到原升職／習得技能訊息界線；人物外觀為明示工具class+1樣本，未改遊戲兵種或存檔。原GDI字形及依設定可提早結束的通知等待尚未接入，未用任意固定時間替代。';
  } else if (kind === 'meff' || kind === 'state') {
    const incoming = Uint8Array.from(frames.at(-1)); cue(kind === 'state' ? 132 : 133, frames.length);
    for (const step of effect.steps) {
      // One fixed target, no callback/overlays: restoring the previous captured
      // rectangle leaves exactly incoming. Clone it before capturing/composing the
      // new rectangle, even for signed offsets and partially clipped rectangles.
      const field = Uint8Array.from(incoming), pixels = effect.pixels[step.imageIndex];
      stampPlane(field, width, height, pixels, 64, 64, x + 24 - 32 + step.xRawSignedLE, y + 24 - 32 + step.yRawSignedLE,
        { blend: (source, bg, offset) => compositeEffectIndex(effect, step, source, bg, offset, palette, lookup) });
      hold(field, 1, `${kind === 'state' ? '原狀態道具後段' : '原能力果後段'}・Meff${effect.effectEntryIndex}・${step.stepIndex + 1}/20`);
    }
    finalFrame = incoming;
    stopReason = kind === 'state'
      ? '已還原原Meff44擷取背景，停止於原unit+1E清mask寫入界線；明示正狀態工具樣本，未執行傷害callback或改寫真實狀態。原handler沒有固定等待／強制idle，回待機另屬工具操作。'
      : '已還原原Meff擷取背景，停止於能力／狀態寫入界線；未執行戰鬥callback或改寫實際能力值。';
  } else if (kind === 'experience') {
    finalFrame = reaction(); cue(11, frames.length);
    stopReason = '已到原升等訊息「%s升为%u级。」界線；工具EXP0→+100成功分支，未改遊戲等級、HP／MP或存檔。原GDI字形及依設定可提早結束的通知等待尚未接入。';
  }
  return { frames, labels, cues, stopReason, afterClassId, finalFrame, ...(stateTransition ? { stateTransition } : {}) };
}

/**
 * Replays the sequence's confirmed cues through the original single replaceable
 * sound channel. Cue ticks are absolute sequence ticks; audio files themselves
 * start at their cue point and continue until a later cue replaces them.
 */
export function createItemUseCueChannel(cues, players) {
  if (!Array.isArray(cues) || !Array.isArray(players) || cues.length !== players.length
    || cues.some((cue, index) => !Number.isSafeInteger(cue?.tick) || cue.tick < 0
      || (index > 0 && cue.tick < cues[index - 1].tick)
      || !players[index] || typeof players[index].frame !== 'function'
      || typeof players[index].pause !== 'function' || typeof players[index].resume !== 'function'
      || typeof players[index].stop !== 'function' || typeof players[index].setSpeed !== 'function')) {
    throw new TypeError('道具音效通道需要一一對應的已驗證cue與播放器');
  }
  let active = -1;
  let activeCycle = -1;
  let paused = false;
  let offsetMs = 0;

  function currentCueIndex(tick) {
    for (let index = cues.length - 1; index >= 0; index--) if (cues[index].tick <= tick) return index;
    return -1;
  }
  function stopOthers(keep = -1) {
    players.forEach((player, index) => { if (index !== keep) player.stop(); });
  }
  return {
    frame(tick, positionMs, cycle, shouldPlay, speed = 1) {
      if (!Number.isSafeInteger(tick) || tick < 0 || !Number.isFinite(positionMs) || positionMs < 0
        || !Number.isSafeInteger(cycle) || cycle < 0 || !Number.isFinite(speed) || speed <= 0) {
        throw new RangeError('道具音效時間軸不合法');
      }
      const next = currentCueIndex(tick);
      if (next !== active) {
        stopOthers(next);
        active = next;
        activeCycle = -1;
        paused = false;
        offsetMs = 0;
      }
      if (active < 0) return;
      const player = players[active];
      player.setSpeed(speed);
      offsetMs = Math.max(0, positionMs - cues[active].tick * 50);
      if (!shouldPlay) {
        player.pause();
        paused = true;
        return;
      }
      if (cycle !== activeCycle) {
        if (activeCycle >= 0) player.stop();
        activeCycle = cycle;
        paused = false;
        player.frame(0, cycle, 0, 50, speed);
      } else if (paused) {
        paused = false;
        player.resume(offsetMs, speed);
      }
    },
    pause(positionMs) {
      if (!Number.isFinite(positionMs) || positionMs < 0) throw new RangeError('道具音效暫停位置不合法');
      if (active < 0) return;
      offsetMs = Math.max(0, positionMs - cues[active].tick * 50);
      players[active].pause();
      paused = true;
    },
    resume(positionMs, speed = 1) {
      if (!Number.isFinite(positionMs) || positionMs < 0 || !Number.isFinite(speed) || speed <= 0) {
        throw new RangeError('道具音效續播位置不合法');
      }
      if (active < 0 || !paused) return;
      offsetMs = Math.max(0, positionMs - cues[active].tick * 50);
      players[active].setSpeed(speed);
      players[active].resume(offsetMs, speed);
      paused = false;
    },
    setSpeed(speed) {
      if (!Number.isFinite(speed) || speed <= 0) throw new RangeError('道具音效速度不合法');
      if (active >= 0) players[active].setSpeed(speed);
    },
    silence(positionMs) { this.pause(positionMs); },
    stop() {
      stopOthers();
      active = -1;
      activeCycle = -1;
      paused = false;
      offsetMs = 0;
    },
    dispose() {
      players.forEach(player => player.dispose?.());
      active = -1;
      activeCycle = -1;
      paused = false;
      offsetMs = 0;
    },
    get activeIndex() { return active; },
    get paused() { return paused; },
  };
}
