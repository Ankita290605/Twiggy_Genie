import { Clock3, Flame, Plus, ShieldAlert } from 'lucide-react';
import type { Dish } from '../../lib/types';
import { illustrativeFoodImage } from '../../lib/food-images';

export function FoodCard({ dish, onAdd, busy = false, compact = false }: { dish: Dish; onAdd: (dish: Dish) => void; busy?: boolean; compact?: boolean }) {
  const eta = dish.estimatedDeliveryMinutes ?? dish.eta?.estimatedDeliveryMinutes;
  return <article className={`food-card surface overflow-hidden rounded-2xl ${compact ? 'flex min-h-32' : ''}`}>
    <div className={`relative overflow-hidden ${compact ? 'w-32 shrink-0' : 'aspect-[1.55]'}`}>
      <img src={illustrativeFoodImage(dish.name, dish.vegType)} alt={`Illustrative food image for ${dish.name}`} loading="lazy" className="food-photo" />
      <span className="absolute bottom-2 left-2 rounded-md bg-black/65 px-2 py-1 text-[10px] text-white">Illustrative image</span>
    </div>
    <div className="flex min-w-0 flex-1 flex-col p-3.5">
      <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="flex items-center gap-1.5"><span className={`size-2.5 shrink-0 rounded-sm border ${dish.vegType === 'veg' || dish.vegType === 'jain' ? 'border-success bg-success' : 'border-error bg-error'}`} aria-label={dish.vegType} /><h3 className="truncate font-semibold text-ink" title={dish.name}>{dish.name}</h3></div><p className="mt-1 truncate text-xs text-muted">{dish.restaurantName}</p></div><strong className="whitespace-nowrap text-sm text-brand">₹{dish.price}</strong></div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted"><span className="flex items-center gap-1"><Flame size={12} /> Spice {dish.spiceLevel}/5</span>{eta != null && <span className="flex items-center gap-1"><Clock3 size={12} /> {eta} min</span>}</div>
      {dish.allergens.length > 0 && <p className="mt-2 flex items-start gap-1 text-[11px] text-warning"><ShieldAlert size={12} className="mt-0.5 shrink-0" /> Listed allergens: {dish.allergens.join(', ')}</p>}
      <div className="mt-auto pt-3"><button type="button" onClick={() => onAdd(dish)} disabled={busy || !dish.available} className="btn-soft inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold"><Plus size={14} /> {dish.available ? 'Add to cart' : 'Unavailable'}</button></div>
    </div>
  </article>;
}
