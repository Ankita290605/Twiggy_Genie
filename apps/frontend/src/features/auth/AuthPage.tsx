import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, ArrowRight, Sparkles, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../providers/AuthProvider';
import { editorialImages } from '../../lib/food-images';

export function AuthPage({ mode }: { mode: 'login' | 'signup' }) {
  const { session, login, signup } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (session) return <Navigate to="/" replace />;
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError(''); setBusy(true);
    try {
      if (mode === 'signup') { await signup(name.trim(), email.trim(), password); navigate('/onboarding'); }
      else { await login(email.trim(), password); navigate('/'); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Please try again.'); }
    finally { setBusy(false); }
  };
  return <main className="grid min-h-dvh bg-app lg:grid-cols-[minmax(0,1.06fr)_minmax(420px,.94fr)]">
    <section className="relative hidden overflow-hidden bg-[#24151d] text-white lg:block">
      <img className="absolute inset-0 h-full w-full object-cover opacity-70" src={editorialImages.hero} alt="Illustrative Indian restaurant dish" />
      <div className="absolute inset-0 bg-gradient-to-r from-[#25121ddd] via-[#25121d77] to-transparent" />
      <div className="relative flex h-full min-h-[760px] flex-col justify-between p-12 xl:p-16">
        <div className="flex items-center gap-3 text-xl font-bold tracking-tight"><span className="grid size-11 place-items-center rounded-xl bg-[#8E3154]"><Sparkles size={22} /></span> twiggy<span className="font-normal text-[#f1c9d6]">genie</span></div>
        <div className="entrance-rise max-w-xl">
          <span className="overline text-[#f0bbcd]">A more thoughtful way to eat</span>
          <h1 className="display mt-5 text-6xl leading-[1.04] xl:text-7xl">Crave better.<br /><em className="font-normal text-[#f3c4d4]">Every day.</em></h1>
          <p className="mt-6 max-w-md text-lg leading-relaxed text-white/85">A personal food concierge that understands your tastes, respects your requirements and helps you order with confidence.</p>
        </div>
        <p className="flex items-center gap-2 text-sm text-white/75"><ShieldCheck size={17} /> Your preferences stay yours. Every order waits for your approval.</p>
      </div>
    </section>
    <section className="flex min-h-dvh items-center justify-center px-6 py-12 sm:px-12">
      <div className="w-full max-w-[430px]">
        <div className="mb-12 flex items-center gap-3 text-xl font-bold text-brand lg:hidden"><span className="grid size-10 place-items-center rounded-xl bg-action text-white"><Sparkles size={19} /></span> twiggy<span className="font-normal">genie</span></div>
        <div className="overline text-action">Your table awaits</div>
        <h2 className="display mt-3 text-[2.8rem] leading-tight text-brand">{mode === 'login' ? 'Welcome back.' : 'Meet your new favourite way to eat.'}</h2>
        <p className="mt-3 text-muted">{mode === 'login' ? 'Sign in to continue your food journey.' : 'Create an account, then tell Genie what matters to you.'}</p>
        <form onSubmit={submit} className="mt-9 space-y-5">
          {mode === 'signup' && <label className="block text-sm font-semibold">Full name<input className="field mt-2" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} minLength={1} maxLength={120} required placeholder="Your name" /></label>}
          <label className="block text-sm font-semibold">Email address<input className="field mt-2" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required placeholder="you@example.com" /></label>
          <label className="block text-sm font-semibold">Password<div className="relative mt-2"><input className="field pr-12" type={visible ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} minLength={mode === 'signup' ? 8 : 1} required placeholder="Enter your password" /><button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-muted hover:text-brand" onClick={() => setVisible(!visible)} aria-label={visible ? 'Hide password' : 'Show password'}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></label>
          {mode === 'signup' && <p className="text-xs text-muted">Use at least eight characters. Your password is never shown again.</p>}
          {error && <p role="alert" className="rounded-lg border border-error/30 bg-error/10 px-3 py-2 text-sm text-error">{error}</p>}
          <button disabled={busy} className="btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3.5 font-semibold">{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}<ArrowRight size={18} /></button>
        </form>
        <p className="mt-7 text-center text-sm text-muted">{mode === 'login' ? 'New to Twiggy Genie?' : 'Already have an account?'} <Link className="font-semibold text-action underline-offset-4 hover:underline" to={mode === 'login' ? '/signup' : '/login'}>{mode === 'login' ? 'Create an account' : 'Sign in'}</Link></p>
        <p className="mt-12 border-t border-line pt-5 text-xs leading-relaxed text-muted">Food images are illustrative. Restaurant details, prices and availability come from the live catalogue.</p>
      </div>
    </section>
  </main>;
}
