import { apiUrl } from './base';

export function watchOrderStatus(id: string, onStatus: () => void, onFailure: () => void): (() => void) | null {
  if (typeof EventSource === 'undefined') return null;
  const source = new EventSource(apiUrl(`/orders/${encodeURIComponent(id)}/events`), { withCredentials: true });
  source.addEventListener('status', onStatus);
  source.onerror = onFailure;
  return () => { source.removeEventListener('status', onStatus); source.close(); };
}
