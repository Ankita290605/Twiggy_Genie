import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Clock3, PackageCheck, ReceiptText } from 'lucide-react';
import { api, queryKeys } from '../../lib/api/client';
import type { Order, OrderStatus } from '../../lib/types';

const stageLabel: Record<OrderStatus, string> = { PLACED: 'Placed', ACCEPTED: 'Accepted', PREPARING: 'Preparing', OUT_FOR_DELIVERY: 'Out for delivery', DELIVERED: 'Delivered', CANCELLED: 'Cancelled' };
export function statusLabel(status: OrderStatus) { return stageLabel[status]; }
function OrderRow({ order }: { order: Order }) {
  return <Link to={`/orders/${order.id}`} className="surface group flex items-center gap-4 rounded-xl p-4 transition-colors hover:border-accent"><span className="grid size-12 shrink-0 place-items-center rounded-xl bg-user text-action"><ReceiptText size={22} /></span><div className="min-w-0 flex-1"><p className="font-semibold text-ink">Order {order.id.slice(0, 8)}…</p><p className="mt-1 truncate text-xs text-muted">{order.items.map((item) => `${item.quantity} × ${item.name}`).join(' · ')}</p><p className="mt-1 text-xs text-muted">{new Date(order.createdAt).toLocaleString()}</p></div><div className="text-right"><p className={`text-xs font-semibold ${order.status === 'CANCELLED' ? 'text-error' : order.status === 'DELIVERED' ? 'text-success' : 'text-action'}`}>{statusLabel(order.status)}</p><p className="mt-1 font-bold text-brand">₹{order.totalAmount}</p></div><ArrowUpRight size={16} className="hidden text-muted group-hover:text-action sm:block" /></Link>;
}
export function OrdersPage() {
  const query = useQuery({ queryKey: queryKeys.orders, queryFn: api.orders, staleTime: 10000, refetchOnWindowFocus: true });
  const items = query.data?.items ?? [];
  const active = items.filter((order) => !['DELIVERED', 'CANCELLED'].includes(order.status));
  const complete = items.filter((order) => order.status === 'DELIVERED');
  const cancelled = items.filter((order) => order.status === 'CANCELLED');
  return <div className="workspace-scroll"><div className="mx-auto max-w-4xl px-4 py-8 sm:px-8"><div className="mb-8"><p className="overline text-action">Your journey, in motion</p><h1 className="display mt-2 text-4xl text-brand">My orders</h1><p className="mt-2 text-sm text-muted">Track the actual order lifecycle. Delivery updates are simulated for this experience.</p></div>
    {query.isLoading && <div className="space-y-3"><div className="skeleton h-24 rounded-xl" /><div className="skeleton h-24 rounded-xl" /></div>}
    {query.isError && <p role="alert" className="rounded-xl bg-error/10 p-4 text-sm text-error">Orders could not be loaded. <button className="underline" onClick={() => void query.refetch()}>Try again</button></p>}
    {!query.isLoading && !query.isError && items.length === 0 && <div className="surface rounded-2xl p-10 text-center"><PackageCheck size={36} className="mx-auto text-action" /><h2 className="display mt-4 text-2xl text-brand">No orders just yet.</h2><p className="mt-2 text-sm text-muted">Your confirmed orders will be here, with their real status history.</p><Link to="/" className="btn-primary mt-5 inline-block rounded-lg px-5 py-2.5 font-semibold">Explore with Genie</Link></div>}
    {([['In progress', active, Clock3], ['Delivered', complete, PackageCheck], ['Cancelled', cancelled, ReceiptText]] as const).map(([title, orders, Icon]) => orders.length ? <section key={title} className="mb-8"><h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-brand"><Icon size={18} className="text-action" /> {title} <span className="text-sm font-normal text-muted">({orders.length})</span></h2><div className="space-y-3">{orders.map((order) => <OrderRow key={order.id} order={order} />)}</div></section> : null)}
  </div></div>;
}
