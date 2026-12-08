export interface FramePlaybackPosition {
  cycle: number;
  positionMs: number;
}

export interface FramePlayerOptions {
  onFrame: (frameIndex: number, position: FramePlaybackPosition) => void;
  onStop?: () => void;
  request?: (callback: FrameRequestCallback) => number;
  cancel?: (handle: number) => void;
  now?: () => number;
  speeds?: number[];
}

export function createFramePlayer({ onFrame, onStop = () => {}, request = requestAnimationFrame,
  cancel = cancelAnimationFrame, now = () => performance.now(), speeds = [0.25, 0.5, 1, 2] }: FramePlayerOptions) {
  if (typeof onFrame !== 'function' || typeof request !== 'function' || typeof cancel !== 'function' || typeof now !== 'function') {
    throw new TypeError('Frame player requires callbacks and a clock scheduler');
  }
  if (!speeds.length || speeds.some(speed => !Number.isFinite(speed) || speed <= 0)) throw new TypeError('Frame speeds must be positive finite values');
  let handle: number | null = null;
  let frames = 0;
  let index = 0;
  let duration = 100;
  let elapsed = 0;
  let last = 0;
  let speed = 1;
  let playing = false;
  let loop = false;
  let cycle = 0;
  let disposed = false;

  const clear = () => { if (handle !== null) cancel(handle); handle = null; };
  const finish = () => { clear(); playing = false; frames = 0; elapsed = 0; index = 0; cycle = 0; onStop(); };
  const position = () => index * duration + elapsed;
  const tick: FrameRequestCallback = time => {
    handle = null;
    if (!playing || disposed) return;
    elapsed += Math.max(0, time - last) * speed;
    last = time;
    const steps = Math.floor(elapsed / duration);
    if (steps > 0) {
      elapsed %= duration;
      if (!loop && index + steps >= frames) { finish(); return; }
      cycle += Math.floor((index + steps) / frames);
      index = (index + steps) % frames;
      onFrame(index, { cycle, positionMs: position() });
    }
    if (playing && !disposed) handle = request(tick);
  };

  const api = {
    start(count: number, frameDurationMs: number, repeat = false) {
      if (disposed) throw new Error('Frame player has been disposed');
      if (!Number.isSafeInteger(count) || count <= 0 || count > 100_000 || !Number.isFinite(frameDurationMs) || frameDurationMs <= 0 || frameDurationMs > 60_000) {
        throw new RangeError('Frame count or duration is outside the supported range');
      }
      clear();
      frames = count; duration = frameDurationMs; loop = repeat; index = 0; elapsed = 0; cycle = 0; playing = true; last = now();
      onFrame(index, { cycle, positionMs: 0 });
      handle = request(tick);
    },
    stop: finish,
    pause() {
      if (!playing) return;
      elapsed += Math.max(0, now() - last) * speed;
      playing = false;
      clear();
    },
    resume() {
      if (disposed || playing || frames === 0) return;
      playing = true; last = now(); handle = request(tick);
    },
    step() {
      if (disposed || frames === 0) return;
      api.pause(); elapsed = 0;
      if (index + 1 === frames && !loop) { finish(); return; }
      cycle += Math.floor((index + 1) / frames);
      index = (index + 1) % frames;
      onFrame(index, { cycle, positionMs: position() });
    },
    setSpeed(value: number) {
      if (!speeds.includes(value)) throw new RangeError(`Unsupported frame speed: ${value}`);
      if (playing) { const time = now(); elapsed += Math.max(0, time - last) * speed; last = time; }
      speed = value;
    },
    seek(positionMs: number) {
      if (!Number.isFinite(positionMs) || positionMs < 0 || frames === 0) throw new RangeError('Seek position is invalid or no animation is active');
      const total = frames * duration;
      if (!loop && positionMs >= total) { finish(); return; }
      cycle = Math.floor(positionMs / total);
      const withinCycle = positionMs % total;
      index = Math.floor(withinCycle / duration);
      elapsed = withinCycle % duration;
      if (playing) last = now();
      onFrame(index, { cycle, positionMs: position() });
    },
    dispose() { if (disposed) return; finish(); disposed = true; },
    get active() { return frames > 0; },
    get playing() { return playing; },
    get positionMs() { return position() + (playing ? Math.max(0, now() - last) * speed : 0); },
    get speed() { return speed; },
  };
  return api;
}
