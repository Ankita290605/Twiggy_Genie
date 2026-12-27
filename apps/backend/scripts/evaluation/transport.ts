export interface GenieEvent { kind: string; tool?: string; toolCallId?: string; code?: string; data?: Record<string, unknown>; source?: 'persisted' }
export interface Turn { text: string; events: GenieEvent[]; latencyMs: number; complete: boolean }

export class EvaluationHttpError extends Error {
  constructor(readonly status: number, readonly code: string) { super(`HTTP ${status}: ${code}`); }
}

function safeCode(value: unknown): string {
  return typeof value === 'string' && /^[A-Z][A-Z0-9_]{1,60}$/.test(value) ? value : 'REQUEST_FAILED';
}

export class EvaluationClient {
  constructor(readonly baseUrl: string, readonly timeoutMs: number, readonly token?: string) {}

  authenticated(token: string): EvaluationClient { return new EvaluationClient(this.baseUrl, this.timeoutMs, token); }

  async json<T = Record<string, unknown>>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await fetch(new URL(path, this.baseUrl), {
      method,
      headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(this.token ? { authorization: `Bearer ${this.token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({})) as { error?: { code?: string } };
      throw new EvaluationHttpError(response.status, safeCode(data.error?.code));
    }
    return response.json() as Promise<T>;
  }

  async chat(conversationId: string, message: string): Promise<Turn> {
    const start = performance.now();
    const response = await fetch(new URL(`/api/genie/conversations/${conversationId}/chat`, this.baseUrl), {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${this.token ?? ''}` },
      body: JSON.stringify({ message }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok || !response.body) {
      const data = await response.json().catch(() => ({})) as { error?: { code?: string } };
      throw new EvaluationHttpError(response.status, safeCode(data.error?.code));
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const events: GenieEvent[] = [];
    let text = '';
    let buffer = '';
    let complete = false;
    const parseLine = (line: string) => {
      if (!line.startsWith('data: ')) return;
      try {
        const data = JSON.parse(line.slice(6)) as { type?: string; delta?: string; data?: GenieEvent };
        if (data.type === 'text-delta' && typeof data.delta === 'string') text += data.delta;
        if (data.type === 'data-genie' && data.data && typeof data.data.kind === 'string') {
          events.push(data.data);
          if (data.data.kind === 'complete') complete = true;
        }
      } catch { /* Ignore a malformed SSE frame; missing completion fails validation. */ }
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index = buffer.indexOf('\n');
      while (index >= 0) {
        parseLine(buffer.slice(0, index).trimEnd());
        buffer = buffer.slice(index + 1);
        index = buffer.indexOf('\n');
      }
    }
    if (buffer) parseLine(buffer.trimEnd());
    return { text, events, latencyMs: Math.round(performance.now() - start), complete };
  }
}
