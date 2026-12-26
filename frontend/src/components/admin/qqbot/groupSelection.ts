// Saved groups must stay selectable even when unchecked and absent from runtime discovery.
// The picker adds manual draft entries separately, without reordering these candidates.
export function groupCandidates(saved: readonly string[] = [], discovered: readonly string[] = []) {
  return [...new Set([...saved, ...discovered])]
}

export function parseGroupIds(text: string) {
  return [...new Set(text.split(/[\s,，]+/).filter(Boolean))]
}
