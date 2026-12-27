import { useState } from 'react';
import { ApiError } from '../../lib/api/client';
import type { Dish, Restaurant } from '../../lib/types';
import { useWorkspace } from '../../providers/WorkspaceProvider';
import { Dialog } from '../../components/ui/Dialog';
import { FoodCard } from './FoodCard';
import { RestaurantCard } from './RestaurantCard';

export function CatalogueCards({ dishes, restaurants, historical = false }: { dishes: Dish[]; restaurants: Restaurant[]; historical?: boolean }) {
  const { action, actionBusy, setMenuId, sendMessage } = useWorkspace();
  const [replace, setReplace] = useState<Dish | null>(null);
  const [error, setError] = useState('');
  const add = async (dish: Dish, replaceCart = false) => {
    setError('');
    try { await action({ type: 'add', dishId: dish.id, quantity: 1, replaceCart }); setReplace(null); }
    catch (reason) {
      if (reason instanceof ApiError && reason.code === 'CART_RESTAURANT_CONFLICT' && !replaceCart) setReplace(dish);
      else setError(reason instanceof Error ? reason.message : 'Could not update your cart.');
    }
  };
  return <div className="space-y-5">
    {restaurants.length > 0 && <section><div className="mb-2 flex items-center justify-between"><h3 className="overline text-muted">Restaurants from the catalogue</h3><span className="text-[11px] text-muted">{historical ? 'Earlier recommendation' : 'Live catalogue result'}</span></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{restaurants.slice(0, 6).map((restaurant) => <RestaurantCard key={restaurant.id} restaurant={restaurant} onMenu={setMenuId} onAsk={(value) => void sendMessage(`Show me the menu at ${value.name}.`)} />)}</div></section>}
    {dishes.length > 0 && <section><div className="mb-2 flex items-center justify-between"><h3 className="overline text-muted">Food worth exploring</h3><span className="text-[11px] text-muted">Prices checked when you add</span></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{dishes.slice(0, 9).map((dish) => <FoodCard key={dish.id} dish={dish} busy={actionBusy} onAdd={(value) => void add(value)} />)}</div></section>}
    {error && <p role="alert" className="text-sm text-error">{error}</p>}
    <Dialog open={Boolean(replace)} onClose={() => setReplace(null)} title="Replace your cart?">
      <div className="p-5"><p className="text-sm leading-relaxed text-muted">Your cart has food from another restaurant. Adding {replace?.name} will remove those items. Continue?</p><div className="mt-6 flex justify-end gap-2"><button className="btn-outline rounded-lg px-4 py-2" onClick={() => setReplace(null)}>Keep my cart</button><button className="btn-primary rounded-lg px-4 py-2" disabled={actionBusy} onClick={() => replace && void add(replace, true)}>Replace cart</button></div></div>
    </Dialog>
  </div>;
}
