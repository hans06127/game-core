const passedRecordIds = new Set([
  'R_01.eex:0:0:world:289', 'R_03.eex:2:0:world:3668', 'R_43.eex:0:0:world:83',
  'R_43.eex:2:0:world:2112', 'R_58.eex:1:0:world:3138', 'R_01.eex:3:0:world:12094',
  'R_01.eex:5:0:world:19250', 'R_04.eex:6:0:world:11872', 'R_04.eex:8:0:world:18051',
  'R_05.eex:1:0:world:2104', 'R_40.eex:1:0:world:1367', 'R_41.eex:0:0:world:83',
  'R_38.eex:4:0:world:8333', 'R_09.eex:4:0:world:8697', 'R_05.eex:3:0:world:5796',
  'R_18.eex:6:0:world:16271', 'R_56.eex:1:0:world:2253',
]);

export function isWorldManualReviewPassed(recordId) {
  return passedRecordIds.has(recordId);
}

// Match the original Preview's confirmed playlist plus the 93 T-029 bounded
// partial clips. The diagnostic clips remain partial and preserve their stop
// boundaries; they are never promoted to source-confirmed records.
const userAcceptedBoundaryMusicCarryIds = new Set(['R_43.eex:2:0:world:2112']);

function withWorldReviewHold(clip) {
  if (!clip?.playbackEligible || !Array.isArray(clip.events)) return clip;
  const lastCaptionIndex = clip.events.findLastIndex(event => event.kind === 'caption');
  if (lastCaptionIndex < 0) return clip;
  const finalCaption = clip.events[lastCaptionIndex];
  const afterCaption = clip.events.slice(lastCaptionIndex + 1);
  const fadeIndex = afterCaption.findIndex(event => event.kind === 'fade-out');
  if (!Number.isSafeInteger(finalCaption.offset) || fadeIndex < 0) return clip;
  const beforeFade = afterCaption.slice(0, fadeIndex);
  if (beforeFade.some(event => event.kind !== 'delay'
    || !Number.isSafeInteger(event.durationMs) || event.durationMs < 0 || event.durationMs % 50)) return clip;
  const sourcePostCaptionDelayMs = beforeFade.reduce((sum, event) => sum + event.durationMs, 0);
  return { ...clip, previewFinalCaptionHold: {
    captionOffset: finalCaption.offset,
    durationMs: 5000,
    sourcePostCaptionDelayMs,
    status: 'USER_REQUESTED_REVIEW_ONLY',
    stopMusicAtBoundary: clip.stop?.reason === 'NEXT_SCENE_BOUNDARY'
      && clip.events.at(-1)?.kind === 'fade-out'
      && !userAcceptedBoundaryMusicCarryIds.has(clip.recordId),
  } };
}

export function buildWorldPreviewClips(data, diagnostics) {
  if (data?.schemaVersion !== 1 || !Array.isArray(data.clips) || !Array.isArray(data.records)
    || data.playableCount !== data.clips.length || diagnostics?.schemaVersion !== 1
    || !Array.isArray(diagnostics.rows) || diagnostics.counts?.candidates !== diagnostics.rows.length) {
    throw new Error('大地圖片段目錄不符');
  }
  const records = new Map(data.records.map(row => [row?.id, row]));
  const diagnosticRows = new Map(diagnostics.rows.map(row => [row?.id, row]));
  if (records.has(undefined) || diagnosticRows.has(undefined)
    || records.size !== data.records.length || diagnosticRows.size !== diagnostics.rows.length
    || records.size !== diagnosticRows.size || [...records.keys()].some(id => !diagnosticRows.has(id))) {
    throw new Error('大地圖候選清冊含缺少、重複或不一致 ID');
  }
  const confirmedClips = data.clips.filter(clip => clip.playbackEligible === true
    && records.get(clip.recordId)?.playbackEligible === true
    && records.get(clip.recordId)?.timelineClipId === clip.id);
  if (!confirmedClips.length || confirmedClips.length !== data.clips.length
    || new Set(confirmedClips.map(clip => clip.recordId)).size !== confirmedClips.length
    || diagnostics.counts.confirmedPlayableClips !== confirmedClips.length) {
    throw new Error('沒有可核對的已確認大地圖片段');
  }
  const candidateRows = diagnostics.rows.filter(row => row.previewPlan?.clip);
  const candidatePreviews = candidateRows.map(row => {
    const clip = row.previewPlan.clip;
    if (!records.has(row.id) || clip.recordId !== row.id || clip.playbackEligible !== true
      || clip.previewStatus !== 'PARTIAL' || !Array.isArray(clip.events) || clip.events.length === 0
      || !Number.isInteger(clip.stop?.offset) || typeof clip.previewNote !== 'string' || !clip.previewNote.trim()) {
      throw new Error(`大地圖預覽資料不完整：${row.id}`);
    }
    return clip;
  });
  if (diagnostics.counts.previewPlans?.partial !== candidatePreviews.length
    || diagnostics.counts.previewPlans?.usesExistingClip !== confirmedClips.length) {
    throw new Error('大地圖有界預覽分類數量不符');
  }
  const clips = [...confirmedClips, ...candidatePreviews].map(withWorldReviewHold);
  if (new Set(clips.map(clip => clip.id)).size !== clips.length
    || new Set(clips.map(clip => clip.recordId)).size !== clips.length) {
    throw new Error('大地圖播放清單含重複片段');
  }
  return { clips, confirmedCount: confirmedClips.length, partialCount: candidatePreviews.length,
    candidateCount: diagnostics.counts.candidates };
}
