import { useEffect, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { MapPin, Navigation, ShieldCheck, Sparkles } from 'lucide-react';
import { api, queryKeys } from '../../lib/api/client';
import { CANONICAL_ALLERGENS, DIET_LABELS, SUPPORTED_CITIES, USER_DIETS } from '../../lib/domain';
import type { Diet } from '../../lib/types';
import { useAuth } from '../../providers/AuthProvider';
import { useWorkspace } from '../../providers/WorkspaceProvider';
import { ThemeSelect } from '../../components/ui/ThemeSelect';

const commaList = (text: string, maximum: number) => [...new Set(text.split(',').map((value) => value.trim()).filter(Boolean))].slice(0, maximum);
export function ProfileEditor({ onboarding = false, onComplete }: { onboarding?: boolean; onComplete?: () => void }) {
  const { session, setProfile } = useAuth();
  const { setPreview } = useWorkspace();
  const client = useQueryClient();
  const profile = session?.profile;
  const [step, setStep] = useState(onboarding ? 1 : 0);
  const [diet, setDiet] = useState<Diet>(profile?.diet ?? 'veg');
  const [allergens, setAllergens] = useState<string[]>(profile?.allergens ?? []);
  const [spice, setSpice] = useState<string>(profile?.preferredSpiceLevel?.toString() ?? '');
  const [budget, setBudget] = useState<string>(profile?.defaultBudget?.toString() ?? '');
  const [cuisines, setCuisines] = useState(profile?.preferredCuisines.join(', ') ?? '');
  const [dislikes, setDislikes] = useState(profile?.dislikedIngredients.join(', ') ?? '');
  const [city, setCity] = useState(profile?.city ?? '');
  const [address, setAddress] = useState(profile?.deliveryAddress ?? '');
  const [coordinates, setCoordinates] = useState<{ latitude: number; longitude: number } | null>(profile?.locationSource === 'user' && profile.latitude !== null && profile.longitude !== null ? { latitude: profile.latitude, longitude: profile.longitude } : null);
  const [locationNew, setLocationNew] = useState(false);
  const [addressConfirmed, setAddressConfirmed] = useState(false);
  const [locationBusy, setLocationBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  useEffect(() => { if (profile) { setDiet(profile.diet); setAllergens(profile.allergens); setCity(profile.city ?? ''); setAddress(profile.deliveryAddress ?? ''); } }, [profile?.userId]);
  const detectLocation = () => {
    setError('');
    if (!navigator.geolocation) { setError('This browser does not provide location. Enter your city and address manually.'); return; }
    setLocationBusy(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { setCoordinates({ latitude: Number(coords.latitude.toFixed(6)), longitude: Number(coords.longitude.toFixed(6)) }); setLocationNew(true); setLocationBusy(false); setAddressConfirmed(false); },
      (reason) => { setLocationBusy(false); setError(reason.code === 1 ? 'Location permission was denied. You can enter your address manually.' : reason.code === 3 ? 'Location timed out. Enter your address manually or try again.' : 'Location is unavailable. Enter your address manually.'); },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 0 },
    );
  };
  const save = async (event: FormEvent) => {
    event.preventDefault(); setError(''); setSuccess('');
    if (!profile) return;
    const preferenceInput = { diet, allergens, preferredSpiceLevel: spice === '' ? null : Number(spice), defaultBudget: budget === '' ? null : Number(budget), preferredCuisines: commaList(cuisines, 10), dislikedIngredients: commaList(dislikes, 20) };
    const locationChanged = city !== (profile.city ?? '') || address.trim() !== (profile.deliveryAddress ?? '');
    const locationInput = { city: city || null, deliveryAddress: address.trim() || null, ...(locationNew && coordinates ? { latitude: coordinates.latitude, longitude: coordinates.longitude } : locationChanged ? { latitude: null, longitude: null } : {}) };
    if ((step === 2 || !onboarding) && address.trim() && !city) { setError('Choose a supported city for this address.'); return; }
    if ((step === 2 || !onboarding) && address.trim() && !addressConfirmed && (locationChanged || locationNew)) { setError('Please confirm the delivery address before saving it.'); return; }
    if (budget && (!Number.isFinite(Number(budget)) || Number(budget) < 0 || Number(budget) > 999999)) { setError('Enter a valid budget.'); return; }
    setBusy(true);
    try {
      const input = onboarding ? step === 1 ? preferenceInput : locationInput : { ...preferenceInput, ...locationInput };
      const result = await api.updateProfile(input);
      setProfile(result.profile); client.setQueryData(queryKeys.profile, { profile: result.profile });
      setPreview(null);
      void client.invalidateQueries({ queryKey: queryKeys.cart });
      setLocationNew(false);
      if (onboarding && step === 1) setStep(2);
      else if (onboarding) onComplete?.();
      else setSuccess('Your profile has been updated. Any previous checkout preview must be reviewed again.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save your profile.'); }
    finally { setBusy(false); }
  };
  return <form onSubmit={(event) => void save(event)} className="space-y-6">
    {(!onboarding || step === 1) && <section className="surface rounded-2xl p-5 sm:p-6"><div className="mb-5 flex items-center gap-2"><ShieldCheck className="text-action" size={19} /><div><h2 className="text-lg font-semibold">Diet and safety</h2><p className="text-xs text-muted">Strict requirements are enforced by the backend.</p></div></div>
      <label className="block text-sm font-semibold">Dietary requirement<select className="field mt-2" value={diet} onChange={(event) => setDiet(event.target.value as Diet)}>{USER_DIETS.map((value) => <option value={value} key={value}>{DIET_LABELS[value]}</option>)}</select></label>
      <fieldset className="mt-5"><legend className="text-sm font-semibold">Allergens to avoid</legend><p className="mt-1 text-xs text-muted">Select only known allergens. An unselected allergen is not assumed safe.</p><div className="mt-3 flex flex-wrap gap-2">{CANONICAL_ALLERGENS.map((allergen) => <label key={allergen} className={`cursor-pointer rounded-lg border px-3 py-2 text-xs font-semibold ${allergens.includes(allergen) ? 'border-action bg-user text-brand' : 'border-line text-muted'}`}><input type="checkbox" className="sr-only" checked={allergens.includes(allergen)} onChange={(event) => setAllergens(event.target.checked ? [...allergens, allergen] : allergens.filter((item) => item !== allergen))} />{allergen.replace('_', ' ')}</label>)}</div></fieldset>
    </section>}
    {(!onboarding || step === 1) && <section className="surface rounded-2xl p-5 sm:p-6"><div className="mb-5 flex items-center gap-2"><Sparkles className="text-action" size={19} /><div><h2 className="text-lg font-semibold">Flexible preferences</h2><p className="text-xs text-muted">These guide suggestions. They are different from strict allergen rules.</p></div></div><div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold">Preferred spice level<select className="field mt-2" value={spice} onChange={(event) => setSpice(event.target.value)}><option value="">No preference</option>{[0, 1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value} / 5</option>)}</select></label><label className="text-sm font-semibold">Default meal budget (₹)<input className="field mt-2" type="number" min="0" step="0.01" value={budget} onChange={(event) => setBudget(event.target.value)} placeholder="Optional" /></label></div><div className="mt-4 grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold">Favourite cuisines<input className="field mt-2" value={cuisines} onChange={(event) => setCuisines(event.target.value)} placeholder="Indian, Italian" /><span className="mt-1 block text-xs font-normal text-muted">Separate with commas, up to 10.</span></label><label className="text-sm font-semibold">Disliked ingredients<input className="field mt-2" value={dislikes} onChange={(event) => setDislikes(event.target.value)} placeholder="Coriander, olives" /><span className="mt-1 block text-xs font-normal text-muted">Best effort: menus may lack full ingredient lists.</span></label></div></section>}
    {(!onboarding || step === 2) && <section className="surface rounded-2xl p-5 sm:p-6"><div className="mb-5 flex items-center gap-2"><MapPin className="text-action" size={19} /><div><h2 className="text-lg font-semibold">Delivery location</h2><p className="text-xs text-muted">Coordinates help estimate travel time; they do not supply a postal address.</p></div></div><div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold">City<select className="field mt-2" value={city} onChange={(event) => { setCity(event.target.value); setCoordinates(null); setLocationNew(false); setAddressConfirmed(false); }}><option value="">Choose a city</option>{SUPPORTED_CITIES.map((value) => <option key={value} value={value}>{value}</option>)}</select></label><div><span className="block text-sm font-semibold">Current location (optional)</span><button type="button" onClick={detectLocation} disabled={locationBusy} className="btn-outline mt-2 flex w-full items-center justify-center gap-2 rounded-lg px-3 py-3 text-sm"><Navigation size={16} /> {locationBusy ? 'Locating…' : 'Use my current location'}</button></div></div>{locationNew && coordinates && <p className="mt-3 text-xs text-success">Coordinates captured. Please verify the city and enter your address below.</p>}<label className="mt-4 block text-sm font-semibold">Delivery address<textarea className="field mt-2 min-h-24" maxLength={500} value={address} onChange={(event) => { setAddress(event.target.value); setCoordinates(null); setLocationNew(false); setAddressConfirmed(false); }} placeholder="Flat, street and nearby landmark" /></label><label className="mt-3 flex items-start gap-2 text-xs text-muted"><input className="mt-0.5 accent-action" type="checkbox" checked={addressConfirmed} onChange={(event) => setAddressConfirmed(event.target.checked)} /> I confirm this is the address where I want food delivered.</label></section>}
    {!onboarding && <section className="surface flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5"><div><h2 className="font-semibold">Appearance</h2><p className="mt-1 text-xs text-muted">Saved on this device.</p></div><ThemeSelect /></section>}
    {error && <p role="alert" className="rounded-lg bg-error/10 p-3 text-sm text-error">{error}</p>}{success && <p role="status" className="rounded-lg bg-success/10 p-3 text-sm text-success">{success}</p>}
    <div className="flex flex-wrap items-center justify-between gap-3"><button type="button" className="btn-plain rounded-lg px-3 py-2 text-sm" onClick={() => onboarding ? step === 1 ? setStep(2) : onComplete?.() : window.scrollTo({ top: 0, behavior: 'smooth' })}>{onboarding ? step === 1 ? 'Skip optional preferences' : 'Add location later' : 'Back to top'}</button><button type="submit" disabled={busy} className="btn-primary rounded-xl px-6 py-3 font-semibold">{busy ? 'Saving…' : onboarding ? step === 1 ? 'Continue to location' : 'Save and start exploring' : 'Save profile'}</button></div>
  </form>;
}
