import { ACCENT, PALETTES, type Theme } from '../shared/theme';
import type { MenuModel } from '../shared/menu';
import type { PetState } from '../shared/types';

const STATE_COLOR: Record<PetState, string> = { ready: '#9C9A92', working: '#6A9BCC', waiting: '#E0A030', done: '#788C5D' };
const STATE_NAME: Record<PetState, string> = { ready: 'Ready', working: 'Working', waiting: 'Needs you', done: 'Done' };

const panel = document.getElementById('panel') as HTMLElement;

function el(tag: string, cls: string, text?: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function clickRow(label: string, onClick: () => void, lead?: HTMLElement): HTMLElement {
  const r = el('div', 'row click');
  r.append(lead ?? el('span', 'check'), el('span', 'label', label));
  r.addEventListener('click', onClick);
  return r;
}

function applyTheme(theme: Theme): void {
  const p = PALETTES[theme];
  const s = document.documentElement.style;
  s.setProperty('--bg', p.bg);
  s.setProperty('--text', p.text);
  s.setProperty('--muted', p.muted);
  s.setProperty('--border', p.border);
  s.setProperty('--accent', ACCENT);
  s.setProperty('--hover', theme === 'dark' ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.05)');
}

function render(m: MenuModel): void {
  applyTheme(m.theme);
  panel.replaceChildren();
  if (m.sessions.length === 0) {
    const r = el('div', 'row disabled');
    r.append(el('span', 'check'), el('span', 'label', 'No Claude Code sessions'));
    panel.append(r);
  }
  for (const s of m.sessions) {
    const dot = el('span', s.active ? 'dot active' : 'dot');
    dot.style.background = STATE_COLOR[s.state];
    const r = clickRow('', () => window.menu.jump(s.id), dot);
    const label = r.querySelector('.label') as HTMLElement;
    label.textContent = [s.project, s.branch].filter(Boolean).join(' · ');
    label.append(el('span', 'muted', ` · ${STATE_NAME[s.state]}`));
    panel.append(r);
  }
  panel.append(el('div', 'sep'));
  panel.append(clickRow('AI summaries', () => window.menu.toggleSummaries(), el('span', 'check', m.summaries ? '✓' : '')));

  const themeRow = el('div', 'row');
  themeRow.append(el('span', 'check'), el('span', 'label', 'Theme'));
  const seg = el('span', 'seg');
  for (const t of ['light', 'dark'] as const) {
    const o = el('span', t === m.theme ? 'opt on' : 'opt', t === 'light' ? 'Light' : 'Dark');
    o.addEventListener('click', () => window.menu.setTheme(t));
    seg.append(o);
  }
  themeRow.append(seg);
  panel.append(themeRow);

  panel.append(el('div', 'sep'));
  panel.append(clickRow('Hide for 1 hour', () => window.menu.hide()));
  panel.append(clickRow('Quit Claude Pet', () => window.menu.quit()));
}

window.menu.onModel(render);
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.menu.close(); });
window.addEventListener('contextmenu', (e) => e.preventDefault());
