// Truncation that never splits a character: cut by code points, not UTF-16 units.
export function truncateText(text: string, max: number): string {
  const cps = Array.from(text);
  return cps.length > max ? cps.slice(0, Math.max(0, max - 1)).join('') + '\u2026' : text;
}

// Longest prefix (by code points) that fits `maxW` once '…' is appended.
export function fitToWidth(measure: (s: string) => number, text: string, maxW: number): string {
  if (measure(text) <= maxW) return text;
  const cps = Array.from(text);
  let lo = 0;
  let hi = cps.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(cps.slice(0, mid).join('') + '\u2026') <= maxW) lo = mid; else hi = mid - 1;
  }
  return cps.slice(0, lo).join('') + '\u2026';
}
