import { useEffect, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, SlidersHorizontal } from 'lucide-react';
import { Dialog } from '../../components/ui/Dialog';
import { api, queryKeys } from '../../lib/api/client';
import { useWorkspace } from '../../providers/WorkspaceProvider';
import { CatalogueCards } from './CatalogueCards';

export function MenuDrawer() {
  const { menuId, setMenuId } = useWorkspace();
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => { setDraft(''); setSearch(''); setPage(1); }, [menuId]);
  const params = new URLSearchParams({ page: String(page), limit: '12', ...(search ? { search } : {}) }).toString();
  const query = useQuery({ queryKey: queryKeys.menu(menuId ?? '', params), queryFn: () => api.menu(menuId!, { page, limit: 12, search: search || undefined }), enabled: Boolean(menuId), staleTime: 30000 });
  const submit = (event: FormEvent) => { event.preventDefault(); setSearch(draft.trim()); setPage(1); };
  return <Dialog open={Boolean(menuId)} onClose={() => setMenuId(null)} title={query.data?.restaurant.name ?? 'Explore the menu'} drawer>
    <div className="flex-1 overflow-y-auto p-5">
      {query.data && <p className="mb-4 text-sm text-muted">{query.data.restaurant.cuisine} · {query.data.restaurant.city} · <span className={query.data.restaurant.isOpen ? 'text-success' : 'text-error'}>{query.data.restaurant.isOpen ? 'Open' : 'Closed'}</span></p>}
      <form onSubmit={submit} className="mb-5 flex gap-2"><label className="relative flex-1"><Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" /><input className="field pl-10" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Search this menu" aria-label="Search this menu" /></label><button className="btn-outline rounded-lg px-3" type="submit" aria-label="Apply menu search"><SlidersHorizontal size={17} /></button></form>
      {query.isLoading && <p className="text-sm text-muted">Loading this menu…</p>}
      {query.isError && <p role="alert" className="text-sm text-error">Could not load this menu. <button className="underline" onClick={() => void query.refetch()}>Try again</button></p>}
      {query.data?.items.length === 0 && <p className="rounded-xl border border-line p-6 text-sm text-muted">No compatible dishes match this search.</p>}
      {query.data && <CatalogueCards dishes={query.data.items.map((dish) => ({ ...dish, restaurantName: query.data!.restaurant.name }))} restaurants={[]} />}
      {query.data && (page > 1 || query.data.hasMore) && <div className="mt-5 flex items-center justify-between"><button className="btn-outline rounded-lg px-3 py-2 text-sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span className="text-xs text-muted">Page {page}</span><button className="btn-outline rounded-lg px-3 py-2 text-sm" disabled={!query.data.hasMore} onClick={() => setPage(page + 1)}>Next</button></div>}
    </div>
  </Dialog>;
}
