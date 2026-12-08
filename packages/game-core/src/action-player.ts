import { createAudioCuePlayer, type AudioPlayerOptions } from './audio-player.js';
import { createFramePlayer, type FramePlayerOptions } from './frame-player.js';
import { createPlaybackLifetime } from './playback-lifetime.js';
import type { CompiledVisualActionFrame } from './visual-action.js';

export interface VisualActionPlayerOptions<State> {
  loadBytes: AudioPlayerOptions['loadBytes'];
  renderFrame: (frame: CompiledVisualActionFrame<State>, position: { cycle: number; positionMs: number }) => void;
  onAudioError?: (error: Error, cue: { assetId: string; channel: string }) => void;
  onStop?: () => void;
  framePlayerOptions?: Omit<FramePlayerOptions, 'onFrame' | 'onStop'>;
  audioPlayerOptions?: Omit<AudioPlayerOptions, 'loadBytes' | 'onError' | 'onStatus'>;
}

/** Plays a compiled, explicit attack/spell visual timeline on one clock. */
export function createVisualActionPlayer<State>(timeline: ReturnType<typeof import('./visual-action.js').compileVisualActionTimeline<State>>,
  options: VisualActionPlayerOptions<State>) {
  if (!timeline || typeof options?.loadBytes !== 'function' || typeof options.renderFrame !== 'function') {
    throw new TypeError('Visual action player requires a compiled timeline, verified asset loader, and frame renderer');
  }
  const lifetime = createPlaybackLifetime();
  type CueEvent = { frameIndex: number; channel: string; assetId: string; player: ReturnType<typeof createAudioCuePlayer> };
  let cueEvents: CueEvent[] = [];
  let activeChannels = new Map<string, CueEvent>();
  let preparing: Promise<boolean> | undefined;
  let disposed = false;
  let silenceNextFrame = false;
  let player: ReturnType<typeof createFramePlayer>;

  const pauseAudio = () => { for (const event of activeChannels.values()) event.player.pause(); };
  const stopAudio = () => {
    for (const event of cueEvents) event.player.stop();
    activeChannels.clear();
  };
  const onFrame: FramePlayerOptions['onFrame'] = (index, position) => {
    const frame = timeline.frameAt(index);
    options.renderFrame(frame, position);
    if (silenceNextFrame) { silenceNextFrame = false; return; }
    for (const cue of frame.cues) {
      const event = cueEvents.find(item => item.frameIndex === index && item.channel === cue.channel && item.assetId === cue.assetId);
      if (!event) continue;
      const previous = activeChannels.get(cue.channel);
      if (previous && previous !== event) previous.player.stop();
      activeChannels.set(cue.channel, event);
      void event.player.frame(index, position.cycle, position.positionMs, timeline.frameDurationMs, player.speed);
    }
  };
  player = createFramePlayer({ ...options.framePlayerOptions, onFrame, onStop: () => { stopAudio(); options.onStop?.(); } });

  async function prepare(): Promise<boolean> {
    if (disposed) throw new Error('Visual action player has been disposed');
    if (preparing) return preparing;
    const run = lifetime.begin();
    cueEvents = [];
    activeChannels.clear();
    const events = timeline.frames.flatMap(frame => frame.cues.map(cue => ({ ...cue })));
    const created = events.map(cue => {
      const cuePlayer = createAudioCuePlayer({ loadBytes: options.loadBytes,
        ...options.audioPlayerOptions,
        onError: error => options.onAudioError?.(error, { assetId: cue.assetId, channel: cue.channel }),
      });
      const event = { frameIndex: cue.frameIndex, channel: cue.channel, assetId: cue.assetId, player: cuePlayer };
      cueEvents.push(event);
      lifetime.register(run.token, () => cuePlayer.dispose());
      return cuePlayer.load({ assetId: cue.assetId, mimeType: cue.mimeType, cueFrames: [cue.frameIndex] }).catch(error => {
        options.onAudioError?.(error instanceof Error ? error : new Error(String(error)), { assetId: cue.assetId, channel: cue.channel });
        return false;
      });
    });
    preparing = Promise.allSettled(created).then(results => {
      if (!lifetime.isCurrent(run.token)) return false;
      return results.every(result => result.status === 'fulfilled' && result.value);
    }).finally(() => { preparing = undefined; });
    return preparing;
  }

  return {
    prepare,
    async start(loop = false): Promise<boolean> {
      if (disposed) throw new Error('Visual action player has been disposed');
      if (player.active) player.stop(); else stopAudio();
      const audioReady = await prepare();
      if (disposed) throw new Error('Visual action player has been disposed');
      activeChannels.clear();
      player.start(timeline.frameCount, timeline.frameDurationMs, loop);
      return audioReady;
    },
    pause() { player.pause(); pauseAudio(); },
    resume() {
      player.resume();
      for (const event of activeChannels.values()) void event.player.resume(player.positionMs, player.speed);
    },
    step() {
      if (!player.active) return;
      pauseAudio(); silenceNextFrame = true; player.step(); pauseAudio();
    },
    setSpeed(speed: number) {
      player.setSpeed(speed);
      for (const event of activeChannels.values()) event.player.setSpeed(speed);
    },
    stop() { player.stop(); stopAudio(); },
    dispose() { if (disposed) return; disposed = true; player.dispose(); lifetime.dispose(); cueEvents = []; activeChannels.clear(); },
    get active() { return player.active; },
    get playing() { return player.playing; },
    get positionMs() { return player.positionMs; },
    get speed() { return player.speed; },
  };
}
