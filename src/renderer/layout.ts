export interface Box { x: number; y: number; w: number; h: number }

export function inside(px: number, py: number, b: Box): boolean {
  return px >= b.x && px < b.x + b.w && py >= b.y && py < b.y + b.h;
}

// True when two boxes have the same position and size. The renderer reports the card only when this is false.
export function sameBox(a: Box, b: Box): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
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
// PET_BOX is the card's footprint (minimum width, with project line) and anchors window placement.
export const WINDOW_W = 560;
export const WINDOW_H = 260;
export const PET_BOX: Box = { x: 4, y: 160, w: 404, h: 96 };

// The "N sessions" badge is shown only while the pet is hovered, together with the bubble.
export function shouldShowBadge(sessionCount: number, hovered: boolean): boolean {
  return hovered && sessionCount >= 2;
}

// One solid rounded card: mascot on the left, text on the right.
export const CARD_X = 4;
export const CARD_PAD_X = 12;
export const CARD_PAD_Y = 8;
export const MASCOT_W = 116;   // fixed mascot area, same in every mood
export const MASCOT_H = 60;
export const MASCOT_GAP = 8;
export const MASCOT_OX = 6;    // mascot unit 0 sits this far right of the area's left edge
export const MASCOT_SCALE = 60 / 110;   // fixed pixel scale for the mascot body in every mood
export const CARD_MIN_W = CARD_PAD_X + MASCOT_W + MASCOT_GAP + 256 + CARD_PAD_X;
export const CARD_BOTTOM = WINDOW_H - 6;
const PROJECT_H = 15;
const TITLE_H = 22;
const BARS_H = 2 * 17 + 4;

export interface CardGeometry { card: Box; mascot: Box; textX: number; textY: number; textMaxW: number }

export function cardGeometry(contentW: number, hasProject: boolean): CardGeometry {
  const h = CARD_PAD_Y * 2 + (hasProject ? PROJECT_H : 0) + TITLE_H + BARS_H;
  const maxW = WINDOW_W - 8 - CARD_X;
  const lead = CARD_PAD_X + MASCOT_W + MASCOT_GAP;
  const w = Math.min(maxW, Math.max(CARD_MIN_W, Math.ceil(contentW) + lead + CARD_PAD_X));
  const y = CARD_BOTTOM - h;
  const card: Box = { x: CARD_X, y, w, h };
  const mascot: Box = { x: CARD_X + CARD_PAD_X, y: y + (h - MASCOT_H) / 2, w: MASCOT_W, h: MASCOT_H };
  const textX = CARD_X + lead;
  return { card, mascot, textX, textY: y + CARD_PAD_Y, textMaxW: card.x + card.w - CARD_PAD_X - textX };
}
