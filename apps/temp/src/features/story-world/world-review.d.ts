export function isWorldManualReviewPassed(recordId: string): boolean;
export function buildWorldPreviewClips(data: Record<string, any>, diagnostics: Record<string, any>): {
  clips: Record<string, any>[];
  confirmedCount: number;
  partialCount: number;
  candidateCount: number;
};
