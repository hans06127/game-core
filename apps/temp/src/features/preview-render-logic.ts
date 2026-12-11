// Bounded, source-backed T-020 preview math ported from site-workbench/t020-preview/render-core.js.
type Row = Record<string, any>;
export const CARDINAL_FACING = {
  north: { dx: 0, dy: -1, frames: [2, 3], mirror: false, attackBase: 4, windupFrame: 7 },
  south: { dx: 0, dy: 1, frames: [0, 1], mirror: false, attackBase: 0, windupFrame: 6 },
  east: { dx: 1, dy: 0, frames: [4, 5], mirror: true, attackBase: 8, windupFrame: 8 },
  west: { dx: -1, dy: 0, frames: [4, 5], mirror: false, attackBase: 8, windupFrame: 8 },
} as const;
export type Facing = keyof typeof CARDINAL_FACING;
export type Point = { x: number; y: number; facing: Facing };

export function bytesFromHex(hex: unknown, expectedLength: number): Uint8Array {
  if (!Number.isSafeInteger(expectedLength) || expectedLength < 0 || expectedLength > 4096 * 4096
    || typeof hex !== 'string' || hex.length !== expectedLength * 2 || !/^[0-9a-f]*$/i.test(hex)) throw new Error('像素資料長度或hex格式不符');
  return Uint8Array.from({ length: expectedLength }, (_, i) => Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16));
}

export function createPaletteLookup(palette: Uint8Array): Uint8Array {
  if (palette.length !== 768 || palette.some(value => value >= 16)) throw new Error('色盤必須為768個四位元通道值');
  const lookup = new Uint8Array(4096);
  const dominant = (values: ArrayLike<number>) => values[1] > values[0] ? (values[2] > values[1] ? 2 : 1) : (values[2] > values[0] ? 2 : 0);
  const paletteDominants = Array.from({ length: 256 }, (_, i) => dominant(palette.subarray(i * 3, i * 3 + 3)));
  for (let packed = 0; packed < 4096; packed++) {
    const channels = [packed >> 8, (packed >> 4) & 15, packed & 15];
    const target = dominant(channels); let bestMax = 65535, bestSum = 65535, chosen = 0;
    for (let i = 10; i <= 245; i++) {
      if (paletteDominants[i] !== target) continue;
      const diffs = channels.map((v, c) => Math.abs(v - palette[i * 3 + c]));
      const max = Math.max(...diffs), sum = diffs[0] + diffs[1] + diffs[2];
      if (max <= bestMax && sum <= bestSum) { bestMax = max; bestSum = sum; chosen = i; }
    }
    lookup[packed] = chosen;
  }
  return lookup;
}

export function blendIndex(source: number, background: number, palette: Uint8Array, lookup: Uint8Array,
  sourceFactor: number, backgroundFactor: number, sourcePalette = palette): number {
  if (![source, background].every(v => Number.isInteger(v) && v >= 0 && v <= 255)
    || ![sourceFactor, backgroundFactor].every(v => Number.isInteger(v) && v >= 0 && v <= 16)) throw new Error('像素索引／混合參數越界');
  if (source === 0) return background;
  const at = source * 3;
  if (sourceFactor === 0) return lookup[(sourcePalette[at] << 8) | (sourcePalette[at + 1] << 4) | sourcePalette[at + 2]];
  if (sourceFactor === 16 && backgroundFactor === 0) return background;
  const intensity = Math.floor((sourcePalette[at] + sourcePalette[at + 1] + sourcePalette[at + 2]) / 3);
  const backgroundCoefficient = (sourceFactor * (256 - intensity * backgroundFactor)) >>> 4;
  const sourceCoefficient = 256 - ((backgroundCoefficient * (16 - backgroundFactor)) >>> 4);
  let packed = 0;
  for (let c = 0; c < 3; c++) packed = (packed << 4) | Math.min(15,
    ((palette[background * 3 + c] * backgroundCoefficient + sourcePalette[at + c] * sourceCoefficient) >>> 8) & 255);
  return lookup[packed];
}

export function blendMaskedIndex(source: number, background: number, mask: number, palette: Uint8Array,
  lookup: Uint8Array, factor: number, sourcePalette = palette): number {
  if (!Number.isInteger(mask) || mask < 0 || mask > 255 || !Number.isInteger(factor) || factor < 0 || factor > 16) throw new Error('mask或混合參數越界');
  if (source === 0 || (mask === 0 && factor === 0)) return background;
  const at = source * 3;
  if (mask === 255) return lookup[(sourcePalette[at] << 8) | (sourcePalette[at + 1] << 4) | sourcePalette[at + 2]];
  const intensity = Math.floor((sourcePalette[at] + sourcePalette[at + 1] + sourcePalette[at + 2]) / 3);
  const backgroundCoefficient = ((256 - mask) * (256 - intensity * factor)) >>> 8;
  const sourceCoefficient = 256 - ((backgroundCoefficient * (16 - factor)) >>> 4);
  let packed = 0;
  for (let c = 0; c < 3; c++) packed = (packed << 4) | Math.min(15,
    ((palette[background * 3 + c] * backgroundCoefficient + sourcePalette[at + c] * sourceCoefficient) >>> 8) & 255);
  return lookup[packed];
}

export function stampPlane(field: Uint8Array, fieldWidth: number, fieldHeight: number, pixels: Uint8Array,
  width: number, height: number, x: number, y: number, options: { mirror?: boolean; blend?: (source: number, background: number, offset: number) => number } = {}): void {
  if (field.length !== fieldWidth * fieldHeight || pixels.length !== width * height
    || ![x, y, width, height, fieldWidth, fieldHeight].every(Number.isSafeInteger) || width <= 0 || height <= 0 || fieldWidth <= 0 || fieldHeight <= 0) throw new Error('像素平面尺寸或座標不符');
  for (let sy = Math.max(0, -y); sy < Math.min(height, fieldHeight - y); sy++) for (let sx = Math.max(0, -x); sx < Math.min(width, fieldWidth - x); sx++) {
    const sourceIndex = sy * width + (options.mirror ? width - 1 - sx : sx), source = pixels[sourceIndex], dest = (y + sy) * fieldWidth + x + sx;
    if (options.blend) field[dest] = options.blend(source, field[dest], sourceIndex);
    else if (source !== 0) field[dest] = source;
  }
}

export function indexedRgba(pixels: Uint8Array, palette: Uint8Array, transparentZero = false): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(pixels.length * 4);
  for (let i = 0; i < pixels.length; i++) {
    const p = pixels[i] * 3;
    rgba[i * 4] = palette[p + 1] << 4; rgba[i * 4 + 1] = palette[p + 2] << 4; rgba[i * 4 + 2] = palette[p] << 4;
    rgba[i * 4 + 3] = transparentZero && pixels[i] === 0 ? 0 : 255;
  }
  return rgba;
}

export function canMove(position: Point, other: Point, direction: Facing, width = 5, height = 5): boolean {
  const { dx, dy } = CARDINAL_FACING[direction], x = position.x + dx, y = position.y + dy;
  return x >= 0 && x < width && y >= 0 && y < height && (x !== other.x || y !== other.y);
}

export function physicalAreaCells(areaId: number, attacker: Point, primary: Point, width = 5, height = 5): Array<{ x: number; y: number }> {
  if (![0, 1, 4].includes(areaId)) throw new Error('未確認的物理範圍類型');
  const dirs = Object.values(CARDINAL_FACING);
  const offsets = areaId === 1 ? dirs.map(({ dx, dy }) => ({ dx, dy }))
    : areaId === 4 ? [{ dx: Math.sign(primary.x - attacker.x), dy: Math.sign(primary.y - attacker.y) }] : [];
  return [{ x: primary.x, y: primary.y }, ...offsets.map(p => ({ x: primary.x + p.dx, y: primary.y + p.dy }))]
    .filter(p => p.x >= 0 && p.x < width && p.y >= 0 && p.y < height && (p.x !== attacker.x || p.y !== attacker.y));
}

export function stampPhysicalArea(field: Uint8Array, cells: Array<{ x: number; y: number }>, tileSize = 48, fieldWidth = 240, fieldHeight = 240): void {
  if (field.length !== fieldWidth * fieldHeight) throw new Error('物理範圍畫布尺寸不符');
  for (const cell of cells) for (let i = 2; i < tileSize - 2; i++) for (const [x, y] of [[cell.x * tileSize + i, cell.y * tileSize + 2],
    [cell.x * tileSize + i, (cell.y + 1) * tileSize - 3], [cell.x * tileSize + 2, cell.y * tileSize + i], [(cell.x + 1) * tileSize - 3, cell.y * tileSize + i]]) {
    if (x >= 0 && x < fieldWidth && y >= 0 && y < fieldHeight) field[y * fieldWidth + x] = 40;
  }
}

export function resolveVisualEntry(mappings: Row, classId: number, ordinal: number | null, variant: number): number {
  if (!Number.isInteger(classId) || classId < 0 || classId >= 53 || !Number.isInteger(variant) || variant < 0 || variant > 3
    || (ordinal !== null && (!Number.isInteger(ordinal) || ordinal < 0 || ordinal >= 512))) throw new Error('人物／兵種外觀選擇不符');
  const cls = mappings.classes?.find((row: Row) => row.classId === classId);
  if (!cls) throw new Error('兵種外觀缺失');
  const rule = mappings.personOverrides?.find((row: Row) => row.ordinal === ordinal);
  const base = rule ? rule.base + (rule.kind === 'mod3' ? classId % 3 : rule.kind === 'nonzeroMod3' && classId % 3 !== 0 ? rule.delta : 0) : cls.visualBase;
  const entry = base < 34 ? base * 3 + Math.min(variant, 2) : base + 68;
  if (!Number.isInteger(entry) || entry < 0 || entry >= 151) throw new Error('外觀圖組超出範圍');
  return entry;
}

export const NORMAL_REACTION = { north: { frame: 1, mirror: false }, south: { frame: 0, mirror: false }, east: { frame: 2, mirror: true }, west: { frame: 2, mirror: false } } as const;
export function resolveReactionFrame(facing: Facing, targetStatus: number, actionStatus: number) {
  if (targetStatus === 0) return NORMAL_REACTION[facing];
  if (targetStatus !== actionStatus) return null;
  if ((targetStatus & 0xc0) === 0x40) return { frame: 3, mirror: false };
  if ((targetStatus & 0xc0) === 0x80) return { frame: 4, mirror: false };
  return null;
}

export function physicalPhaseSequence(profile: Row): number[] {
  if (![0, 8].includes(profile.extraPhase8Ticks) || ![0, 6].includes(profile.extraCriticalTicks ?? 0)) throw new Error('物理演出profile不符');
  return Array.from({ length: 27 }, (_, i) => i).flatMap(phase => Array(phase === 8 ? 1 + profile.extraPhase8Ticks + (profile.extraCriticalTicks ?? 0) : 1).fill(phase));
}

export function withPhysicalOutcome(profile: Row, outcome: 'hit' | 'critical' | 'dodge'): Row {
  if (!['hit', 'critical', 'dodge'].includes(outcome)) throw new Error('物理結果分支不符');
  return { ...profile, outcome, extraCriticalTicks: outcome === 'critical' ? 6 : 0,
    impactSound: outcome === 'critical' ? profile.criticalImpactSound : outcome === 'dodge' ? profile.dodgeImpactSound : profile.impactSound,
    pulseSound: outcome === 'critical' ? profile.criticalPulseSound : null };
}

export function physicalPoseAt(profile: Row, index: number, facing: Facing): Row {
  const phases = physicalPhaseSequence(profile), direction = CARDINAL_FACING[facing];
  if (!Number.isInteger(index) || index < 0 || index >= phases.length) throw new Error('物理演出影格不符');
  const phase = phases[index], recovered = phase >= 25;
  let actor: Row;
  if (phase < 2) actor = { kind: 'mov', frame: direction.windupFrame, mirror: direction.mirror, width: 48 };
  else if (recovered) actor = { kind: 'mov', frame: direction.frames[0], mirror: direction.mirror, width: 48 };
  else { const frame = phase >= 14 ? 3 : phase >= 13 ? 2 : phase >= 12 || (phase >= 8 && profile.extraPhase8Ticks) ? 1 : 0;
    actor = { kind: 'atk', frame: direction.attackBase + frame, mirror: direction.mirror, width: 64 }; }
  const critical = profile.outcome === 'critical', dodge = profile.outcome === 'dodge';
  const defenderFacing = ({ north: 'south', south: 'north', east: 'west', west: 'east' } as const)[facing];
  const passes = critical && phase >= 8 && phase < 12 ? Math.min(6, index - 8) : 0;
  return { phase, actor, actorBrightening: [1, 1, 2, 2, 3, 3].slice(0, passes), targetReacting: phase >= 13 && !recovered,
    targetFrame: dodge ? NORMAL_REACTION[defenderFacing].frame : 3, targetMirror: dodge && NORMAL_REACTION[defenderFacing].mirror,
    targetDisplacement: phase === 13 || phase === 14 ? critical || dodge ? 8 : 4 : 0,
    targetBrightness: !dodge && (phase === 13 || phase === 14) ? 12 : 0, targetFlash: critical && phase === 14 };
}

export function brightenPlane(pixels: Uint8Array, palette: Uint8Array, lookup: Uint8Array, amount: number): Uint8Array {
  return pixels.map(index => { if (index === 0) return 0; const p = index * 3;
    const b = Math.min(15, palette[p] + amount), r = Math.min(15, palette[p + 1] + amount), g = Math.min(15, palette[p + 2] + amount);
    return lookup[(b << 8) | (r << 4) | g]; });
}

export function adjustPlaneChannels(pixels: Uint8Array, palette: Uint8Array, lookup: Uint8Array, red: number, green: number, blue: number): Uint8Array {
  const values = [blue, red, green];
  return pixels.map(index => { if (!index) return 0;
    const channels = values.map((v, i) => v > 7 ? Math.min(15, palette[index * 3 + i] + 2 * (v - 7)) : Math.max(0, palette[index * 3 + i] - (v === 0 ? 15 : 2 * (7 - v))));
    return lookup[(channels[0] << 8) | (channels[1] << 4) | channels[2]]; });
}

function decodeIndexedPlane(row: Row, length: number): Uint8Array {
  if (typeof row.hex === 'string') return bytesFromHex(row.hex, length);
  const packed = bytesFromHex(row.rleHex, row.rleHex?.length / 2);
  if (packed.length % 3 !== 0) throw new Error('特效RLE資料損壞');
  const pixels = new Uint8Array(length); let position = 0;
  for (let i = 0; i < packed.length; i += 3) { const count = (packed[i] << 8) | packed[i + 1];
    if (!count || count > length - position) throw new Error('特效RLE run越界'); pixels.fill(packed[i + 2], position, position + count); position += count; }
  if (position !== length) throw new Error('特效RLE不足'); return pixels;
}

export function prepareEffectData(data: Row, expectedIndex: number): Row {
  if (data.effectEntryIndex !== expectedIndex || !Number.isSafeInteger(data.width) || !Number.isSafeInteger(data.height)
    || data.width < 1 || data.height < 1 || data.width * data.height > 4096 * 4096 || !Number.isSafeInteger(data.frameDurationMs)
    || data.frameDurationMs <= 0 || data.frameDurationMs % 50 !== 0 || !Array.isArray(data.steps) || data.steps.length < 1 || data.steps.length > 256
    || !Array.isArray(data.images) || !data.images.length || !Array.isArray(data.masks) || data.masks.length > 256) throw new Error('特效尺寸／步驟結構不符');
  for (const [index, step] of data.steps.entries()) {
    if (step.stepIndex !== index || !Number.isSafeInteger(step.imageIndex) || step.imageIndex < 0 || step.imageIndex >= data.images.length
      || ![0, 1].includes(step.maskFlagRaw) || (step.paletteSelectorRaw !== 255 && (!Number.isInteger(step.paletteSelectorRaw) || step.paletteSelectorRaw < 0 || step.paletteSelectorRaw >= (data.sourcePalettes?.length ?? 0)))
      || !Number.isSafeInteger(step.blendByte2Raw) || step.blendByte2Raw < 0 || (step.maskFlagRaw ? step.blendByte2Raw >= data.masks.length : step.blendByte2Raw > 16)
      || !Number.isSafeInteger(step.blendByte3Raw) || step.blendByte3Raw < 0 || step.blendByte3Raw > 16) throw new Error('特效合成參數／影格引用不符');
  }
  const pixels = data.images.map((image: Row, i: number) => { if (image.imageIndex !== i) throw new Error('特效image索引錯誤'); return decodeIndexedPlane(image, data.width * data.height); });
  const maskPixels = data.masks.map((mask: Row, i: number) => { if (mask.maskIndex !== i) throw new Error('特效mask索引錯誤'); return decodeIndexedPlane(mask, data.width * data.height); });
  const sourcePalettes = (data.sourcePalettes ?? []).map((row: Row) => { const p = bytesFromHex(row.nibblesHex, 768); if (p.some(v => v >= 16)) throw new Error('特效來源色盤不符'); return p; });
  return { ...data, pixels, maskPixels, sourcePalettes };
}

export function compositeEffectIndex(effect: Row, step: Row, source: number, background: number, offset: number, palette: Uint8Array, lookup: Uint8Array): number {
  const sourcePalette = step.paletteSelectorRaw === 255 ? palette : effect.sourcePalettes[step.paletteSelectorRaw];
  if (effect.kind === 'mcall' && step.maskFlagRaw === 0 && step.blendByte2Raw === 0 && step.paletteSelectorRaw === 255) return source || background;
  return step.maskFlagRaw ? blendMaskedIndex(source, background, effect.maskPixels[step.blendByte2Raw][offset], palette, lookup, step.blendByte3Raw, sourcePalette)
    : blendIndex(source, background, palette, lookup, step.blendByte2Raw, step.blendByte3Raw, sourcePalette);
}
