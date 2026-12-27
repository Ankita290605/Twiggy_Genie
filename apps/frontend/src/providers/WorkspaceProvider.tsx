import { createContext, useCallback, useContext, useRef, useState, type PropsWithChildren } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, cartFromEvents, previewFromEvents, queryKeys } from '../lib/api/client';
import { streamChat, type StreamPart } from '../lib/streaming/ui-stream';
import type { Cart, GenieAction, GenieEvent, Order, Preview } from '../lib/types';

export interface LiveTurn { userText: string; startedAt: string; assistantText: string; events: GenieEvent[]; busy: boolean; error: string | null; interrupted: boolean }
type WorkspaceContextValue = {
  activeId: string | null; setActiveId: (id: string | null) => void; ensureConversation: () => Promise<string>;
  liveTurn: LiveTurn | null; sendMessage: (message: string) => Promise<void>; stop: () => void;
  action: (action: GenieAction) => Promise<GenieEvent[]>; actionBusy: boolean;
  preview: Preview | null; previewStage: 'normal' | 'high_value'; setPreview: (preview: Preview | null) => void;
  placedOrder: Order | null; setPlacedOrder: (order: Order | null) => void;
  cartOpen: boolean; setCartOpen: (open: boolean) => void; menuId: string | null; setMenuId: (id: string | null) => void;
};
const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: PropsWithChildren) {
  const client = useQueryClient();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [liveTurn, setLiveTurn] = useState<LiveTurn | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewStage, setPreviewStage] = useState<'normal' | 'high_value'>('normal');
  const [placedOrder, setPlacedOrder] = useState<Order | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const busyRef = useRef(false);
  const idRef = useRef<string | null>(null);
  const selectionVersion = useRef(0);

  const selectConversation = useCallback((id: string | null) => { selectionVersion.current++; abortRef.current?.abort(); idRef.current = id; setActiveId(id); setLiveTurn(null); setPreview(null); setPlacedOrder(null); }, []);
  const ensureConversation = useCallback(async () => {
    if (idRef.current) return idRef.current;
    const startedAtVersion = selectionVersion.current;
    const created = await api.createConversation();
    if (selectionVersion.current === startedAtVersion && idRef.current === null) {
      idRef.current = created.conversation.id;
      setActiveId(created.conversation.id);
    }
    void client.invalidateQueries({ queryKey: queryKeys.conversations });
    return created.conversation.id;
  }, [client]);

  const applyEvent = useCallback((event: GenieEvent) => {
    if (event.kind === 'destination_updated') {
      setPreview(null);
      void client.invalidateQueries({ queryKey: queryKeys.cart });
    }
    if (event.kind === 'cart_updated' && event.data?.cart) {
      client.setQueryData<Cart>(queryKeys.cart, event.data.cart as Cart);
      setPreview(null);
    }
    if (event.kind === 'confirmation_required') {
      if (event.data?.preview) setPreview(event.data.preview as Preview);
      setPreviewStage(event.data?.stage === 'high_value' ? 'high_value' : 'normal');
    }
    if (event.kind === 'order_placed' && event.data?.order) {
      setPlacedOrder(event.data.order as Order);
      setPreview(null);
      void client.invalidateQueries({ queryKey: queryKeys.orders });
      void client.invalidateQueries({ queryKey: queryKeys.cart });
    }
    if (event.kind === 'order_updated') void client.invalidateQueries({ queryKey: queryKeys.orders });
  }, [client]);

  const sendMessage = useCallback(async (message: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    const controller = new AbortController();
    abortRef.current = controller;
    setLiveTurn({ userText: message, startedAt: new Date().toISOString(), assistantText: '', events: [], busy: true, error: null, interrupted: false });
    let id: string | null = null;
    let streamedError: string | null = null;
    try {
      id = await ensureConversation();
      if (controller.signal.aborted || idRef.current !== id) return;
      const onPart = (part: StreamPart) => {
        if (controller.signal.aborted || idRef.current !== id) return;
        if (part.type === 'text-delta' && typeof part.delta === 'string') setLiveTurn((turn) => turn ? { ...turn, assistantText: turn.assistantText + part.delta } : turn);
        if (part.type === 'data-genie' && part.data) {
          const event = part.data;
          if (event.kind === 'execution_error') streamedError = typeof event.data?.message === 'string' ? event.data.message : 'Genie could not complete this request.';
          applyEvent(event);
          setLiveTurn((turn) => turn ? { ...turn, events: [...turn.events, event] } : turn);
        }
      };
      await streamChat(id, message, onPart, controller.signal);
      await Promise.all([client.invalidateQueries({ queryKey: queryKeys.conversation(id) }), client.invalidateQueries({ queryKey: queryKeys.conversations })]);
      if (idRef.current === id) {
        if (streamedError) setLiveTurn((turn) => turn ? { ...turn, error: streamedError, busy: false } : turn);
        else setLiveTurn(null);
      }
    } catch (error) {
      const interrupted = controller.signal.aborted;
      if (idRef.current === id) setLiveTurn((turn) => turn ? { ...turn, busy: false, interrupted, error: interrupted ? 'Stopped. Checking the latest cart and order state; a completed action may still appear.' : error instanceof Error ? error.message : 'The connection was interrupted.' } : turn);
      await Promise.all([client.invalidateQueries({ queryKey: queryKeys.cart }), client.invalidateQueries({ queryKey: queryKeys.orders }), ...(id ? [client.invalidateQueries({ queryKey: queryKeys.conversation(id) })] : [])]);
    } finally { busyRef.current = false; abortRef.current = null; if (idRef.current === id) setLiveTurn((turn) => turn?.busy ? { ...turn, busy: false } : turn); }
  }, [applyEvent, client, ensureConversation]);
  const stop = useCallback(() => abortRef.current?.abort(), []);

  const action = useCallback(async (input: GenieAction) => {
    if (busyRef.current) throw new Error('Please wait for the current request to finish.');
    busyRef.current = true;
    setActionBusy(true);
    try {
      const id = await ensureConversation();
      const response = await api.action(id, input);
      response.events.forEach(applyEvent);
      if (input.type === 'cancel_checkout') setPreview(null);
      const cart = cartFromEvents(response.events);
      if (cart) client.setQueryData(queryKeys.cart, cart);
      const nextPreview = previewFromEvents(response.events);
      if (nextPreview) setPreview(nextPreview);
      if (input.type === 'preview' || input.type === 'cancel_checkout') void client.invalidateQueries({ queryKey: queryKeys.conversation(id) });
      return response.events;
    } catch (error) {
      // Reconcile uncertain writes with the server; never retry them automatically.
      await Promise.all([client.invalidateQueries({ queryKey: queryKeys.cart }), client.invalidateQueries({ queryKey: queryKeys.orders })]);
      throw error;
    } finally { busyRef.current = false; setActionBusy(false); }
  }, [applyEvent, client, ensureConversation]);

  return <WorkspaceContext.Provider value={{ activeId, setActiveId: selectConversation, ensureConversation, liveTurn, sendMessage, stop, action, actionBusy, preview, previewStage, setPreview, placedOrder, setPlacedOrder, cartOpen, setCartOpen, menuId, setMenuId }}>{children}</WorkspaceContext.Provider>;
}
export function useWorkspace() { const value = useContext(WorkspaceContext); if (!value) throw new Error('WorkspaceProvider missing'); return value; }
