const storyActorArrowKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

/** Match the Preview's story-actors exclusion from the global battlefield arrow handler. */
export function isolateStoryActorArrow(event) {
  if (!storyActorArrowKeys.has(event.key)
    || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
    || /^(INPUT|SELECT|TEXTAREA)$/.test(event.target?.tagName ?? '')) return false;
  event.stopPropagation();
  return true;
}
