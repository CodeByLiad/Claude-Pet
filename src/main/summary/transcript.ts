export interface LastTurn { prompt: string; tools: string[]; reply: string }

type Block = { type?: string; text?: string; name?: string };
type Entry = { type?: string; isMeta?: boolean; message?: { content?: string | Block[] } };

function userText(e: Entry): string | null {
  if (e.type !== 'user' || e.isMeta) return null;
  const c = e.message?.content;
  if (typeof c === 'string') return c.trim() || null;
  if (!Array.isArray(c) || c.some((b) => b.type === 'tool_result')) return null;
  const text = c.filter((b) => b.type === 'text').map((b) => b.text ?? '').join('\n').trim();
  return text || null;
}

export function parseLastTurn(jsonl: string): LastTurn | null {
  const entries: Entry[] = [];
  for (const l of jsonl.split(/\r?\n/)) {
    if (!l.trim()) continue;
    try { entries.push(JSON.parse(l) as Entry); } catch { /* skip */ }
  }
  let start = -1;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (userText(entries[i]) !== null) { start = i; break; }
  }
  if (start < 0) return null;
  const prompt = userText(entries[start]) ?? '';
  const tools: string[] = [];
  let reply = '';
  for (const e of entries.slice(start + 1)) {
    if (e.type !== 'assistant' || !Array.isArray(e.message?.content)) continue;
    for (const b of e.message!.content as Block[]) {
      if (b.type === 'tool_use' && b.name) tools.push(b.name);
    }
    const text = (e.message!.content as Block[]).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('\n').trim();
    if (text) reply = text;
  }
  return { prompt, tools, reply };
}

export function firstLine(text: string, max = 120): string {
  const line = text.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? '';
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

const INSTRUCTION = 'Summarise what the assistant did in this coding session turn, in one line of 12 words or less. '
  + 'Past tense, no preamble, no quotes. Reply with the line only.';

export function buildSummaryPrompt(turn: LastTurn, cap = 8000): string {
  const tools = turn.tools.length ? [...new Set(turn.tools)].join(', ') : 'none';
  const head = `${INSTRUCTION}\n\nTools used: ${tools}\n\n`;
  const room = Math.max(0, cap - head.length - 40);
  const promptPart = turn.prompt.slice(0, Math.floor(room / 3));
  const replyPart = turn.reply.slice(0, room - promptPart.length);
  return `${head}User asked:\n${promptPart}\n\nAssistant replied:\n${replyPart}`.slice(0, cap);
}

export function cleanSummary(out: string): string | null {
  let line = out.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? '';
  line = line.replace(/^summary:\s*/i, '').replace(/^["'`]+|["'`]+$/g, '').trim();
  if (!line) return null;
  return line.length > 100 ? `${line.slice(0, 99)}…` : line;
}
