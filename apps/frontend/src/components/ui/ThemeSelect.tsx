import { Moon, Sun, Monitor } from 'lucide-react';
import { useTheme } from '../../providers/ThemeProvider';
import type { ThemeChoice } from '../../lib/types';

export function ThemeSelect() {
  const { choice, setChoice } = useTheme();
  return <div className="flex gap-1 rounded-xl border border-line bg-surface p-1" role="group" aria-label="Theme preference">
    {([['light', Sun], ['dark', Moon], ['system', Monitor]] as const).map(([value, Icon]) => <button key={value} type="button" onClick={() => setChoice(value as ThemeChoice)} title={`${value} theme`} aria-label={`${value} theme`} aria-pressed={choice === value} className={`rounded-lg p-2 ${choice === value ? 'bg-user text-brand' : 'text-muted hover:text-brand'}`}><Icon size={16} /></button>)}
  </div>;
}
