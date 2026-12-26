import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { History, LayoutGrid, MapPin, MessageSquarePlus, PanelLeftClose, ReceiptText, ShoppingBag, Sparkles, Trash2, UserRound } from 'lucide-react';
import { Dialog } from '../components/ui/Dialog';
import { ThemeSelect } from '../components/ui/ThemeSelect';
import { CartPanel } from '../features/cart/CartPanel';
import { CheckoutDialog } from '../features/checkout/CheckoutDialog';
import { MenuDrawer } from '../features/restaurants/MenuDrawer';
import { api, queryKeys } from '../lib/api/client';
import { useAuth } from '../providers/AuthProvider';
import { useWorkspace } from '../providers/WorkspaceProvider';

const nav = [{ to: '/', label: 'Genie workspace', Icon: LayoutGrid }, { to: '/orders', label: 'My orders', Icon: ReceiptText }, { to: '/profile', label: 'Profile & preferences', Icon: UserRound }];
export function AppShell() {
  const { session } = useAuth();
  const { activeId, setActiveId, liveTurn, cartOpen, setCartOpen, placedOrder, setPlacedOrder } = useWorkspace();
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const history = useQuery({ queryKey: queryKeys.conversations, queryFn: api.conversations, staleTime: 30000 });
  const cart = useQuery({ queryKey: queryKeys.cart, queryFn: api.cart, staleTime: 20000 });
  const [collapsed, setCollapsed] = useState(false);
  const [cartExpandedOverride, setCartExpandedOverride] = useState<boolean | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const startNew = () => { setActiveId(null); navigate('/'); };
  const remove = async () => {
    if (!deleteId) return;
    setDeleteError('');
    try { await api.deleteConversation(deleteId); if (activeId === deleteId) setActiveId(null); setDeleteId(null); await client.invalidateQueries({ queryKey: queryKeys.conversations }); }
    catch (error) { setDeleteError(error instanceof Error ? error.message : 'Could not delete the conversation.'); }
  };
  const count = cart.data?.items.reduce((total, item) => total + item.quantity, 0) ?? 0;
  const cartExpanded = cartExpandedOverride ?? count > 0;
  const context = location.pathname.startsWith('/orders') ? 'Your orders' : location.pathname.startsWith('/profile') ? 'Your preferences' : 'Genie workspace';
  return <div className={`app-frame ${collapsed ? 'collapsed' : ''} ${cartExpanded ? 'cart-expanded' : ''}`}>
    <aside className="side-rail" aria-label="Main navigation">
      <div className="flex items-center justify-between px-3 py-3.5"><Link to="/" onClick={startNew} className="flex items-center gap-2 text-base font-bold text-brand"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-action text-white"><Sparkles size={18} /></span><span className="side-brand-text whitespace-nowrap">twiggy<span className="font-normal">genie</span></span></Link><button className="side-label btn-plain rounded-lg p-1.5" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed(!collapsed)}><PanelLeftClose size={16} /></button></div>
      <div className="px-3"><button onClick={startNew} className="btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-semibold"><MessageSquarePlus size={17} /><span className="side-label">New conversation</span></button></div>
      <nav className="mt-4 space-y-0.5 px-3">{nav.map(({ to, label, Icon }) => <NavLink key={to} to={to} end={to === '/'} title={label} className={({ isActive }) => `flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-semibold transition-colors ${isActive ? 'bg-user text-brand shadow-[inset_3px_0_0_var(--action)]' : 'text-muted hover:bg-user hover:text-brand'}`}><Icon size={17} /><span className="side-label">{label}</span></NavLink>)}</nav>
      <div className="side-history mt-6 min-h-0 flex-1 overflow-y-auto px-3"><div className="mb-2 flex items-center gap-2 px-3"><History size={14} className="text-muted" /><span className="overline text-muted">Recent chats</span></div>
        {history.isLoading && <p className="px-3 text-xs text-muted">Loading history…</p>}
        {history.isError && <p className="px-3 text-xs text-error">History unavailable.</p>}
        {history.data?.items.length === 0 && <p className="px-3 text-xs leading-relaxed text-muted">Your conversations will appear here.</p>}
        {history.data?.items.map((item) => <div key={item.id} className={`group mb-1 flex items-center rounded-lg ${activeId === item.id ? 'bg-user' : 'hover:bg-user'}`}><button className="min-w-0 flex-1 truncate px-3 py-2 text-left text-xs text-ink" title={item.title} disabled={Boolean(liveTurn?.busy)} onClick={() => { setActiveId(item.id); navigate('/'); }}>{item.title}</button><button className="mr-1 rounded p-1.5 text-muted opacity-0 hover:text-error focus:opacity-100 group-hover:opacity-100" aria-label={`Delete ${item.title}`} onClick={() => setDeleteId(item.id)}><Trash2 size={13} /></button></div>)}
      </div>
      <div className="border-t border-line p-3"><div className="side-label mb-2"><p className="truncate text-sm font-semibold">{session?.user.name}</p><p className="truncate text-xs text-muted">{session?.profile.city || 'Set your city in profile'}</p></div><ThemeSelect /></div>
    </aside>
    <div className="workspace-main"><header className="flex h-[60px] shrink-0 items-center justify-between border-b border-line bg-surface px-4 sm:px-6"><div className="min-w-0"><p className="overline truncate text-action">{context}</p><Link to="/profile" className="mt-0.5 flex items-center gap-1 text-xs text-muted hover:text-action" aria-label={session?.profile.city ? `Edit delivery location, ${session.profile.city}` : 'Set delivery location'}><MapPin size={13} /> <span className="truncate">{session?.profile.city || 'Set your delivery location'}</span><span className="ml-1 text-action">Edit</span></Link></div><div className="flex items-center gap-2"><button onClick={() => setHistoryOpen(true)} className="btn-outline rounded-xl p-2 sm:hidden" aria-label="Open conversations"><History size={19} /></button><button onClick={() => setCartExpandedOverride(!cartExpanded)} className="header-cart-desktop btn-outline relative rounded-xl p-2" aria-label={`${cartExpanded ? 'Collapse' : 'Open'} cart, ${count} items`} aria-expanded={cartExpanded}><ShoppingBag size={19} />{count > 0 && <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-action px-1 text-[10px] font-bold text-white">{count}</span>}</button><button onClick={() => setCartOpen(true)} className="header-cart-mobile btn-outline relative rounded-xl p-2" aria-label={`Open cart, ${count} items`}><ShoppingBag size={19} />{count > 0 && <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-action px-1 text-[10px] font-bold text-white">{count}</span>}</button></div></header><Outlet /></div>
    <aside className="cart-rail" aria-label="Live cart"><CartPanel /></aside>
    <nav className="mobile-nav" aria-label="Mobile navigation">{nav.map(({ to, label, Icon }) => <NavLink key={to} to={to} end={to === '/'} aria-label={label} className={({ isActive }) => `flex w-16 flex-col items-center justify-center gap-0.5 text-[10px] ${isActive ? 'text-action' : 'text-muted'}`}><Icon size={20} /><span>{label.split(' ')[0]}</span></NavLink>)}<button onClick={() => setCartOpen(true)} className="flex w-16 flex-col items-center justify-center gap-0.5 text-[10px] text-muted"><ShoppingBag size={20} /><span>Cart{count ? ` ${count}` : ''}</span></button></nav>
    <Dialog open={cartOpen} onClose={() => setCartOpen(false)} title="Your cart" drawer><div className="h-[calc(100dvh-72px)]"><CartPanel inDrawer /></div></Dialog>
    <Dialog open={historyOpen} onClose={() => setHistoryOpen(false)} title="Conversations" drawer><div className="p-5"><button className="btn-primary w-full rounded-lg px-4 py-2.5 text-sm font-semibold" onClick={() => { startNew(); setHistoryOpen(false); }}>New conversation</button><div className="mt-5 space-y-1">{history.data?.items.map((item) => <div key={item.id} className="flex items-center gap-2 rounded-lg border border-line p-2"><button className="min-w-0 flex-1 truncate text-left text-sm" onClick={() => { setActiveId(item.id); navigate('/'); setHistoryOpen(false); }}>{item.title}</button><button className="rounded p-2 text-muted" aria-label={`Delete ${item.title}`} onClick={() => { setHistoryOpen(false); setDeleteId(item.id); }}><Trash2 size={16} /></button></div>)}{history.data?.items.length === 0 && <p className="text-sm text-muted">No conversations yet.</p>}</div></div></Dialog>
    <MenuDrawer />
    <CheckoutDialog />
    <Dialog open={Boolean(placedOrder)} onClose={() => setPlacedOrder(null)} title="Order placed"><div className="p-6 text-center"><div className="mx-auto grid size-16 place-items-center rounded-full bg-success/15 text-success"><Sparkles size={30} /></div><h3 className="display mt-4 text-2xl text-brand">Your table is on its way.</h3><p className="mt-2 text-sm text-muted">Order {placedOrder?.id.slice(0, 8)}… is confirmed. Delivery status is simulated and will update as the order progresses.</p><Link to={`/orders/${placedOrder?.id}`} onClick={() => setPlacedOrder(null)} className="btn-primary mt-6 inline-block rounded-lg px-5 py-2.5 font-semibold">Track order</Link></div></Dialog>
    <Dialog open={Boolean(deleteId)} onClose={() => setDeleteId(null)} title="Delete conversation?"><div className="p-5"><p className="text-sm text-muted">This will remove its messages and saved context. Your orders and profile stay available.</p>{deleteError && <p role="alert" className="mt-3 text-error">{deleteError}</p>}<div className="mt-5 flex justify-end gap-2"><button className="btn-outline rounded-lg px-4 py-2" onClick={() => setDeleteId(null)}>Keep it</button><button className="btn-primary rounded-lg px-4 py-2" onClick={() => void remove()}>Delete</button></div></div></Dialog>
  </div>;
}
