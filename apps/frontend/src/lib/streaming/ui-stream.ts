import { ApiError } from '../api/client';
import { apiUrl } from '../api/base';
import type { GenieEvent } from '../types';

export interface StreamPart { type: string; id?: string; delta?: string; data?: GenieEvent; [key: string]: unknown }

/** Parses the AI SDK UI message SSE framing, including chunks split across reads. */
export function createUiStreamParser(onPart: (part: StreamPart) => void) {
  let buffer = '';
  const consume = (block: string) => {
    const data = block.split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trimStart()).join('\n');
    if (!data || data === '[DONE]') return;
    try { onPart(JSON.parse(data) as StreamPart); } catch { /* Ignore malformed transport fragments. */ }
  };
  return {
    push(chunk: string) {
      buffer += chunk;
      buffer = buffer.replace(/\r\n/g, '\n');
      let end = buffer.indexOf('\n\n');
      while (end >= 0) { consume(buffer.slice(0, end)); buffer = buffer.slice(end + 2); end = buffer.indexOf('\n\n'); }
    },
    finish() { if (buffer.trim()) consume(buffer); buffer = ''; },
  };
}

export async function streamChat(conversationId: string, message: string, onPart: (part: StreamPart) => void, signal: AbortSignal): Promise<void> {
  const response = await fetch(apiUrl(`/genie/conversations/${encodeURIComponent(conversationId)}/chat`), {
    method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message }), signal,
  });
  if (!response.ok || !response.body) {
    const payload = await response.json().catch(() => null);
    if (response.status === 401) window.dispatchEvent(new Event('twiggy:session-expired'));
    throw new ApiError(response.status, payload?.error?.code ?? 'STREAM_UNAVAILABLE', payload?.error?.message ?? 'The connection could not be opened.');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parser = createUiStreamParser(onPart);
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      parser.push(decoder.decode(value, { stream: true }));
    }
    parser.push(decoder.decode());
    parser.finish();
  } finally { reader.releaseLock(); }
}
