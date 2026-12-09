export function storySpritePose(meta, ordinal, actionId, direction, sequenceIndex = 0) {
  const person = meta.people[ordinal], action = meta.actions[actionId], facing = meta.directions[direction];
  if (!person?.eligible || person.ordinal !== ordinal || !action || !facing || !Number.isInteger(sequenceIndex) || sequenceIndex < 0) throw new Error('人偶／動作／方向不符');
  const frame = action.frames[sequenceIndex % action.frames.length], entryIndex = person.appearanceKey * 2 + facing.parity;
  if (frame < 0 || frame >= 20 || !meta.sheets[entryIndex]) throw new Error('人偶影格超出來源範圍');
  return { ordinal, actionId, direction, entryIndex, frame, sourceY: frame * 64, width: 48, height: 64, mirror: facing.mirror };
}
export function projectStoryActor(actor, clip) {
  return { x: 8 * (actor.x - actor.y) + 4 * clip.mapWidth - 8 - 8 * clip.camera.x,
    y: 4 * (actor.x + actor.y) - 8 * (actor.z ?? 0) - 8 * clip.camera.y + 8 - 64 };
}
export function createStorySession(clip) {
  return { actors: new Map(), eventIndex: 0, pending: null, dialogue: null, blocked: null, lastOffset: null, complete: false, clip };
}
export function acknowledgeStoryDialogue(state) { state.dialogue = null; }
export function stepStorySession(state) {
  if (state.blocked || state.dialogue || state.complete) return state;
  if (state.pending) {
    const pending = state.pending;
    if (pending.kind === 'delay') { pending.remaining -= 50; if (pending.remaining <= 0) state.pending = null; return state; }
    for (const route of pending.routes) {
      if (route.finished) continue;
      const actor = state.actors.get(route.event.args[1]); if (!actor) throw new Error('人偶角色缺失');
      if (route.index === route.event.path.length) { actor.direction = route.event.args[5]; route.finished = true; }
      else { const point = route.event.path[route.index++]; Object.assign(actor, point, { action: 0, sequenceIndex: route.index }); }
    }
    if (pending.routes.every(route => route.finished)) state.pending = null;
    return state;
  }
  const event = state.clip.events[state.eventIndex++];
  if (!event) { state.blocked = state.clip.stop; state.complete = !state.blocked; return state; }
  state.lastOffset = event.offset;
  const args = event.args;
  if (event.kind === 'appear') state.actors.set(args[0], { ordinal: args[0], x: args[1], y: args[2], z: 0, direction: args[3] & 3, action: args[4] <= 18 ? args[4] : 0, sequenceIndex: 0 });
  else if (event.kind === 'move') {
    const events = [event];
    while (state.clip.events[state.eventIndex]?.kind === 'move') events.push(state.clip.events[state.eventIndex++]);
    for (const move of events) if (!state.actors.has(move.args[1]) || !move.path || move.routeStatus !== 'CONFIRMED_UNOBSTRUCTED_STRAIGHT_SAMPLE') throw new Error('沒有可驗證的人偶路徑');
    state.pending = { kind: 'moves', routes: events.map(event => ({ event, index: 0, finished: false })) };
    state.lastOffset = events.at(-1).offset;
  } else if (event.kind === 'pose' || event.kind === 'action') {
    const actor = state.actors.get(args[0]); if (!actor) throw new Error('動作引用尚未出場的人偶');
    if (args[1] !== 65535) { if (args[1] > 18) throw new Error('未確認動作代碼'); actor.action = args[1]; actor.sequenceIndex = 0; }
    if (event.kind === 'pose' && args[2] !== 65535) { if (args[2] > 3) throw new Error('未確認方向'); actor.direction = args[2]; }
  } else if (event.kind === 'delay') { if (event.durationMs > 0) state.pending = { kind: 'delay', remaining: event.durationMs }; }
  else if (event.kind === 'dialogue') state.dialogue = args[0];
  else if (event.kind === 'audio-stop') { /* Verified audio lifecycle is handled by the view. */ }
  else if (event.kind === 'audio' && event.verified === true && ['bgm', 'event-wav'].includes(event.channel)
    && ['play', 'loop', 'stop'].includes(event.operation)) { /* Media is driven by matching verified timeline cues. */ }
  else { state.blocked = { ...event, reason: '未知／未實作指令，停止呈現。' }; }
  return state;
}
