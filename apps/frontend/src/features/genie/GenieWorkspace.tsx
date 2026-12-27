import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ArrowUp, CircleStop, Clock3, MessageCircle, ShoppingBag, Sparkles } from 'lucide-react';
import { api, queryKeys } from '../../lib/api/client';
import { useAuth } from '../../providers/AuthProvider';
import { useWorkspace } from '../../providers/WorkspaceProvider';
import { CatalogueCards } from '../restaurants/CatalogueCards';
import { ToolActivity } from './ToolActivity';
import { Welcome } from './Welcome';
import type { Dish, GenieEvent, Restaurant } from '../../lib/types';

function Markdown({ text }: { text: string }) {
  return <div className="message-markdown"><ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: ({ href, children }) => href?.startsWith('https://') ? <a href={href} target="_blank" rel="noreferrer noopener">{children}</a> : <span>{children}</span> }}>{text}</ReactMarkdown></div>;
}

function CatalogueParts({ events, historical = false }: { events: GenieEvent[]; historical?: boolean }) {
  const seen = new Set<string>();
  return <>{events.filter((event) => {
    if (event.kind !== 'catalogue' || !event.data || !event.toolCallId || seen.has(event.toolCallId)) return false;
    seen.add(event.toolCallId);
    return true;
  }).map((event) => <CatalogueCards key={event.toolCallId} historical={historical} restaurants={(event.data?.restaurants as Restaurant[] | undefined) ?? []} dishes={(event.data?.dishes as Dish[] | undefined) ?? []} />)}</>;
}

export function GenieWorkspace() {
  const { session } = useAuth();
  const { activeId, liveTurn, sendMessage, stop, setCartOpen } = useWorkspace();
  const conversation = useQuery({ queryKey: queryKeys.conversation(activeId ?? ''), queryFn: () => api.conversation(activeId!), enabled: Boolean(activeId), staleTime: 5000 });
  const cart = useQuery({ queryKey: queryKeys.cart, queryFn: api.cart, staleTime: 20000 });
  const [draft, setDraft] = useState('');
  const scroll = useRef<HTMLDivElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const pinned = useRef(true);
  const messages = conversation.data?.conversation.messages ?? [];
  const hasConversation = messages.some((item) => item.role === 'user' || item.role === 'assistant') || Boolean(liveTurn);
  useEffect(() => { if (hasConversation && pinned.current && scroll.current) scroll.current.scrollTo({ top: scroll.current.scrollHeight, behavior: 'smooth' }); }, [hasConversation, messages.length, liveTurn?.assistantText, liveTurn?.events.length]);
  const submit = (event?: FormEvent) => { event?.preventDefault(); const value = draft.trim(); if (!value || liveTurn?.busy) return; setDraft(''); if (textarea.current) textarea.current.style.height = '40px'; pinned.current = true; void sendMessage(value); };
  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); submit(); } };
  const latestUser = [...messages].reverse().find((item) => item.role === 'user');
  const showLocalUser = Boolean(liveTurn && (latestUser?.content.text !== liveTurn.userText || (latestUser?.createdAt ?? '') < liveTurn.startedAt));
  const count = cart.data?.items.reduce((total, item) => total + item.quantity, 0) ?? 0;
  return <div className="flex min-h-0 flex-1 flex-col">
    <div ref={scroll} className="workspace-scroll" onScroll={(event) => { const node = event.currentTarget; pinned.current = node.scrollHeight - node.scrollTop - node.clientHeight < 130; }}>
      {!hasConversation && <Welcome onPrompt={(value) => void sendMessage(value)} />}
      {hasConversation && <div className="mx-auto w-full max-w-4xl px-4 pb-8 pt-7 sm:px-8">
        <div className="mb-7 flex items-center gap-2"><span className="grid size-8 place-items-center rounded-lg bg-action text-white"><Sparkles size={16} /></span><div><p className="overline text-action">A conversation with Genie</p><h1 className="display text-2xl text-brand">{conversation.data?.conversation.title === 'New conversation' ? 'Your food journey' : conversation.data?.conversation.title ?? 'Your food journey'}</h1></div></div>
        {conversation.isError && <p role="alert" className="mb-4 rounded-lg bg-error/10 p-3 text-sm text-error">This conversation could not be loaded. Try switching away and back.</p>}
        <div className="space-y-6">{messages.map((item) => item.role === 'tool' ? <ToolActivity key={item.id} events={item.content.calls ?? []} /> : item.content.text ? <div key={item.id} className={`flex gap-3 ${item.role === 'user' ? 'justify-end' : ''}`}>
          {item.role === 'assistant' && <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-action text-white"><Sparkles size={15} /></span>}
          <div className={`${item.role === 'user' ? 'max-w-[82%] rounded-2xl rounded-br-sm bg-user px-4 py-3 text-ink' : 'min-w-0 max-w-[90%] py-1'} text-sm`}><Markdown text={item.content.text} />{item.role === 'assistant' && <><ToolActivity events={item.content.calls ?? []} /><CatalogueParts historical events={(item.content.presentations ?? []).map((part) => ({ kind: part.kind, toolCallId: part.toolCallId, data: part.data }))} /></>}</div>
        </div> : null)}
        {showLocalUser && liveTurn && <div className="flex justify-end"><div className="max-w-[82%] rounded-2xl rounded-br-sm bg-user px-4 py-3 text-sm">{liveTurn.userText}</div></div>}
        {liveTurn && <div className="flex gap-3"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-action text-white"><Sparkles size={15} /></span><div className="min-w-0 flex-1">{liveTurn.assistantText ? <div className="text-sm"><Markdown text={liveTurn.assistantText} /></div> : liveTurn.busy && <p className="flex items-center gap-2 py-2 text-sm text-muted"><span className="size-2 animate-pulse rounded-full bg-action" /> Genie is working on it…</p>}<ToolActivity events={liveTurn.events} /><CatalogueParts events={liveTurn.events} />{liveTurn.error && <p role="alert" className="rounded-lg bg-error/10 p-3 text-sm text-error">{liveTurn.error}</p>}</div></div>}
        {conversation.data?.conversation.pendingApproval && !liveTurn?.busy && <div className="ml-0 rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm sm:ml-11"><p className="font-semibold text-warning">Checkout approval pending</p><p className="mt-1 text-muted">A preview for ₹{conversation.data.conversation.pendingApproval.totalAmount} is waiting. You can approve it in chat before it expires. To change the order, ask Genie to cancel checkout first.</p></div>}
        </div>
      </div>}
    </div>
    <div className="composer-wrap shrink-0">
      {count > 0 && <button className="mb-2 flex w-full items-center justify-between rounded-xl border border-line bg-surface px-4 py-2.5 text-xs font-semibold text-brand xl:hidden" onClick={() => setCartOpen(true)}><span className="flex items-center gap-2"><ShoppingBag size={15} /> {count} {count === 1 ? 'item' : 'items'} in your cart</span><span>₹{cart.data?.totalAmount}</span></button>}
      <form onSubmit={submit} className="mx-auto flex max-w-4xl items-end gap-2 rounded-2xl border border-line bg-surface p-1.5 shadow-[0_8px_28px_#2d192a13] focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20"><label className="sr-only" htmlFor="genie-message">Message Genie</label><textarea ref={textarea} id="genie-message" rows={1} maxLength={2000} value={draft} onChange={(event) => { setDraft(event.target.value); event.target.style.height = '40px'; event.target.style.height = `${Math.min(event.target.scrollHeight, 136)}px`; }} onKeyDown={onKey} placeholder="Ask for something delicious…" className="max-h-[136px] min-h-10 flex-1 resize-none overflow-y-auto bg-transparent px-3 py-2.5 text-sm text-ink outline-none placeholder:text-muted" />{liveTurn?.busy ? <button type="button" onClick={stop} className="btn-outline grid size-10 shrink-0 place-items-center rounded-xl" aria-label="Stop generation"><CircleStop size={19} /></button> : <button type="submit" disabled={!draft.trim()} className="btn-primary grid size-10 shrink-0 place-items-center rounded-xl" aria-label="Send message"><ArrowUp size={19} /></button>}</form>
      <p className="mx-auto mt-1 flex max-w-4xl flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[10px] text-muted"><span className="flex items-center gap-1"><MessageCircle size={11} /> Saved: {session?.profile.diet ?? 'your diet'}{session?.profile.allergens.length ? ` · avoiding ${session.profile.allergens.join(', ')}` : ''}</span><span className="flex items-center gap-1"><Clock3 size={11} /> Live menu checks may take a moment.</span></p>
    </div>
  </div>;
}
