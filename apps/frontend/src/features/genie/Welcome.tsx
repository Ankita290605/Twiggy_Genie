import { ArrowUpRight, Clock3, Flame, IndianRupee, Leaf, Sparkles } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api, queryKeys } from '../../lib/api/client';
import { editorialImages } from '../../lib/food-images';
import { useAuth } from '../../providers/AuthProvider';
import { CatalogueCards } from '../restaurants/CatalogueCards';

export function Welcome({ onPrompt }: { onPrompt: (message: string) => void }) {
  const { session } = useAuth();
  const city = session?.profile.city;
  const firstName = session?.user.name.trim().split(/\s+/)[0] || 'there';
  const diet = session?.profile.diet;
  const budget = Math.min(300, session?.profile.defaultBudget ?? 300);
  const preferences = `in ${city || 'my city'} that fit my saved diet and allergen requirements`;
  const vegetarian = diet === 'jain' ? { label: 'Jain favourites', prompt: `Find Jain dishes ${preferences}.` }
    : { label: 'Vegetarian favourites', prompt: `Find vegetarian dishes ${preferences}.` };
  const suggestions = [
    { label: 'Spicy cravings', detail: 'A little heat', prompt: `Find spicy dishes ${preferences}.`, Icon: Flame },
    { label: 'Budget-friendly', detail: `Up to ₹${budget}`, prompt: `Find satisfying meals up to INR ${budget} ${preferences}.`, Icon: IndianRupee },
    { ...vegetarian, detail: 'Fresh inspiration', Icon: Leaf },
    { label: 'Quick delivery', detail: 'Within 30 min', prompt: `Find dishes that can arrive within 30 minutes ${preferences}.`, Icon: Clock3 },
  ];
  const posters = [
    { label: 'Spice up your evening', eyebrow: 'For the bold', image: editorialImages.paneer, prompt: `Find flavourful spicy dinner ideas ${preferences}.` },
    { label: 'Something quick & satisfying', eyebrow: 'When time matters', image: editorialImages.dosa, prompt: `Find satisfying meals within 30 minutes ${preferences}.` },
    { label: `Meals under ₹${budget}`, eyebrow: 'Thoughtful value', image: editorialImages.biryani, prompt: `Find meals under INR ${budget} ${preferences}.` },
  ];
  const discovery = useQuery({ queryKey: queryKeys.restaurants(`welcome:${city ?? 'all'}`), queryFn: () => api.restaurants({ city: city ?? undefined, limit: 3, page: 1 }), staleTime: 60000 });
  return <div className="welcome-content mx-auto w-full max-w-6xl px-4 pb-8 pt-4 sm:px-6 lg:px-7">
    <section className="editorial-hero entrance-rise" aria-label="Discover with Genie">
      <div className="editorial-hero-copy">
        <p className="overline flex items-center gap-2 text-action"><Sparkles size={13} /> A little inspiration, just for you</p>
        <p className="mt-3 text-sm font-medium text-muted">Good to see you, {firstName}.</p>
        <h1 className="display mt-1 text-[2.45rem] leading-[1.04] text-brand sm:text-[3rem]">Crave better.</h1>
        <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted">Tell Genie what sounds good. Your tastes and saved food requirements shape the search.</p>
        <button className="btn-primary mt-5 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold" onClick={() => onPrompt(`Find a memorable meal ${preferences}.`)}>Discover with Genie <ArrowUpRight size={16} /></button>
      </div>
      <div className="editorial-hero-photo"><img src={editorialImages.hero} alt="Illustrative Indian restaurant dish on black tableware" className="h-full w-full object-cover" /><span className="photo-caption">Illustrative food photography</span></div>
    </section>
    <section className="mt-5" aria-label="Quick discovery"><div className="mb-2.5 flex items-center justify-between"><h2 className="text-sm font-bold text-brand">Where should we begin?</h2><span className="hidden text-xs text-muted sm:inline">Choose a craving. Genie checks live options.</span></div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{suggestions.map(({ label, detail, prompt, Icon }) => <button key={label} onClick={() => onPrompt(prompt)} className="discovery-action group flex items-center gap-2.5 rounded-xl p-2.5 text-left"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-user text-action transition-colors group-hover:bg-action group-hover:text-white"><Icon size={17} /></span><span className="min-w-0"><strong className="block text-xs leading-tight text-ink">{label}</strong><small className="block text-[11px] text-muted">{detail}</small></span></button>)}</div>
    </section>
    <section className="mt-5" aria-label="Food inspiration"><div className="mb-2.5 flex items-end justify-between"><div><p className="overline text-action">Inspired by appetite</p><h2 className="display text-xl text-brand">A few ideas to explore</h2></div><p className="text-[11px] text-muted">Discovery ideas, not offers</p></div>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">{posters.map((poster) => <button key={poster.label} onClick={() => onPrompt(poster.prompt)} className="discovery-poster group relative min-h-32 overflow-hidden rounded-xl text-left"><img src={poster.image} alt="Illustrative food photography" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]" /><span className="poster-shade" /><span className="relative z-10 flex h-full flex-col justify-end p-4 text-white"><span className="text-[10px] font-bold uppercase tracking-[.16em] text-[#f7dbe4]">{poster.eyebrow}</span><span className="display mt-1 text-xl leading-tight">{poster.label}</span><span className="mt-1 flex items-center gap-1 text-[11px] font-semibold">Ask Genie <ArrowUpRight size={12} /></span></span></button>)}</div>
    </section>
    <section className="mt-7"><div className="mb-3"><p className="overline text-muted">From the live catalogue</p><h2 className="display mt-1 text-xl text-brand">Explore nearby</h2></div>{discovery.isLoading && <div className="grid gap-3 sm:grid-cols-3"><div className="skeleton h-32 rounded-xl" /><div className="skeleton h-32 rounded-xl" /><div className="skeleton h-32 rounded-xl" /></div>}{discovery.isError && <p className="text-sm text-muted">The catalogue is taking a moment. You can still ask Genie directly.</p>}{discovery.data && <CatalogueCards restaurants={discovery.data.items.map((entry) => entry.restaurant)} dishes={[]} />}</section>
    <p className="mt-6 text-[11px] text-muted">Photography is illustrative and does not represent these restaurants or their exact dishes.</p>
  </div>;
}
