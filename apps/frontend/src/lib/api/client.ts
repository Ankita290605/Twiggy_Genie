import type { Cart, ConversationDetail, ConversationSummary, GenieAction, GenieEvent, MenuResult, Order, Preview, Profile, SearchResult, User } from '../types';
import { apiUrl } from './base';

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly details?: unknown) { super(message); }
}

export const queryKeys = {
  me: ['me'] as const,
  profile: ['profile'] as const,
  cart: ['cart'] as const,
  conversations: ['conversations'] as const,
  conversation: (id: string) => ['conversation', id] as const,
  restaurants: (params: string) => ['restaurants', params] as const,
  menu: (id: string, params: string) => ['menu', id, params] as const,
  orders: ['orders'] as const,
  order: (id: string) => ['order', id] as const,
};

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(apiUrl(path), { ...options, credentials: 'include', headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers } });
  const payload = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const error = payload?.error ?? payload;
    if (response.status === 401 && !path.startsWith('/auth/web/')) window.dispatchEvent(new Event('twiggy:session-expired'));
    throw new ApiError(response.status, error?.code ?? 'REQUEST_FAILED', error?.message ?? 'Something went wrong. Please try again.', error?.details);
  }
  return (payload?.success === true && payload.data !== undefined ? payload.data : payload) as T;
}

const body = (value: unknown) => JSON.stringify(value);
const params = (value: Record<string, string | number | boolean | undefined>) => new URLSearchParams(Object.entries(value).filter((entry): entry is [string, string | number | boolean] => entry[1] !== undefined).map(([key, item]) => [key, String(item)])).toString();

export const api = {
  me: () => request<{ user: User; profile: Profile }>('/auth/me'),
  login: (input: { email: string; password: string }) => request<{ user: User; profile: Profile }>('/auth/web/login', { method: 'POST', body: body(input) }),
  signup: (input: { name: string; email: string; password: string }) => request<{ user: User; profile: Profile }>('/auth/web/signup', { method: 'POST', body: body(input) }),
  logout: () => request<void>('/auth/web/logout', { method: 'POST' }),
  profile: () => request<{ profile: Profile }>('/profile'),
  updateProfile: (input: Partial<Profile>) => request<{ profile: Profile }>('/profile', { method: 'PATCH', body: body(input) }),
  cart: () => request<Cart>('/cart'),
  restaurants: (filters: Record<string, string | number | boolean | undefined>) => request<SearchResult>(`/restaurants?${params(filters)}`),
  menu: (id: string, filters: Record<string, string | number | boolean | undefined>) => request<MenuResult>(`/restaurants/${encodeURIComponent(id)}/menu?${params(filters)}`),
  conversations: () => request<{ items: ConversationSummary[] }>('/genie/conversations?limit=20'),
  conversation: (id: string) => request<{ conversation: ConversationDetail }>(`/genie/conversations/${encodeURIComponent(id)}`),
  createConversation: () => request<{ conversation: ConversationSummary }>('/genie/conversations', { method: 'POST', body: '{}' }),
  deleteConversation: (id: string) => request<void>(`/genie/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  action: (id: string, action: GenieAction) => request<{ events: GenieEvent[] }>(`/genie/conversations/${encodeURIComponent(id)}/actions`, { method: 'POST', body: body(action) }),
  orders: () => request<{ items: Order[] }>('/orders?limit=30'),
  order: (id: string) => request<Order>(`/orders/${encodeURIComponent(id)}`),
  cancelOrder: (id: string) => request<Order>(`/orders/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: '{}' }),
};

export function cartFromEvents(events: GenieEvent[]): Cart | null {
  const event = [...events].reverse().find((item) => item.kind === 'cart_updated');
  return event?.data?.cart as Cart | undefined ?? null;
}
export function previewFromEvents(events: GenieEvent[]): Preview | null {
  const event = [...events].reverse().find((item) => item.kind === 'confirmation_required' && item.data?.preview);
  return event?.data?.preview as Preview | undefined ?? null;
}
