import { ArrowUpRight, Clock3, Star } from 'lucide-react';
import type { Restaurant } from '../../lib/types';
import { illustrativeRestaurantImage } from '../../lib/food-images';

export function RestaurantCard({ restaurant, onMenu, onAsk }: { restaurant: Restaurant; onMenu: (id: string) => void; onAsk: (restaurant: Restaurant) => void }) {
  return <article className="surface overflow-hidden rounded-2xl">
    <div className="relative h-28 overflow-hidden bg-[#3b222e]"><img className="food-photo opacity-80" src={illustrativeRestaurantImage(restaurant)} loading="lazy" alt={`Illustrative ${restaurant.cuisine} cuisine`} /><span className="absolute bottom-2 left-3 rounded bg-black/65 px-2 py-1 text-[10px] text-white">Illustrative image</span></div>
    <div className="p-3.5"><div className="flex items-start justify-between gap-2"><div><h3 className="font-bold text-ink">{restaurant.name}</h3><p className="mt-1 text-xs text-muted">{restaurant.cuisine} · {restaurant.city}</p></div><span className="flex items-center gap-1 text-xs font-semibold text-warning"><Star size={13} fill="currentColor" />{restaurant.rating}</span></div>
      <p className={`mt-2 text-xs ${restaurant.isOpen ? 'text-success' : 'text-error'}`}>{restaurant.isOpen ? 'Open now' : 'Closed'}</p>
      <div className="mt-3 flex gap-2"><button className="btn-soft flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold" onClick={() => onMenu(restaurant.id)}>View menu <ArrowUpRight size={13} /></button><button className="btn-plain flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs" onClick={() => onAsk(restaurant)}>Ask Genie <Clock3 size={12} /></button></div>
    </div>
  </article>;
}
