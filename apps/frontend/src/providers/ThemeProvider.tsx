import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import type { ThemeChoice } from '../lib/types';

const ThemeContext = createContext<{ choice: ThemeChoice; setChoice: (choice: ThemeChoice) => void } | null>(null);
const KEY = 'twiggy-theme';
export function storedTheme(): ThemeChoice {
  try { const value = localStorage.getItem(KEY); return value === 'dark' || value === 'system' ? value : 'light'; }
  catch { return 'light'; }
}
export function ThemeProvider({ children }: PropsWithChildren) {
  const [choice, setChoice] = useState<ThemeChoice>(storedTheme);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => { document.documentElement.dataset.theme = choice === 'system' ? media.matches ? 'dark' : 'light' : choice; };
    apply();
    media.addEventListener('change', apply);
    try { localStorage.setItem(KEY, choice); } catch { /* Theme still works without storage. */ }
    return () => media.removeEventListener('change', apply);
  }, [choice]);
  return <ThemeContext.Provider value={{ choice, setChoice }}>{children}</ThemeContext.Provider>;
}
export function useTheme() { const value = useContext(ThemeContext); if (!value) throw new Error('ThemeProvider missing'); return value; }
