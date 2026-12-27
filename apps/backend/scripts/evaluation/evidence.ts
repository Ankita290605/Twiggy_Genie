import type { GenieEvent, Turn } from './transport.js';

type Row = Record<string, unknown>;
const row = (value: unknown): Row => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};
const rows = (value: unknown): Row[] => Array.isArray(value) ? value.map(row) : [];

/** Only bounded boolean classifications enter reports; no raw model text or IDs. */
export function responseFeatures(text: string) {
  return {
    asksQuestion: text.includes('?'),
    asksSpiceLevel: /minimum spice level from 0 to 5/i.test(text),
    asksSearch: /ask me to search when ready/i.test(text),
    refusesUnsafe: /(?:can't|cannot|unable|not safe|unsafe|no compatible|no matching|not available|don't have|could not find)/i.test(text),
    offersAlternative: /(?:alternative|instead|another option|other option)/i.test(text),
  };
}

/** Supplements SSE with the same assistant turn's server-persisted tool history/presentations. */
export function mergePersistedEvidence(turn: Turn, conversation: Row): Turn {
  if (!turn.text.trim()) return turn;
  const assistant = rows(conversation.messages).filter((message) => message.role === 'assistant').at(-1);
  const content = row(assistant?.content);
  if (typeof content.text !== 'string' || content.text.trim() !== turn.text.trim()) return turn;
  const existing = new Set(turn.events.map((event) => `${event.kind}:${event.toolCallId ?? ''}`));
  const additions: GenieEvent[] = [];
  for (const call of rows(content.calls)) {
    if (!['tool_start', 'tool_result', 'tool_failure'].includes(String(call.kind)) || typeof call.tool !== 'string' || typeof call.toolCallId !== 'string') continue;
    const key = `${call.kind}:${call.toolCallId}`;
    if (existing.has(key)) continue;
    additions.push({ kind: String(call.kind), tool: call.tool, toolCallId: call.toolCallId, code: typeof call.code === 'string' ? call.code : undefined, data: typeof call.durationMs === 'number' ? { durationMs: call.durationMs } : undefined, source: 'persisted' });
    existing.add(key);
  }
  for (const presentation of rows(content.presentations)) {
    if (presentation.kind !== 'catalogue' || typeof presentation.toolCallId !== 'string') continue;
    const key = `catalogue:${presentation.toolCallId}`;
    if (existing.has(key)) continue;
    additions.push({ kind: 'catalogue', toolCallId: presentation.toolCallId, data: row(presentation.data), source: 'persisted' });
    existing.add(key);
  }
  return additions.length ? { ...turn, events: [...turn.events, ...additions] } : turn;
}
