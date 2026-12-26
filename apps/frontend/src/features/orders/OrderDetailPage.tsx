import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Clock3, MapPin, PackageCheck, XCircle } from 'lucide-react';
import { Dialog } from '../../components/ui/Dialog';
import { api, queryKeys } from '../../lib/api/client';
import { watchOrderStatus } from '../../lib/api/order-events';
import { statusLabel } from './OrdersPage';

export function OrderDetailPage() {
  const { id = '' } = useParams();
  const client = useQueryClient();
  const [streamFailed, setStreamFailed] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const query = useQuery({ queryKey: queryKeys.order(id), queryFn: () => api.order(id), enabled: Boolean(id), staleTime: 10000, refetchInterval: (current) => {
    const status = current.state.data?.status;
    if (document.visibilityState !== 'visible' || status === 'CANCELLED' || status === 'DELIVERED') return false;
    // Reconcile a silently stale SSE connection; erroring streams reconcile sooner.
    return streamFailed ? 15000 : 30000;
  } });
  const order = query.data;
  useEffect(() => {
    if (!id || !order || ['CANCELLED', 'DELIVERED'].includes(order.status) || typeof EventSource === 'undefined') return;
    const onStatus = () => { setStreamFailed(false); void client.invalidateQueries({ queryKey: queryKeys.order(id) }); void client.invalidateQueries({ queryKey: queryKeys.orders }); };
    return watchOrderStatus(id, onStatus, () => setStreamFailed(true)) ?? undefined;
  }, [client, id, order?.status]);
  const cancel = async () => { setCancelError(''); try { const result = await api.cancelOrder(id); client.setQueryData(queryKeys.order(id), result); void client.invalidateQueries({ queryKey: queryKeys.orders }); setCancelOpen(false); } catch (error) { setCancelError(error instanceof Error ? error.message : 'Could not cancel this order.'); } };
  return <div className="workspace-scroll"><div className="mx-auto max-w-4xl px-4 py-8 sm:px-8"><Link to="/orders" className="flex items-center gap-1 text-sm text-muted hover:text-action"><ArrowLeft size={16} /> All orders</Link>
    {query.isLoading && <div className="skeleton mt-6 h-80 rounded-xl" />}{query.isError && <p role="alert" className="mt-6 text-sm text-error">This order could not be loaded. <button className="underline" onClick={() => void query.refetch()}>Retry</button></p>}
    {order && <><div className="mt-6 flex flex-wrap items-start justify-between gap-4"><div><p className="overline text-action">Order {order.id.slice(0, 8)}…</p><h1 className="display mt-2 text-4xl text-brand">{statusLabel(order.status)}</h1><p className="mt-2 text-sm text-muted">Placed {new Date(order.createdAt).toLocaleString()}</p></div><span className="rounded-full bg-user px-3 py-1.5 text-xs font-semibold text-action">Simulated delivery lifecycle</span></div>
      <div className="mt-7 grid gap-5 md:grid-cols-[1.3fr_.7fr]"><section className="surface rounded-2xl p-5"><h2 className="text-lg font-semibold">Order journey</h2><ol className="mt-5 space-y-5 border-l-2 border-line pl-5">{order.history.map((event, index) => <li key={`${event.newStatus}-${event.createdAt}-${index}`} className="relative"><span className="absolute -left-[1.65rem] top-1 size-3 rounded-full border-2 border-surface bg-action" /><p className="font-semibold">{statusLabel(event.newStatus)}</p><p className="mt-1 text-xs text-muted">{new Date(event.createdAt).toLocaleString()}</p></li>)}</ol>{streamFailed && <p className="mt-5 rounded-lg bg-warning/10 p-3 text-xs text-warning">Live updates disconnected. Checking periodically; latest status will reconcile when the connection returns.</p>}</section>
        <section className="surface rounded-2xl p-5"><h2 className="text-lg font-semibold">Your order</h2><div className="mt-4 space-y-2 border-b border-line pb-4">{order.items.map((item) => <div className="flex justify-between gap-3 text-sm" key={item.dishId}><span>{item.quantity} × {item.name}</span><span>₹{item.subtotal}</span></div>)}</div><p className="mt-4 flex justify-between font-bold text-brand"><span>Total</span><span>₹{order.totalAmount}</span></p><p className="mt-5 flex items-start gap-2 text-xs text-muted"><MapPin size={15} className="shrink-0 text-action" />{order.deliveryAddress}</p><p className="mt-3 flex items-start gap-2 text-xs text-muted"><Clock3 size={15} className="shrink-0 text-action" /> Estimated delivery {new Date(order.estimatedDeliveryAt).toLocaleString()}</p></section></div>
      {(order.status === 'PLACED' || order.status === 'ACCEPTED') && <button className="btn-outline mt-6 flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm text-error" onClick={() => setCancelOpen(true)}><XCircle size={16} /> Cancel order</button>}
      {order.status === 'DELIVERED' && <p className="mt-6 flex items-center gap-2 text-sm text-success"><PackageCheck size={18} /> Delivered</p>}
    </>}
  </div><Dialog open={cancelOpen} onClose={() => setCancelOpen(false)} title="Cancel this order?"><div className="p-5"><p className="text-sm text-muted">Cancellation is available only while the order is placed or accepted.</p>{cancelError && <p role="alert" className="mt-3 text-sm text-error">{cancelError}</p>}<div className="mt-5 flex justify-end gap-2"><button className="btn-outline rounded-lg px-4 py-2" onClick={() => setCancelOpen(false)}>Keep order</button><button className="btn-primary rounded-lg px-4 py-2" onClick={() => void cancel()}>Cancel order</button></div></div></Dialog></div>;
}
