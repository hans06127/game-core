export type PlaybackToken = number;
export type PlaybackCleanup = () => void;
export type LatestPlaybackResult<T> = { status: 'CURRENT'; token: PlaybackToken; value: T } | { status: 'STALE'; token: PlaybackToken };

export interface PlaybackLifetimeOptions { onCleanupError?: (error: AggregateError) => void }

/** Owns async playback generations and cleanup hooks for selection/page lifetimes. */
export function createPlaybackLifetime({ onCleanupError = () => {} }: PlaybackLifetimeOptions = {}) {
  let generation = 0;
  let disposed = false;
  let controller: AbortController | undefined;
  const cleanups = new Set<PlaybackCleanup>();

  function runCleanups() {
    const errors: unknown[] = [];
    for (const cleanup of [...cleanups].reverse()) {
      cleanups.delete(cleanup);
      try { cleanup(); } catch (error) { errors.push(error); }
    }
    if (errors.length) onCleanupError(new AggregateError(errors, 'Playback cleanup failed'));
  }

  function cancel() {
    generation++;
    controller?.abort(); controller = undefined;
    runCleanups();
  }

  function isCurrent(token: PlaybackToken): boolean { return !disposed && token === generation && !controller?.signal.aborted; }

  return {
    begin(): { token: PlaybackToken; signal: AbortSignal } {
      if (disposed) throw new Error('Playback lifetime has been disposed');
      cancel();
      controller = new AbortController();
      return { token: generation, signal: controller.signal };
    },
    isCurrent,
    register(token: PlaybackToken, cleanup: PlaybackCleanup): () => void {
      if (typeof cleanup !== 'function') throw new TypeError('Playback cleanup must be a function');
      if (!isCurrent(token)) { cleanup(); return () => {}; }
      cleanups.add(cleanup);
      return () => cleanups.delete(cleanup);
    },
    async runLatest<T>(operation: (signal: AbortSignal, token: PlaybackToken) => Promise<T>): Promise<LatestPlaybackResult<T>> {
      const { token, signal } = this.begin();
      try {
        const value = await operation(signal, token);
        return isCurrent(token) ? { status: 'CURRENT', token, value } : { status: 'STALE', token };
      } catch (error) {
        if (!isCurrent(token)) return { status: 'STALE', token };
        throw error;
      }
    },
    cancel,
    dispose() { if (disposed) return; cancel(); disposed = true; },
    get generation() { return generation; },
    get disposed() { return disposed; },
  };
}
