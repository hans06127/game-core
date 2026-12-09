export function createWorldSession(clip: any, options?: { colorDepth?: string; portraitPalette?: string; textSpeed?: number; manualAdvance?: boolean }): any;
export function skipWorldCaption(state: any): boolean;
export function stepWorldSession(state: any): any;
export function advanceWorldSession(state: any): any[];
export function nativeDeadlineDelay(nowMs: number, ticks: number, quantumMs?: number): number;
export function remainingNativeWait(deadlineMs: number, nowMs: number): number;
