import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, cartFromEvents, previewFromEvents, queryKeys, request } from '../src/lib/api/client';
import { watchOrderStatus } from '../src/lib/api/order-events';
import { createUiStreamParser } from '../src/lib/streaming/ui-stream';
import { storedTheme } from '../src/providers/ThemeProvider';
import { editorialImages, illustrativeFoodImage, illustrativeRestaurantImage } from '../src/lib/food-images';

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

describe('frontend API and stream integration', () => {
  it('uses category-specific, stable illustrative images and a neutral uncertain fallback', () => {
    expect(illustrativeFoodImage('Chole Bhature Combo')).toContain('chole-bhature');
    expect(illustrativeFoodImage('Vegetarian Pizza', 'veg')).toContain('pizza');
    expect(illustrativeFoodImage('Chicken Pizza', 'nonveg')).toBe(illustrativeFoodImage('Unknown speciality'));
    expect(illustrativeFoodImage('Unknown speciality')).toContain('Illustrative%20plate');
    expect(illustrativeFoodImage('Chole Bhature Combo')).not.toBe(editorialImages.hero);
    const a = illustrativeRestaurantImage({ id: 'R001', cuisine: 'North Indian' });
    const b = illustrativeRestaurantImage({ id: 'R002', cuisine: 'North Indian' });
    expect(a).not.toBe(b);
    expect(illustrativeRestaurantImage({ id: 'R001', cuisine: 'North Indian' })).toBe(a);
  });
  it('parses split AI SDK SSE frames and structured Genie events', () => {
    const parts: unknown[] = [];
    const parser = createUiStreamParser((part) => parts.push(part));
    parser.push('data: {"type":"text-delta","id":"a","delta":"Hel');
    parser.push('lo"}\n\ndata: {"type":"data-genie","data":{"kind":"tool_start","tool":"get_menu","toolCallId":"1"}}\r\n\r\n');
    parser.finish();
    expect(parts).toEqual([{ type: 'text-delta', id: 'a', delta: 'Hello' }, { type: 'data-genie', data: { kind: 'tool_start', tool: 'get_menu', toolCallId: '1' } }]);
  });
  it('uses a cookie session without storing a bearer and announces expiry', async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => { void _input; void _init; return new Response(JSON.stringify({ success: true, data: { user: { id: 'u1' } } }), { status: 200, headers: { 'Content-Type': 'application/json' } }); });
    vi.stubGlobal('fetch', fetcher);
    await request('/auth/me');
    expect(fetcher.mock.calls[0]?.[1]).toEqual(expect.objectContaining({ credentials: 'include' }));
    expect(JSON.stringify(fetcher.mock.calls[0])).not.toContain('Authorization');
    const expired = vi.fn(); window.addEventListener('twiggy:session-expired', expired, { once: true });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { code: 'TOKEN_EXPIRED', message: 'Session expired.' } }), { status: 401 })));
    await expect(request('/profile')).rejects.toMatchObject({ status: 401, code: 'TOKEN_EXPIRED' } satisfies Partial<ApiError>);
    expect(expired).toHaveBeenCalledOnce();
  });
  it('uses authoritative cart and preview events for cache updates', () => {
    const cart = { id: 'c1', items: [], totalAmount: '0.00' };
    const preview = { confirmationId: 'server-id', totalAmount: '90.00' };
    expect(cartFromEvents([{ kind: 'cart_updated', data: { cart } }])).toEqual(cart);
    expect(previewFromEvents([{ kind: 'confirmation_required', data: { stage: 'normal', preview } }])).toEqual(preview);
    expect(previewFromEvents([{ kind: 'confirmation_required', data: { stage: 'high_value' } }])).toBeNull();
    expect(queryKeys.cart).toEqual(['cart']);
  });
  it('closes an authenticated order stream and removes its listener', () => {
    const add = vi.fn(); const remove = vi.fn(); const close = vi.fn();
    const EventSourceMock = vi.fn(function (this: { addEventListener: typeof add; removeEventListener: typeof remove; close: typeof close; onerror: (() => void) | null }, url: string, options: { withCredentials: boolean }) {
      expect(url).toContain('/api/orders/order-1/events'); expect(options.withCredentials).toBe(true);
      this.addEventListener = add; this.removeEventListener = remove; this.close = close; this.onerror = null;
    });
    vi.stubGlobal('EventSource', EventSourceMock);
    const status = vi.fn(); const failure = vi.fn();
    const cleanup = watchOrderStatus('order-1', status, failure);
    expect(add).toHaveBeenCalledWith('status', status);
    cleanup?.();
    expect(remove).toHaveBeenCalledWith('status', status);
    expect(close).toHaveBeenCalledOnce();
  });
  it('restores the selected theme and defaults to light', () => {
    expect(storedTheme()).toBe('light');
    localStorage.setItem('twiggy-theme', 'dark'); expect(storedTheme()).toBe('dark');
    localStorage.setItem('twiggy-theme', 'system'); expect(storedTheme()).toBe('system');
    localStorage.setItem('twiggy-theme', 'invalid'); expect(storedTheme()).toBe('light');
  });
});
