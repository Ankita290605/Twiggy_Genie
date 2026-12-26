import { useNavigate } from 'react-router-dom';
import { LogOut, UserRound } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../providers/AuthProvider';
import { ProfileEditor } from './ProfileEditor';

export function ProfilePage() {
  const { session, logout } = useAuth();
  const client = useQueryClient();
  const navigate = useNavigate();
  const signOut = async () => { await logout(); client.clear(); navigate('/login', { replace: true }); };
  return <div className="workspace-scroll"><div className="mx-auto max-w-4xl px-4 py-8 sm:px-8"><p className="overline text-action">The things that make it yours</p><h1 className="display mt-2 text-4xl text-brand">Your profile</h1><p className="mt-2 text-sm text-muted">Keep your strict requirements, preferences and delivery details up to date.</p><div className="surface my-7 flex items-center gap-4 rounded-2xl p-5"><span className="grid size-12 place-items-center rounded-xl bg-user text-action"><UserRound size={22} /></span><div className="min-w-0 flex-1"><p className="font-semibold">{session?.user.name}</p><p className="truncate text-xs text-muted">{session?.user.email}</p></div><button className="btn-outline flex items-center gap-2 rounded-lg px-3 py-2 text-xs" onClick={() => void signOut()}><LogOut size={15} /> Sign out</button></div><ProfileEditor /></div></div>;
}
