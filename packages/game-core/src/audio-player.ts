export interface AudioCue {
  assetId: string;
  mimeType: string;
  cueFrames: number[];
  loop?: boolean;
}

export interface AudioMediaAdapter {
  src: string;
  currentTime: number;
  duration: number;
  playbackRate: number;
  loop: boolean;
  paused: boolean;
  ended: boolean;
  play(): Promise<void> | void;
  pause(): void;
  addEventListener(type: 'error', listener: () => void): void;
}

export interface AudioPlayerOptions {
  loadBytes: (assetId: string) => Promise<Uint8Array>;
  createMedia?: () => AudioMediaAdapter;
  createObjectUrl?: (bytes: Uint8Array, mimeType: string) => { url: string; revoke: () => void };
  onError?: (error: Error) => void;
  onStatus?: (status: { assetId: string; state: 'ready' | 'playing' | 'paused' | 'stopped' | 'error' }) => void;
}

export function createAudioCuePlayer({ loadBytes, createMedia = () => new Audio(),
  createObjectUrl = (bytes, mimeType) => {
    const url = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
    return { url, revoke: () => URL.revokeObjectURL(url) };
  }, onError = () => {}, onStatus = () => {} }: AudioPlayerOptions) {
  if (typeof loadBytes !== 'function' || typeof createMedia !== 'function' || typeof createObjectUrl !== 'function') {
    throw new TypeError('Audio cue player requires an asset loader and media adapters');
  }
  let generation = 0;
  let media: AudioMediaAdapter | null = null;
  let objectUrl: { url: string; revoke: () => void } | null = null;
  let cue: AudioCue | null = null;
  let lastFrame = -1;
  let lastCycle = -1;
  let cueTimeMs: number | null = null;
  let enabled = true;
  let wantsPlayback = false;

  const pause = () => {
    wantsPlayback = false;
    media?.pause();
    if (cue) onStatus({ assetId: cue.assetId, state: 'paused' });
  };
  const stop = () => {
    pause();
    if (media) { try { media.currentTime = 0; } catch { /* Media may not have metadata yet. */ } }
    lastFrame = -1; lastCycle = -1; cueTimeMs = null;
    if (cue) onStatus({ assetId: cue.assetId, state: 'stopped' });
  };
  const dispose = () => {
    generation++;
    stop();
    objectUrl?.revoke();
    objectUrl = null; media = null; cue = null;
  };

  async function playFrom(positionMs: number, speed: number) {
    if (!enabled || !media || cueTimeMs === null) return;
    if (!Number.isFinite(positionMs) || positionMs < 0 || !Number.isFinite(speed) || speed <= 0) throw new RangeError('Audio timeline position or speed is invalid');
    const seconds = Math.max(0, positionMs - cueTimeMs) / 1000;
    if (Number.isFinite(media.duration) && seconds >= media.duration) return;
    try { media.currentTime = seconds; media.playbackRate = speed; }
    catch (error) { onError(error instanceof Error ? error : new Error(String(error))); return; }
    const token = generation;
    const current = media;
    wantsPlayback = true;
    try {
      await current.play();
      if (token !== generation || current !== media || !enabled || !wantsPlayback) current.pause();
      else if (cue) onStatus({ assetId: cue.assetId, state: 'playing' });
    } catch (error) {
      if (token === generation && current === media && enabled && wantsPlayback) onError(error instanceof Error ? error : new Error(String(error)));
    }
  }

  return {
    async load(next: AudioCue): Promise<boolean> {
      dispose();
      const token = generation;
      if (!next || typeof next.assetId !== 'string' || !next.assetId || typeof next.mimeType !== 'string'
        || !/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(next.mimeType)
        || !Array.isArray(next.cueFrames) || next.cueFrames.length === 0
        || next.cueFrames.some((value, index) => {
          const previous = next.cueFrames[index - 1];
          return !Number.isSafeInteger(value) || value < 0 || (index > 0 && (previous === undefined || value <= previous));
        })) {
        throw new TypeError('Audio cue requires an asset ID, media type, and strictly increasing non-negative cue frames');
      }
      const bytes = await loadBytes(next.assetId);
      if (token !== generation) return false;
      if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) throw new TypeError(`Audio asset ${next.assetId} has no verified bytes`);
      cue = { ...next, cueFrames: [...next.cueFrames] };
      objectUrl = createObjectUrl(bytes, cue.mimeType);
      media = createMedia();
      media.src = objectUrl.url;
      media.loop = next.loop === true;
      media.addEventListener('error', () => {
        if (token === generation && cue) {
          const error = new Error(`Audio asset ${cue.assetId} could not be decoded`);
          onError(error); onStatus({ assetId: cue.assetId, state: 'error' });
        }
      });
      onStatus({ assetId: cue.assetId, state: 'ready' });
      return true;
    },
    async frame(frameIndex: number, cycle: number, positionMs: number, frameDurationMs: number, speed = 1): Promise<void> {
      if (!cue || !media) return;
      if (![frameIndex, cycle].every(Number.isSafeInteger) || frameIndex < 0 || cycle < 0
        || !Number.isFinite(frameDurationMs) || frameDurationMs <= 0) throw new RangeError('Audio cue frame timing is invalid');
      if (cycle !== lastCycle) { lastFrame = -1; cueTimeMs = null; }
      const due = cue.cueFrames.filter(frame => frame > lastFrame && frame <= frameIndex);
      lastFrame = frameIndex; lastCycle = cycle;
      if (due.length) {
        cueTimeMs = due.at(-1)! * frameDurationMs;
        await playFrom(positionMs, speed);
      }
    },
    setEnabled(value: boolean) { enabled = Boolean(value); if (!enabled) pause(); },
    pause,
    async resume(positionMs: number, speed = 1) { await playFrom(positionMs, speed); },
    setSpeed(speed: number) {
      if (!Number.isFinite(speed) || speed <= 0) throw new RangeError('Audio speed must be positive and finite');
      if (media) media.playbackRate = speed;
    },
    stop,
    dispose,
    get ready() { return media !== null; },
    get playing() { return wantsPlayback && media !== null && !media.paused; },
  };
}
