import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Clock3, MapPin, Minus, Plus, ShoppingBag, Trash2, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Dialog } from '../../components/ui/Dialog';
import { api, queryKeys } from '../../lib/api/client';
import { illustrativeFoodImage } from '../../lib/food-images';
import { useAuth } from '../../providers/AuthProvider';
import { useWorkspace } from '../../providers/WorkspaceProvider';

export function CartPanel({ inDrawer = false }: { inDrawer?: boolean }) {
  const { session } = useAuth();
  const { activeId, action, actionBusy, setMenuId, setCartOpen } = useWorkspace();
  const query = useQuery({ queryKey: queryKeys.cart, queryFn: api.cart, staleTime: 20000 });
  const conversation = useQuery({ queryKey: queryKeys.conversation(activeId ?? ''), queryFn: () => api.conversation(activeId!), enabled: Boolean(activeId) });
  const [clearOpen, setClearOpen] = useState(false);
  const [error, setError] = useState('');
  const cart = query.data;
  const destination = conversation.data?.conversation.destination;
  const destinationEtaCurrent = destination ? cart?.deliveryAddress === destination.deliveryAddress : !cart?.deliveryAddress || cart.deliveryAddress === session?.profile.deliveryAddress;
  const budget = conversation.data?.conversation.constraints?.maxBudget ?? null;
  const temporaryAllergens = (conversation.data?.conversation.constraints?.allergens ?? []).filter((allergen) => !session?.profile.allergens.includes(allergen));
  const temporaryDiet = conversation.data?.conversation.constraints?.diet;
  const usage = budget !== null && cart ? budget === 0 ? 100 : Math.min(100, Number(cart.totalAmount) / budget * 100) : null;
  const overBudget = budget !== null && cart ? Math.max(0, Number(cart.totalAmount) - budget) : 0;
  const run = async (operation: Parameters<typeof action>[0]) => {
    setError('');
    try { await action(operation); if (operation.type === 'preview') setCartOpen(false); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Cart update failed.'); }
  };
  return <div className="flex h-full flex-col">
    <div className="flex items-center justify-between border-b border-line px-4 py-3.5"><div><span className="overline text-action">Your selection</span><h2 className="display mt-0.5 text-xl text-brand">The cart</h2></div><div className="grid size-9 place-items-center rounded-xl bg-user text-action"><ShoppingBag size={18} /></div></div>
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
      {query.isLoading && <div className="space-y-3"><div className="skeleton h-20 rounded-xl" /><div className="skeleton h-20 rounded-xl" /></div>}
      {query.isError && <p role="alert" className="text-sm text-error">Cart unavailable. <button onClick={() => void query.refetch()} className="underline">Retry</button></p>}
      {cart && cart.items.length === 0 && <div className="py-10 text-center"><div className="mx-auto grid size-14 place-items-center rounded-2xl bg-user text-action"><ShoppingBag size={24} /></div><h3 className="display mt-4 text-xl text-brand">Your next favourite meal starts here.</h3><p className="mt-2 text-sm leading-relaxed text-muted">Ask Genie what sounds good, or explore a menu.</p></div>}
      {cart && cart.items.length > 0 && <>
        <div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="truncate font-bold text-ink">{cart.restaurant?.name}</h3><p className="mt-0.5 text-xs text-muted">{cart.restaurant?.city}</p></div>{cart.restaurant && <span className={cart.restaurant.isOpen ? 'shrink-0 text-xs text-success' : 'shrink-0 text-xs text-error'}>{cart.restaurant.isOpen ? 'Open now' : 'Closed'}</span>}</div>
        <div className="my-4 divide-y divide-line border-y border-line">{cart.items.map((item) => <div key={item.dishId} className="flex gap-2.5 py-3"><div className="size-14 shrink-0 overflow-hidden rounded-lg"><img src={illustrativeFoodImage(item.name)} alt={`Illustrative ${item.name}`} loading="lazy" className="food-photo" /></div><div className="min-w-0 flex-1"><p className="truncate text-[13px] font-semibold" title={item.name}>{item.name}</p><p className="mt-0.5 text-xs text-muted">₹{item.unitPrice} each</p>{item.issues.length > 0 && <p className="mt-1 text-xs text-error">{item.issues.join(', ')}</p>}<button className="mt-1 flex items-center gap-1 text-[11px] text-muted hover:text-error" onClick={() => void run({ type: 'remove', dishId: item.dishId })} disabled={actionBusy}><Trash2 size={11} /> Remove</button></div><div className="shrink-0 text-right"><p className="text-[13px] font-semibold text-brand">₹{item.subtotal}</p><div className="mt-1.5 flex items-center rounded-lg border border-line"><button className="p-1.5 text-action" aria-label={`Decrease ${item.name}`} disabled={actionBusy} onClick={() => void run({ type: 'set_quantity', dishId: item.dishId, quantity: item.quantity - 1 })}><Minus size={13} /></button><span className="min-w-5 text-center text-xs font-semibold" aria-live="polite">{item.quantity}</span><button className="p-1.5 text-action" aria-label={`Increase ${item.name}`} disabled={actionBusy || item.quantity >= 99} onClick={() => void run({ type: 'set_quantity', dishId: item.dishId, quantity: item.quantity + 1 })}><Plus size={13} /></button></div></div></div>)}</div>
        <div className="flex items-center justify-between"><button className="text-xs font-semibold text-action hover:underline" onClick={() => cart.restaurant && setMenuId(cart.restaurant.id)}>+ Add more items</button><button className="text-xs text-muted hover:text-error" onClick={() => setClearOpen(true)} disabled={actionBusy}>Clear cart</button></div>
        {usage !== null && <div className="mt-4 rounded-xl bg-user p-3"><div className="flex justify-between text-xs"><span>Conversation budget</span><span>₹{cart.totalAmount} / ₹{budget}</span></div><div className="mt-2 h-1.5 overflow-hidden rounded bg-line"><div className={`h-full rounded ${usage > 90 ? 'bg-warning' : 'bg-action'}`} style={{ width: `${usage}%` }} /></div>{overBudget > 0 && <p role="alert" className="mt-2 text-xs text-error">This cart exceeds this conversation's budget by ₹{overBudget.toFixed(2)}. Reduce quantities, remove items, or explicitly increase the budget before checkout.</p>}</div>}
        <div className="mt-4 space-y-2.5 rounded-xl border border-line p-3 text-xs"><p className="flex items-center gap-2"><Clock3 size={15} className="text-action" /> {!destinationEtaCurrent ? 'ETA for this address is recalculated at checkout' : cart.eta ? `Estimated ${cart.eta.estimatedDeliveryMinutes} min${destination ? ' (city-center approximation)' : ''}` : 'ETA unavailable'}</p><p className="flex items-start gap-2"><MapPin size={15} className="mt-0.5 shrink-0 text-action" /><span>{destination?.deliveryAddress ?? session?.profile.deliveryAddress ?? 'Add a delivery address in your profile.'}{destination ? ' (this conversation only)' : ''}</span></p><p className="flex items-start gap-2"><ShieldCheck size={15} className="mt-0.5 shrink-0 text-success" /><span>Saved: {session?.profile.diet} diet{session?.profile.allergens.length ? `; avoiding listed ${session.profile.allergens.join(', ')}` : '; no saved allergens'}. {temporaryDiet && temporaryDiet !== session?.profile.diet ? `This conversation also uses ${temporaryDiet} diet. ` : ''}{temporaryAllergens.length ? `This conversation also avoids listed ${temporaryAllergens.join(', ')}. ` : ''}Catalogue labels are not medical safety guarantees; check ingredients with the restaurant.</span></p></div>
        {cart.issues.length > 0 && <p role="alert" className="mt-4 rounded-lg bg-error/10 p-3 text-xs text-error">Cart needs attention: {cart.issues.join(', ')}</p>}
      </>}
      {error && <p role="alert" className="mt-4 text-sm text-error">{error}</p>}
    </div>
    {cart && cart.items.length > 0 && <footer className="border-t border-line bg-nav px-4 py-3"><details className="mb-2 text-xs text-muted"><summary className="cursor-pointer">Bill summary</summary><div className="mt-2 flex justify-between"><span>Food subtotal</span><span>₹{cart.totalAmount}</span></div><p className="mt-1">No fees or taxes are added by this demo.</p></details><div className="mb-3 flex items-center justify-between"><span className="font-semibold">Total</span><strong className="text-lg text-brand">₹{cart.totalAmount}</strong></div>{destination?.deliveryAddress || session?.profile.deliveryAddress ? <button disabled={actionBusy || cart.issues.length > 0} onClick={() => void run({ type: 'preview' })} className="btn-primary flex w-full items-center justify-center gap-2 rounded-xl py-2.5 font-semibold">Review checkout <ArrowRight size={17} /></button> : <Link to="/profile" onClick={() => inDrawer && setCartOpen(false)} className="btn-primary block rounded-xl py-2.5 text-center font-semibold">Add delivery address</Link>}</footer>}
    <Dialog open={clearOpen} onClose={() => setClearOpen(false)} title="Clear your cart?"><div className="p-5"><p className="text-sm text-muted">All items will be removed. You can add them again later.</p><div className="mt-5 flex justify-end gap-2"><button className="btn-outline rounded-lg px-4 py-2" onClick={() => setClearOpen(false)}>Keep items</button><button className="btn-primary rounded-lg px-4 py-2" disabled={actionBusy} onClick={() => { void run({ type: 'clear' }).then(() => setClearOpen(false)); }}>Clear cart</button></div></div></Dialog>
  </div>;
}
