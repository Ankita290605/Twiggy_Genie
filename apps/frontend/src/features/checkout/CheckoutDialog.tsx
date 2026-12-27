import { useState } from 'react';
import { Clock3, MapPin, ShieldCheck } from 'lucide-react';
import { Dialog } from '../../components/ui/Dialog';
import { useWorkspace } from '../../providers/WorkspaceProvider';

export function CheckoutDialog() {
  const { preview, previewStage, setPreview, sendMessage, action, liveTurn, setCartOpen } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const expired = preview ? new Date(preview.expiresAt).getTime() <= Date.now() : false;
  const confirm = async () => { setBusy(true); try { await sendMessage('Yes, place my order.'); } finally { setBusy(false); } };
  const cancel = async (openCart = false) => { setError(''); try { await action({ type: 'cancel_checkout' }); setPreview(null); if (openCart) setCartOpen(true); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not cancel the preview.'); } };
  return <Dialog open={Boolean(preview)} onClose={() => setPreview(null)} title={previewStage === 'high_value' ? 'One more confirmation' : 'Review your order'}>
    {preview && <div className="p-5">
      <div className="mb-5 rounded-xl bg-user p-4"><p className="overline text-action">{preview.restaurant?.name}</p><div className="mt-3 space-y-2">{preview.items.map((item) => <div className="flex justify-between gap-3 text-sm" key={item.dishId}><span>{item.quantity} × {item.name}</span><strong>₹{item.subtotal}</strong></div>)}</div><div className="mt-4 flex justify-between border-t border-line pt-3 text-lg font-bold text-brand"><span>Exact total</span><span>₹{preview.totalAmount}</span></div></div>
      <div className="space-y-2 text-sm text-muted"><p className="flex items-start gap-2"><MapPin size={16} className="mt-0.5 shrink-0 text-action" />{preview.deliveryAddress || 'Delivery address from your saved profile'}</p><p className="flex items-center gap-2"><Clock3 size={16} className="text-action" /> Estimated delivery: {preview.estimatedDeliveryMinutes} minutes{preview.destinationApproximate ? ' (city-center approximation; exact address coordinates are unknown)' : ''}</p><p className="flex items-start gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-success" /> Checked against your saved profile and active conversation limits. Catalogue allergen labels are not medical guarantees.</p></div>
      <p className="mt-4 text-xs text-muted">Preview expires {new Date(preview.expiresAt).toLocaleTimeString()}. Confirmation ID: {preview.confirmationId.slice(0, 8)}…</p>
      {preview.requiresExtraConfirmation && <p className="mt-3 rounded-lg bg-warning/10 p-3 text-sm text-warning">Orders above ₹2,000 need a second, separate approval. This step alone will not place your order.</p>}
      {expired && <p role="alert" className="mt-4 text-sm text-error">This preview expired. Cancel the pending checkout in chat, then request a new preview.</p>}
      {liveTurn?.error && <p role="alert" className="mt-3 text-sm text-error">{liveTurn.error}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-error">{error}</p>}
      <div className="mt-6 flex gap-2"><button className="btn-outline flex-1 rounded-lg px-4 py-2.5" onClick={() => void cancel(true)}>Cancel checkout & edit cart</button><button className="btn-primary flex-[1.3] rounded-lg px-4 py-2.5 font-semibold" disabled={busy || expired || liveTurn?.busy} onClick={() => void confirm()}>{busy ? 'Checking…' : previewStage === 'high_value' ? 'Confirm again & place' : 'Confirm order'}</button></div>
    </div>}
  </Dialog>;
}
