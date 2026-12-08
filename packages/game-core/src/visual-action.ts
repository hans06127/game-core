import type { EvidenceReference, EvidenceStatus } from './types.js';

export interface VisualActionCue {
  frameIndex: number;
  channel: string;
  assetId: string;
  mimeType: string;
  source: string;
  evidenceStatus: EvidenceStatus;
}

export interface VisualActionFrame<State> { frameIndex: number; state: State }

export interface VisualActionDefinition<State> {
  id: string;
  kind: 'attack' | 'spell';
  evidence: EvidenceReference;
  frameDurationMs: number;
  frames: readonly VisualActionFrame<State>[];
  cues?: readonly VisualActionCue[];
}

export interface CompiledVisualActionFrame<State> extends VisualActionFrame<State> {
  cues: readonly VisualActionCue[];
  positionMs: number;
}

/**
 * Compiles explicit, evidence-backed scene states and audio asset-ID cues.
 * This supplies no direction, outcome, damage, spell, or frame-timing rules:
 * project mappings must provide each state and cue explicitly.
 */
export function compileVisualActionTimeline<State>(definition: VisualActionDefinition<State>) {
  if (!definition || typeof definition !== 'object' || typeof definition.id !== 'string' || !definition.id.trim()) {
    throw new TypeError('Visual action requires a non-empty ID');
  }
  if (definition.kind !== 'attack' && definition.kind !== 'spell') throw new TypeError('Visual action kind must be attack or spell');
  if (!definition.evidence || definition.evidence.status !== 'CONFIRMED' || typeof definition.evidence.source !== 'string' || !definition.evidence.source.trim()) {
    throw new Error(`Visual action ${definition.id} is not backed by confirmed evidence`);
  }
  if (definition.evidence.sourceSha256 !== undefined && !/^[a-f0-9]{64}$/.test(definition.evidence.sourceSha256)) {
    throw new TypeError(`Visual action ${definition.id} has an invalid evidence SHA-256`);
  }
  if (!Number.isFinite(definition.frameDurationMs) || definition.frameDurationMs <= 0 || definition.frameDurationMs > 60_000) {
    throw new RangeError('Visual action frame duration is outside the supported range');
  }
  if (!Array.isArray(definition.frames) || definition.frames.length === 0 || definition.frames.length > 100_000) {
    throw new RangeError('Visual action frame count is outside the supported range');
  }
  const frames = definition.frames.map((frame, index) => {
    if (!frame || typeof frame !== 'object' || frame.frameIndex !== index || frame.state === undefined) {
      throw new TypeError(`Visual action frame ${index} is missing or out of order`);
    }
    return { frameIndex: index, state: frame.state };
  });
  const cues = [...(definition.cues ?? [])];
  const cueKeys = new Set<string>();
  const cuesByFrame = Array.from({ length: frames.length }, () => [] as VisualActionCue[]);
  for (const [index, cue] of cues.entries()) {
    if (!cue || typeof cue !== 'object' || !Number.isSafeInteger(cue.frameIndex) || cue.frameIndex < 0 || cue.frameIndex >= frames.length) {
      throw new RangeError(`Visual action cue ${index} is outside the frame sequence`);
    }
    if (typeof cue.channel !== 'string' || !cue.channel.trim() || typeof cue.assetId !== 'string' || !cue.assetId.trim()
      || typeof cue.mimeType !== 'string' || !/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(cue.mimeType)
      || typeof cue.source !== 'string' || !cue.source.trim() || cue.evidenceStatus !== 'CONFIRMED') {
      throw new TypeError(`Visual action cue ${index} requires a confirmed source, channel, asset ID, and MIME type`);
    }
    const key = `${cue.frameIndex}\0${cue.channel}`;
    if (cueKeys.has(key)) throw new Error(`Visual action has multiple cues for channel ${cue.channel} at frame ${cue.frameIndex}`);
    cueKeys.add(key);
    cuesByFrame[cue.frameIndex]!.push({ ...cue });
  }
  const result = frames.map((frame, index) => Object.freeze({
    ...frame, positionMs: index * definition.frameDurationMs,
    cues: Object.freeze(cuesByFrame[index]!.slice()),
  }));
  return Object.freeze({
    id: definition.id,
    kind: definition.kind,
    evidence: Object.freeze({ ...definition.evidence }),
    frameDurationMs: definition.frameDurationMs,
    frameCount: frames.length,
    durationMs: frames.length * definition.frameDurationMs,
    frames: Object.freeze(result),
    frameAt(frameIndex: number): CompiledVisualActionFrame<State> {
      if (!Number.isSafeInteger(frameIndex) || frameIndex < 0 || frameIndex >= result.length) throw new RangeError(`Visual action frame index is out of range: ${frameIndex}`);
      return result[frameIndex]!;
    },
  });
}
