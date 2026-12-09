// A bounded replay of one pinned record. A tick is floor(GetTickCount/50), not a fixed sleep.
export function nativeDeadlineDelay(nowMs, ticks, quantumMs = 50) {
  if (!Number.isFinite(nowMs) || !Number.isInteger(ticks) || ticks < 1 || quantumMs !== 50)
    throw new Error('原生量化計時參數不符');
  return (Math.floor(nowMs / quantumMs) + ticks) * quantumMs - nowMs;
}

export function remainingNativeWait(deadlineMs, nowMs) {
  if (!Number.isFinite(deadlineMs) || !Number.isFinite(nowMs)) throw new Error('等待時鐘不符');
  return Math.max(0, deadlineMs - nowMs);
}

export function createWorldSession(clip, { colorDepth = 'unknown', portraitPalette = clip?.researchPortraitDefault ?? 'unknown', textSpeed = 1, manualAdvance = false } = {}) {
  if (!clip?.playbackEligible || !Array.isArray(clip.events) || clip.events.length === 0) throw new Error('大地圖片段未經確認');
  if (!['unknown','8bpp','other'].includes(colorDepth)) throw new Error('原顯示色深分支不符');
  if (!['unknown','palette-a','palette-b'].includes(portraitPalette)) throw new Error('頭像色盤研究分支不符');
  if (![0, 1, 2].includes(textSpeed)) throw new Error('文字速度設定分支不符');
  if (typeof manualAdvance !== 'boolean') throw new Error('句末等待模式分支不符');
  const reviewHold = clip.previewFinalCaptionHold;
  if (reviewHold && (reviewHold.status !== 'USER_REQUESTED_REVIEW_ONLY'
    || reviewHold.durationMs !== 5000 || !Number.isSafeInteger(reviewHold.captionOffset)
    || !Number.isSafeInteger(reviewHold.sourcePostCaptionDelayMs) || reviewHold.sourcePostCaptionDelayMs < 0
    || typeof reviewHold.stopMusicAtBoundary !== 'boolean'
    || !clip.events.some(event => event.kind === 'caption' && event.offset === reviewHold.captionOffset)))
    throw new Error('人工驗收結尾停留資料不符');
  return { clip, index: 0, people: new Map(), portraitStateKnownSetBits: 0, scene: null, caption: '', captionLine: 0, shortTitle: null, visibility: 'black', lastEvent: null,
    pending: null, stopped: false, stop: null, frame: 0, colorDepth, portraitPalette, textSpeed, manualAdvance };
}

export function skipWorldCaption(state) {
  if (state?.pending?.kind === 'short-title') {
    state.shortTitle = null;
    state.pending = null;
    return true;
  }
  if (!['caption', 'caption-end', 'caption-end-input', 'review-hold'].includes(state?.pending?.kind)) return false;
  state.caption = state.pending.fullText ?? state.pending.text;
  state.pending = null;
  return true;
}

function captionCompletionPending(state, pending) {
  const nativeFrames = pending.endWait && !state.manualAdvance ? [10, 20, 40][state.textSpeed] : 0;
  const reviewFrames = pending.reviewHold ? Math.max(0,
    (state.clip.previewFinalCaptionHold.durationMs - state.clip.previewFinalCaptionHold.sourcePostCaptionDelayMs) / 50 - nativeFrames) : 0;
  if (pending.endWait) return state.manualAdvance
    ? { kind: 'caption-end-input', fullText: pending.fullText, reviewFrames }
    : { kind: 'caption-end', fullText: pending.fullText, frames: nativeFrames, reviewFrames };
  return reviewFrames ? { kind: 'review-hold', fullText: pending.fullText, frames: reviewFrames } : null;
}

function revealSingleByteCharacters(state, pending) {
  while (pending.index < pending.characters.length && pending.characters[pending.index].codePointAt(0) < 0x80)
    state.caption += pending.characters[pending.index++];
}

function beginCaptionLine(state, flags) {
  // Native 0x432920–0x43298F retains the text surface for flag 1, moves down
  // for flag 2, and clears on flag 1 = 0 or a fourth explicit line.
  const [retain, newLine] = flags;
  if (!retain || (newLine && state.caption && state.captionLine >= 2)) {
    state.caption = '';
    state.captionLine = 0;
  } else if (newLine && state.caption) {
    state.caption += '\n';
    state.captionLine++;
  }
}

export function stepWorldSession(state) {
  if (state.stopped) return state;
  state.lastEvent = null;
  if (state.pending) {
    const p = state.pending;
    if (p.kind === 'delay') { if (--p.frames <= 0) state.pending = null; return state; }
    if (p.kind === 'caption-end') {
      if (--p.frames <= 0) state.pending = p.reviewFrames
        ? { kind: 'review-hold', fullText: p.fullText, frames: p.reviewFrames } : null;
      return state;
    }
    if (p.kind === 'caption-end-input') return state;
    if (p.kind === 'review-hold') { if (--p.frames <= 0) state.pending = null; return state; }
    if (p.kind === 'short-title') {
      if (--p.frames <= 0) { state.shortTitle = null; state.pending = null; }
      return state;
    }
    if (p.kind === 'caption') {
      if (--p.ticks > 0) return state;
      const character = p.characters[p.index++];
      state.caption += character;
      revealSingleByteCharacters(state, p);
      if (p.index === p.characters.length) {
        state.pending = captionCompletionPending(state, p);
      } else p.ticks = character === '、' ? 2 : 1;
      return state;
    }
    if (p.kind === 'fade') {
      if (p.target === 'visible') {
        if (--p.frames <= 0) { state.visibility = 'visible'; state.pending = { kind:'delay',frames:3 }; }
      } else if (--p.frames <= 0) { state.visibility = 'black'; state.pending = null; }
      return state;
    }
    if (p.kind === 'hide') {
      if (--p.frames <= 0) { state.people.delete(p.personId); state.pending = null; }
      state.frame++; return state;
    }
    const position = p.event.frames[p.index++];
    const person = state.people.get(p.event.personId);
    if (!person || !position) throw new Error('大地圖移動影格不符');
    Object.assign(person, position);
    if (p.index === p.event.frames.length) state.pending = null;
    state.frame++; return state;
  }
  const event = state.clip.events[state.index];
  if (!event) { state.stopped = true; state.stop = state.clip.stop; return state; }
  state.index++;
  state.lastEvent = event;
  switch (event.kind) {
    case 'audio': break;
    case 'portrait-state':
      if (event.opcode !== 0x20 || event.setBits !== 0x20 || event.args?.[0] !== 32)
        throw new Error('大地圖人物狀態來源不符');
      state.portraitStateKnownSetBits |= event.setBits;
      break;
    case 'scene': state.scene = event.imageFile; break;
    case 'short-title':
      if (event.opcode !== 0x18 || !event.asset?.path || !event.layout || event.timing?.ticksPerIteration !== 2)
        throw new Error('短標題來源資料不符');
      state.shortTitle = event;
      state.pending = { kind: 'short-title', frames: (state.textSpeed + 1) * 20 };
      break;
    case 'appear':
      if (state.people.has(event.personId)) throw new Error('大地圖人物重複出場');
      if (event.portrait?.requiredStateBits
        && (state.portraitStateKnownSetBits & event.portrait.requiredStateBits) !== event.portrait.requiredStateBits)
        throw new Error('大地圖人物狀態未經來源指令設定');
      if (event.portrait?.candidates) {
        const selected = event.portrait.candidates.find(row => row.id === state.portraitPalette);
        if (!selected) { state.stopped = true; state.stop = { offset: event.offset,
          reason: '頭像原版色盤未知；請選候選 A 或 B 研究分支。' }; break; }
        state.people.set(event.personId, { personId: event.personId, x: event.x, y: event.y,
          portrait: { ...event.portrait, path: selected.path,
            selectedPaletteStatus: state.portraitPalette === state.clip.researchPortraitDefault
              ? 'HYPOTHESIS_USER_APPROVED_DEFAULT' : 'HYPOTHESIS_USER_SELECTED' } });
        break;
      }
      state.people.set(event.personId, { personId: event.personId, x: event.x, y: event.y,
        portrait: event.portrait }); break;
    case 'move':
      if (!state.people.has(event.personId) || !event.frames?.length) throw new Error('大地圖移動來源缺失');
      state.pending = { kind: 'move', event, index: 0 }; break;
    case 'hide':
      if (!state.people.has(event.personId) || event.phaseCount !== 16 || event.waitTicksPerPhase !== 1)
        throw new Error('大地圖人物退場來源不符');
      state.pending = { kind:'hide', personId:event.personId, frames:16 }; break;
    case 'caption':
      if (Array.isArray(event.flags) && event.text.length) {
        beginCaptionLine(state, event.flags);
        state.captionLine += (event.text.match(/\n/g) ?? []).length;
        state.pending = { kind: 'caption', text: event.text, fullText: state.caption + event.text,
          characters: Array.from(event.text), index: 0, ticks: 1, endWait: Boolean(event.flags[2]),
          reviewHold: Number.isSafeInteger(state.clip.previewFinalCaptionHold?.captionOffset)
            && state.clip.previewFinalCaptionHold.captionOffset === event.offset };
        revealSingleByteCharacters(state, state.pending);
        if (state.pending.index === state.pending.characters.length)
          state.pending = captionCompletionPending(state, state.pending);
      }
      else {
        state.caption = event.text;
        state.captionLine = (event.text.match(/\n/g) ?? []).length;
      }
      break;
    case 'delay':
      if (!Number.isInteger(event.durationMs) || event.durationMs < 0 || event.durationMs % 50) throw new Error('大地圖等待時長不符');
      if (event.durationMs) state.pending = { kind: 'delay', frames: event.timerTicks ?? event.durationMs / 50 }; break;
    case 'fade-in': case 'fade-out':
      if (state.colorDepth === 'unknown') { state.stopped = true;
        state.stop = { offset:event.offset, code:'DISPLAY_DEPTH_UNKNOWN',
          reason:'原執行時色深未知，須選擇256色或非256色研究分支。' }; break; }
      if (event.kind === 'fade-in') {
        if (state.colorDepth === '8bpp') state.pending = { kind:'fade',frames:10,target:'visible' };
        else { state.visibility='visible';state.pending={kind:'delay',frames:3}; }
      } else if (state.colorDepth === '8bpp') state.pending={kind:'fade',frames:11,target:'black'};
      else state.visibility='black';
      break;
    default: state.stopped = true; state.stop = { offset: event.offset, reason: 'UNSUPPORTED_EVENT' };
  }
  return state;
}

// Consume immediate dispatcher commands in the same tick; yield only for source waits,
// one movement update, or one conditional palette phase.
export function advanceWorldSession(state) {
  const emitted = [];
  for (let guard = 0; guard < 1000 && !state.stopped; guard++) {
    const pending = state.pending;
    stepWorldSession(state);
    if (state.lastEvent) emitted.push(state.lastEvent);
    if (state.stopped) return emitted;
    if (pending?.kind === 'move') { if (state.pending) return emitted; continue; }
    if (pending?.kind === 'delay' || pending?.kind === 'fade' || pending?.kind === 'hide'
      || pending?.kind === 'caption' || pending?.kind === 'caption-end' || pending?.kind === 'caption-end-input'
      || pending?.kind === 'review-hold' || pending?.kind === 'short-title') {
      if (state.pending) return emitted;
      continue;
    }
    if (state.pending?.kind === 'move') continue;
    if (state.pending) return emitted;
  }
  if (!state.stopped) throw new Error('大地圖即時事件鏈超過上限');
  return emitted;
}
