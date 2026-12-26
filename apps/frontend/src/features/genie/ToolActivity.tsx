import { Check, LoaderCircle, Search, ShoppingBag, ListChecks, AlertCircle } from 'lucide-react';
import type { GenieEvent } from '../../lib/types';

const label: Record<string, string> = {
  search_restaurants: 'Searching restaurants', get_menu: 'Checking menu options', add_to_cart: 'Updating your cart',
  view_cart: 'Checking your cart', update_cart_item: 'Updating quantity', remove_from_cart: 'Removing an item',
  clear_cart: 'Clearing your cart', preview_order: 'Preparing order preview', place_order: 'Placing your order',
  track_order: 'Tracking your order', cancel_order: 'Cancelling your order', get_preferences: 'Checking your preferences',
};
export function ToolActivity({ events }: { events: Array<GenieEvent | { kind: string; tool: string; toolCallId: string; code?: string; durationMs?: number }> }) {
  const calls = new Map<string, { tool: string; state: string; durationMs?: number; code?: string }>();
  for (const event of events) {
    if (!event.tool || !event.toolCallId || !['tool_start', 'tool_result', 'tool_failure'].includes(event.kind)) continue;
    const durationMs = 'durationMs' in event ? event.durationMs : 'data' in event ? event.data?.durationMs : undefined;
    calls.set(event.toolCallId, { tool: event.tool, state: event.kind, durationMs: typeof durationMs === 'number' ? durationMs : undefined, code: event.code });
  }
  if (!calls.size) return null;
  const latest = [...calls.values()].at(-1)!;
  return <details className="my-3 rounded-xl border border-line bg-surface px-3 py-2 text-xs"><summary className="flex cursor-pointer items-center gap-2 text-muted"><ListChecks size={15} className="text-action" /> <span className="flex-1">{label[latest.tool] ?? latest.tool} · {calls.size} {calls.size === 1 ? 'step' : 'steps'}</span>{latest.state === 'tool_start' && <LoaderCircle size={13} className="animate-spin text-action" />}</summary><ul className="mt-3 space-y-2 border-t border-line pt-3">{[...calls].map(([id, call]) => <li className="flex items-center gap-2" key={id}>{call.state === 'tool_failure' ? <AlertCircle size={14} className="text-error" /> : call.state === 'tool_start' ? <LoaderCircle size={14} className="animate-spin text-action" /> : call.tool.includes('cart') ? <ShoppingBag size={14} className="text-success" /> : call.tool.includes('search') ? <Search size={14} className="text-success" /> : <Check size={14} className="text-success" />}<span className="flex-1">{label[call.tool] ?? call.tool}</span><span className="font-mono text-[10px] text-muted">{call.tool}</span>{call.durationMs !== undefined && <span className="text-muted">{(call.durationMs / 1000).toFixed(1)}s</span>}</li>)}</ul></details>;
}
