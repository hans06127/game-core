// @ts-nocheck
import { stampPlane } from './preview-render-logic.ts';

const check = (ok, message) => { if (!ok) throw new Error(`道具原生尾段：${message}`); };
const integer = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
const hash = s => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
const SNAPSHOT = '8a0b2e6755cbec7f59b6f23cba441616a79cbfb518b563f29d2c032957b59898';
const RESEARCH = 'd4c2d2edbc0f7c4fbb748cf46031e58af3c741b1938178112f4285bb744240b6';
const bytes = (v, length, max = 255) => {
  check((Array.isArray(v) || v instanceof Uint8Array) && v.length === length
    && v.every(n => integer(n, 0, max)), `原索引素材長度／位元組不符（${length}）`);
  return Uint8Array.from(v);
};
const hexBytes = hex => {
  check(typeof hex === 'string' && hex.length % 2 === 0 && /^[0-9a-f]*$/.test(hex), '原GBK hex不符');
  return Uint8Array.from({ length: hex.length / 2 }, (_, i) => Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16));
};
const decoder = new TextDecoder('gbk', { fatal: true });
function nameTokens(row) {
  const raw = hexBytes(row.gbkHex), tokens = [];
  check(raw.length === row.gbkByteLength && decoder.decode(raw) === row.name, '原GBK名稱／解碼長度不符');
  for (let at = 0; at < raw.length;) {
    const length = raw[at] < 128 ? 1 : 2;
    check(raw[at] !== 0 && (length === 1 || raw[at] >= 129 && raw[at] <= 254
      && at + 1 < raw.length && raw[at + 1] >= 64 && raw[at + 1] <= 254 && raw[at + 1] !== 127), '未支援名稱GBK字元');
    tokens.push({ text: decoder.decode(raw.subarray(at, at + length)), cellWidth: length * 8 }); at += length;
  }
  return tokens;
}

// The collector verifies source SHA/offset/bytes. This boundary also validates
// the decoded portable JSON and preserves the explicit approximate-font consent.
export function validateNativeUiData(raw) {
  check(raw?.version === 1 && raw.viewport?.width === 640 && raw.viewport.height === 400
    && raw.viewport.cameraX === 0 && raw.viewport.cameraY === 0, '僅支援明示640×400／camera0樣本');
  check(raw.sourceSnapshotHash === SNAPSHOT && raw.provenance?.researchSha256 === RESEARCH
    && raw.provenance.fontPolicy?.approximate === true
    && raw.provenance.fontPolicy.approvalQuote === '更改差不多的字體也可以'
    && Array.isArray(raw.provenance.sources) && raw.provenance.sources.length >= 2
    && raw.provenance.sources.every(s => typeof s.path === 'string' && s.path.length > 0 && hash(s.sha256)
      && integer(s.sizeBytes, 1, 100000000)), '來源／近似字形核准證據不符');
  for (const [path, sha256, sizeBytes] of [
    ['遊戲檔/ekd5-2010/新三国曹操传.exe', '91ae20148d8a42723acd55b5b3d15f3fbbcce187ab17d11f6343c49c94810424', 649916],
    ['遊戲檔/ekd5-2010/Mark.e5', 'c182371ea2478721bf64962f206eb4b984bda2c28107ecc0bdd5526d94f120a9', 116704],
    ['遊戲檔/ekd5-2010/Data.e5', '56e85be103b95d73078f93adbeb9e46d12c0fb8bfd271da9602bb0b7bcfeb656', 42475],
  ]) check(raw.provenance.sources.some(s => s.path === path && s.sha256 === sha256 && s.sizeBytes === sizeBytes), '指定MOD原來源pin不符');
  const sizes = { hpIcon: 576, mpIcon: 576, expIcon: 576, hpGauge: 64, mpGauge: 64, expGauge: 64,
    popupTile: 2304, selectionTile: 2304 };
  const assets = Object.fromEntries(Object.entries(sizes).map(([key, size]) => [key, bytes(raw.assets?.[key], size)]));
  check(Array.isArray(raw.digits) && raw.digits.length === 10, '缺原EXE十數字');
  const digits = raw.digits.map(glyph => bytes(glyph, 128, 1));
  check(raw.names && typeof raw.names === 'object', '缺原名稱表');
  const names = {};
  for (const [key, idKey, count, maximum] of [['people', 'personOrdinal', null, 511], ['classes', 'classId', 53, 52],
    ['abilities', 'abilityId', 68, 67]]) {
    const rows = raw.names[key]; check(Array.isArray(rows) && rows.length > 0 && (!count || rows.length === count), `原${key}名稱筆數不符`);
    const seen = new Set(); names[key] = rows.map(row => {
      check(integer(row?.[idKey], 0, maximum) && !seen.has(row[idKey]) && typeof row.name === 'string'
        && integer(row.gbkByteLength, 0, 128), `原${key}名稱ID不符`);
      seen.add(row[idKey]); return { ...row, tokens: nameTokens(row) };
    });
  }
  check(Array.isArray(raw.learning) && raw.learning.length === 53, '原兵種習得表筆數不符');
  const seen = new Set(), learning = raw.learning.map(row => {
    check(integer(row?.classId, 0, 52) && !seen.has(row.classId), '習得兵種ID重複／越界'); seen.add(row.classId);
    return { ...row, thresholds: bytes(hexBytes(row.sourceThresholdsHex), 68) };
  });
  return { ...raw, assets, digits, names, learning };
}

function literalTokens(text) {
  return [...text].map(text => ({ text, cellWidth: text.codePointAt(0) < 128 ? 8 : 16 }));
}
const append = (...parts) => parts.flatMap(part => typeof part === 'string' ? literalTokens(part) : part);
const tokenText = tokens => tokens.map(t => t.text).join('');

// 40F279: horizontal dilation then up/down ORs, within the original 8×16
// bitmap. Native digits are exact; only the separate non-digit runs use GDI's
// user-approved approximate replacement in the view.
function digitOutline(mask) {
  const rows = Uint8Array.from({ length: 16 }, (_, y) => {
    let row = 0; for (let x = 0; x < 8; x++) row |= mask[y * 8 + x] << (7 - x);
    row |= (row << 1) & 254; row |= (row >> 1) & 127; return row;
  });
  for (let y = 0; y < 15; y++) rows[y] |= rows[y + 1];
  for (let y = 15; y > 0; y--) rows[y] |= rows[y - 1];
  return Uint8Array.from({ length: 128 }, (_, i) => rows[i >> 3] >> (7 - (i & 7)) & 1);
}
function drawTokens(field, runs, tokens, x, y, foreground, outline, data, width, height) {
  for (const token of tokens) {
    check(x >= 0 && y >= 0 && x + token.cellWidth <= width && y + 16 <= height, '文字超出已證畫布；不猜夾界');
    if (/^[0-9]$/.test(token.text)) {
      const mask = data.digits[Number(token.text)], edge = digitOutline(mask);
      for (let i = 0; i < 128; i++) {
        const at = (y + (i >> 3)) * width + x + (i & 7);
        if (edge[i] && outline !== 0) field[at] = outline;
        if (mask[i]) field[at] = foreground;
      }
    } else if (token.text !== ' ') runs.push({ text: token.text, x, y, foreground, outline,
      cellWidth: token.cellWidth, height: 16, fontApproximate: true });
    x += token.cellWidth;
  }
}
function validateScene(context, width, height, x, y) {
  check(width === 640 && height === 400 && x === 96 && y === 48, '僅支援普通自用target格(2,1)之原placement分支');
  check(context && context.mode === 3 && context.nativeUnitByte0C === 2 && context.tileRenderCode === 0
    && context.targetFrame === 0 && context.selfUse === true && context.mapIndex === 0 && context.variant === 0
    && context.healthy === true && context.facing === 'south' && context.globalPhaseParity === 0
    && context.statusFlags === 0 && context.selectionStyle === 0
    && Array.isArray(context.objects) && context.objects.length === 0
    && Array.isArray(context.overlays) && context.overlays.length === 0, '未支援camera／地格／狀態／選取分支');
  check(integer(context.classId, 0, 52) && integer(context.level, 1, 50)
    && integer(context.personOrdinal, 0, 511) && integer(context.noticeSettingRaw, 0, 255), '明示人物／設定不符');
  // 43E5CF ->44015A: currentHP < floor(maxHP/5), or flag0x20,
  // chooses Mov9. The fixed Mov0 sample must stay on the healthy branch.
  check(integer(context.maxHP, 1, 65535) && integer(context.currentHP, 1, context.maxHP)
    && context.currentHP >= Math.floor(context.maxHP / 5), '工具HP與healthy Mov0矛盾；原低血量分支未支援');
  for (const key of ['cameraX', 'cameraY', 'viewOriginX', 'viewOriginY'])
    if (Object.hasOwn(context, key)) check(context[key] === 0, '未支援非零camera／viewport origin');
}
function sameBytes(a, b) { return a.every((value, i) => value === b[i]); }

// No timer, sound, Canvas, actual unit data, inventory or save mutations.
// incomingFrame is the sequence's native zero-wait endpoint (SPC4/brightened
// SPC4), not a guessed idle pose. movIdle is the explicitly even-phase scene.
export function createNativeUiSession({ row, uiData, context, background, incomingFrame,
  width = 640, height = 400, x = 96, y = 48, movIdle, newMovIdle, movPlane, newMovPlane, palette, lookup }) {
  const data = validateNativeUiData(uiData); validateScene(context, width, height, x, y);
  const fieldSize = width * height;
  background = bytes(background, fieldSize); incomingFrame = bytes(incomingFrame, fieldSize);
  movIdle = bytes(movIdle, fieldSize); movPlane = bytes(movPlane, 2304);
  const plain = background.slice(); stampPlane(plain, width, height, movPlane, 48, 48, x, y);
  check(sameBytes(plain, movIdle), '待機整幅須等於原背景＋原透明Mov0；不能差分取人物');
  check(incomingFrame.every((value, at) => {
    const xx = at % width, yy = Math.floor(at / width);
    return xx >= x && xx < x + 48 && yy >= y && yy < y + 48 || value === background[at];
  }), '未支援人物格外的incoming差異／歷史scene變更');
  const person = data.names.people.find(p => p.personOrdinal === context.personOrdinal);
  const oldClass = data.names.classes.find(c => c.classId === context.classId);
  check(person?.tokens.length > 0 && oldClass?.tokens.length > 0, '選定人物／兵種原名稱缺失');
  const stages = [], notices = [];
  let afterClassId = context.classId, finalPixels = incomingFrame, finalLabel = '原尾段返回；保留原incoming畫面', completionPolicy = 'native-return';
  const stage = (pixels, textRuns, kind, label, durationTicks, extra = {}) =>
    stages.push({ pixels, textRuns, kind, label, durationTicks, ...extra });
  const notification = (tokens, kind) => {
    const byteLength = tokens.reduce((sum, token) => sum + token.cellWidth / 8, 0), cells = Math.ceil(byteLength / 2);
    const remainder = cells % 3, tileCount = Math.max(2, Math.floor(cells / 3) + (remainder === 2 ? 2 : 1));
    const w = tileCount * 48, px = 320 - w / 2, py = 152;
    // The raw renderer's text coordinate is an 8px cell, including truncation.
    const textX = Math.floor((px + [24, 16, 32][remainder]) / 8) * 8;
    check(px >= 1 && px + w + 2 < width && py >= 1 && py + 50 < height, '原通知超出bounded viewport；不猜裁切');
    const pixels = incomingFrame.slice(), runs = [];
    for (let dx = 0; dx < w; dx += 48) stampPlane(pixels, width, height, data.assets.popupTile, 48, 48, px + dx, py);
    // 4732DB..3414 style0: three bottom/right lines, then top/left.
    for (let i = 0; i < 3; i++) {
      for (let xx = px + i; xx <= px + w; xx++) pixels[(py + 48 + i) * width + xx] = 131 + i * 2;
      for (let yy = py + i; yy <= py + 50; yy++) pixels[yy * width + px + w + i] = 131 + i * 2;
    }
    for (let xx = px; xx <= px + w; xx++) pixels[(py - 1) * width + xx] = 128;
    for (let yy = py - 1; yy <= py + 48; yy++) pixels[yy * width + px - 1] = 128;
    drawTokens(pixels, runs, tokens, textX, py + 16, 172, 0, data, width, height);
    const notice = { kind, text: tokenText(tokens), gbkByteLength: byteLength, rect: { x: px, y: py, width: w, height: 48 },
      captureRect: { x: px - 1, y: py - 1, width: w + 4, height: 52 }, maximumTicks: 20 * (context.noticeSettingRaw + 1) };
    notices.push(notice); stage(pixels, runs, 'notice', notice.text, notice.maximumTicks, { notice, canDismiss: true });
  };
  const learning = classId => data.learning.find(c => c.classId === classId).thresholds;
  const ability = id => { const found = data.names.abilities.find(a => a.abilityId === id); check(found?.tokens.length > 0, '習得能力原名稱缺失'); return found.tokens; };
  if (row?.itemId === 97 && row.nativeType === 76 && row.visualPostlude?.kind === 'promotion') {
    check(context.classId <= 38 && context.classId % 3 !== 2 && context.level >= 15 * (context.classId % 3 + 1), '印绶原成功條件未滿足');
    newMovIdle = bytes(newMovIdle, fieldSize); newMovPlane = bytes(newMovPlane, 2304);
    const after = background.slice(); stampPlane(after, width, height, newMovPlane, 48, 48, x, y);
    check(sameBytes(after, newMovIdle), '進階待機須為原背景＋已選evenphase新Mov0');
    afterClassId = context.classId + 1;
    const nextClass = data.names.classes.find(c => c.classId === afterClassId);
    notification(append(person.tokens, '的兵种提升为', nextClass.tokens, '！'), 'promotion');
    const before = learning(context.classId), next = learning(afterClassId);
    for (let i = 0; i < 68; i++) if (before[i] === 0 && next[i] > 0 && next[i] <= context.level)
      notification(append('学会了「', ability(i), '」策略！'), 'learned-promotion');
    finalPixels = newMovIdle; finalLabel = '原所有升職／習得通知返回後重載新Mov並依明示evenphase重畫'; completionPolicy = 'native-new-class-redraw';
  } else if (row?.itemId === 103 && row.nativeType === 75 && row.visualPostlude?.kind === 'experience') {
    check(context.personOrdinal < 26 && context.level < 50 && context.storedExperience === 0, '經驗果原成功分支需person0..25、level<50、工具EXP0');
    const newLevel = context.level + 1;
    notification(append(person.tokens, '升为', String(newLevel), '级。'), 'level');
    const thresholds = learning(context.classId);
    for (let i = 0; i < 68; i++) if (thresholds[i] === newLevel)
      notification(append('学会了策略「', ability(i), '」！'), 'learned-level');
    finalLabel = '原升等／習得通知返回SPC4；待機收尾仍屬工具操作'; completionPolicy = 'native-return-spc4-tool-idle-separate';
  } else if (integer(row?.itemId, 87, 91) && row.nativeType === (row.itemId <= 89 ? 63 : 64)
    && row.visualPostlude?.kind === 'none') {
    return resourcePanelSession({ row, data, context, background, movIdle, movPlane, width, height, x, y,
      palette, lookup, person, oldClass });
  } else check(false, '此native UI核心僅處理已證HP／MP／印绶／經驗果尾段');
  return makeSession(stages, finalPixels, finalLabel, { notices, afterClassId, completionPolicy });
}

function makeSession(stages, finalPixels, finalLabel, metadata) {
  let index = 0, elapsed = 0, nativeTicks = 0, pendingInput = false;
  return { ...metadata,
    maximumNativeTicks: stages.reduce((sum, s) => sum + s.durationTicks, 0),
    get done() { return index >= stages.length; }, get nativeTicks() { return nativeTicks; },
    current() {
      if (index >= stages.length) return { pixels: finalPixels, textRuns: [], kind: 'final', label: finalLabel,
        waitTicks: 0, canDismiss: false, pendingInput: false };
      const s = stages[index]; return { ...s, waitTicks: s.durationTicks - elapsed, pendingInput, elapsedTicks: elapsed };
    },
    advanceTick() {
      if (index >= stages.length) return false;
      nativeTicks++; elapsed++;
      if (elapsed >= stages[index].durationTicks || pendingInput && stages[index].kind === 'notice' && elapsed % 2 === 0) {
        index++; elapsed = 0; pendingInput = false;
      }
      return true;
    },
    dismissNotice() {
      if (index >= stages.length || stages[index].kind !== 'notice') return false;
      pendingInput = true; return true;
    },
  };
}

function resourcePanelSession({ row, data, context, background, movIdle, movPlane, width, height, x, y, palette, lookup, person, oldClass }) {
  check(context.panelUnitByte5 === 0 && Array.isArray(context.equipmentSlots)
    && context.equipmentSlots.length === 2 && context.equipmentSlots.every(id => id === 255), '僅支援原large／無裝備兩格分支');
  palette = bytes(palette, 768, 15); lookup = bytes(lookup, 4096);
  for (const [current, maximum, max] of [['currentHP', 'maxHP', 65535], ['currentMP', 'maxMP', 255]])
    check(integer(context[maximum], 1, max) && integer(context[current], 0, context[maximum]), '工具HP／MP目前／上限不符');
  check(integer(context.storedExperience, 0, 99) || context.storedExperience === 255, '工具EXP須0..99或原255 sentinel');
  const hp = row.itemId <= 89, current = context[hp ? 'currentHP' : 'currentMP'], max = context[hp ? 'maxHP' : 'maxMP'];
  const actual = Math.min(max - current, row.itemId === 89 ? max - current : [87, 90].includes(row.itemId) ? 30 : 80);
  check(actual <= 32767, '未支援超過signed16安全範圍的恢復量');
  if (actual === 0) return makeSession([], movIdle, '原五delta為0直接返回；不播放假成功面板',
    { notices: [], afterClassId: context.classId, completionPolicy: 'native-zero-delta', recovery: { actual: 0 } });
  // 44FC4B, self at(2,1),640/48=>13 cols,400/48=>8 rows:
  // 2<6 => x+1=3, 1<4 => unchangedY=1; panelX3>sourceX2
  // jumps44FFA8 immediately. No camera scroll or clipping is guessed.
  const panel = { x: 144, y: 48, width: 192, height: 144 }, textX = 152, baseY = 56;
  const selected = background.slice(); stampPlane(selected, width, height, data.assets.selectionTile, 48, 48, x, y);
  stampPlane(selected, width, height, movPlane, 48, 48, x, y);
  const backdrop = selected.slice();
  for (let yy = panel.y; yy < panel.y + panel.height; yy++) for (let xx = panel.x; xx < panel.x + panel.width; xx++) {
    const at = yy * width + xx, index = backdrop[at]; if (index === 0) continue;
    const channels = [0, 1, 2].map(c => Math.max(0, palette[index * 3 + c] - 4));
    backdrop[at] = lookup[(channels[0] << 8) | (channels[1] << 4) | channels[2]];
  }
  const render = value => {
    const field = backdrop.slice(), runs = [];
    drawTokens(field, runs, person.tokens, textX, baseY, 18, 42, data, width, height);
    // 4502E7 clears object+34: Lv/class have no outline, although +20
    // still stores31. Name and gauge text explicitly enable their outline.
    drawTokens(field, runs, literalTokens(`Lv${String(context.level).padStart(2, ' ')}`), textX + 72, baseY, 18, 0, data, width, height);
    drawTokens(field, runs, oldClass.tokens, textX + 112, baseY, 18, 0, data, width, height);
    const values = [hp ? value : context.currentHP, hp ? context.currentMP : value, context.storedExperience === 255 ? 100 : context.storedExperience];
    const maxima = [context.maxHP, context.maxMP, 100];
    for (const [kind, key] of ['hp', 'mp', 'exp'].entries()) {
      const kindY = baseY + 32 + kind * 24, gx = textX + 40, gy = kindY + 8;
      stampPlane(field, width, height, data.assets[`${key}Icon`], 24, 24, textX + 8, kindY);
      const gaugeWidth = Math.floor(Math.floor(values[kind] * 100 / maxima[kind]) * 128 / 100);
      for (let yy = gy; yy < gy + 8; yy++) for (let xx = gx; xx < gx + 128; xx++) {
        const pattern = data.assets[`${key}Gauge`][(yy % 8) * 8 + xx % 8];
        field[yy * width + xx] = xx < gx + gaugeWidth && pattern !== 0 ? pattern : 31;
      }
      const number = kind === 2 && context.storedExperience === 255 ? '    MAX   '
        : `${String(values[kind]).padStart(4, ' ')} /${String(maxima[kind]).padStart(4, ' ')}`;
      drawTokens(field, runs, literalTokens(number), (gx >> 3) * 8 + 24, kindY, 18, 31, data, width, height);
    }
    return { pixels: field, textRuns: runs, kind: 'panel', value, label: `原${hp ? 'HP' : 'MP'}面板；明示工具值 ${value}/${max}`, canDismiss: false };
  };
  const values = [4, 3, 2, 1, 0].map(k => current + actual + Math.trunc(-actual / 4) * k);
  const initial = render(current), updates = values.map(render), finalStage = updates[4];
  let tick = 0;
  return { notices: [], afterClassId: context.classId, completionPolicy: 'native-clear-selection-scene-redraw',
    maximumNativeTicks: 17,
    panelRect: panel, recovery: { resource: hp ? 'HP' : 'MP', current, maximum: max, actual, values },
    get done() { return tick >= 17; }, get nativeTicks() { return tick; },
    current() {
      if (tick >= 17) return { pixels: movIdle, textRuns: [], kind: 'final', label: '原17tick後清選取並重畫普通scene；工具數值不寫入遊戲', waitTicks: 0, canDismiss: false };
      const shown = tick === 0 ? initial : tick <= 5 ? updates[tick - 1] : finalStage;
      return { ...shown, waitTicks: tick < 5 ? 1 : 17 - tick, elapsedTicks: tick };
    },
    advanceTick() { if (tick >= 17) return false; tick++; return true; }, dismissNotice() { return false; },
  };
}
