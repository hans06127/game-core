export function createTimelineAudio(loader: { readBytes(path: string): Promise<Uint8Array> }, options?: Record<string, unknown>): {
  prepare(events: any[]): Promise<boolean>;
  cue(event: any, options?: { play?: boolean; speed?: number }): void;
  pause(): void;
  resume(speed?: number): void;
  setSpeed(speed: number): void;
  status(): Array<{ channel: string; path: string; playing: boolean; currentTime: number }>;
  stop(): void;
  dispose(): void;
};
