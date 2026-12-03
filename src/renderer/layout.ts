export interface Box { x: number; y: number; w: number; h: number }

export function inside(px: number, py: number, b: Box): boolean {
  return px >= b.x && px < b.x + b.w && py >= b.y && py < b.y + b.h;
}

export function wrapText(measure: (s: string) => number, text: string, maxWidth: number, maxLines: number): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      let w = word;
      while (measure(w) > maxWidth && w.length > 1) {
        let cut = w.length - 1;
        while (cut > 1 && measure(w.slice(0, cut)) > maxWidth) cut--;
        if (line) { lines.push(line); line = ''; }
        lines.push(w.slice(0, cut));
        w = w.slice(cut);
      }
      const candidate = line ? `${line} ${w}` : w;
      if (measure(candidate) <= maxWidth) line = candidate;
      else { lines.push(line); line = w; }
    }
    lines.push(line);
  }
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1]}…`;
    return kept;
  }
  return lines;
}

// Window and pet geometry. Must equal WINDOW_SIZE and PET_RECT in src/main/settings.ts;
// tests/renderer/layout.test.ts enforces that. The renderer must not import settings.ts (it pulls in node:fs).
export const WINDOW_W = 560;
export const WINDOW_H = 260;
export const PET_BOX: Box = { x: 0, y: 200, w: 130, h: 60 };

// The "N sessions" badge is shown only while the pet is hovered, together with the bubble.
export function shouldShowBadge(sessionCount: number, hovered: boolean): boolean {
  return hovered && sessionCount >= 2;
}

// The status pill: solid rounded box right of the mascot. Content width is the widest text line, never below PILL_MIN_W.
export const PILL_X = 138;
export const PILL_PAD_X = 12;
export const PILL_PAD_Y = 8;
export const PILL_MIN_W = 280;
export const PILL_BOTTOM = WINDOW_H - 6;
const PROJECT_H = 15;
const TITLE_H = 22;
const BARS_H = 2 * 17 + 4;

export function pillGeometry(contentW: number, hasProject: boolean): Box {
  const h = PILL_PAD_Y * 2 + (hasProject ? PROJECT_H : 0) + TITLE_H + BARS_H;
  const maxW = WINDOW_W - 8 - PILL_X;
  const w = Math.min(maxW, Math.max(PILL_MIN_W, Math.ceil(contentW) + 2 * PILL_PAD_X));
  return { x: PILL_X, y: PILL_BOTTOM - h, w, h };
}
