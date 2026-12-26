import { useNavigate } from 'react-router-dom';
import { Check, Sparkles } from 'lucide-react';
import { ProfileEditor } from './ProfileEditor';

export function OnboardingPage() {
  const navigate = useNavigate();
  return <div className="workspace-scroll"><div className="mx-auto max-w-3xl px-4 py-8 sm:px-8"><p className="overline text-action">A thoughtful beginning</p><h1 className="display mt-2 text-4xl text-brand">Make Genie yours.</h1><p className="mt-2 text-sm text-muted">Your account is ready. Add your requirements, preferences and delivery location before your first order.</p><div className="my-7 flex items-center gap-2 text-xs font-semibold text-muted"><span className="flex items-center gap-1 rounded-full bg-success/15 px-3 py-1.5 text-success"><Check size={13} /> Account</span><span className="h-px w-6 bg-line" /><span className="rounded-full bg-user px-3 py-1.5 text-brand">Diet & preferences</span><span className="h-px w-6 bg-line" /><span className="flex items-center gap-1 rounded-full bg-surface px-3 py-1.5"><Sparkles size={13} /> Delivery</span></div><ProfileEditor onboarding onComplete={() => navigate('/', { replace: true })} /></div></div>;
}
