import { useEffect, useRef, type PropsWithChildren } from 'react';
import { X } from 'lucide-react';

export function Dialog({ open, onClose, title, children, drawer = false }: PropsWithChildren<{ open: boolean; onClose: () => void; title: string; drawer?: boolean }>) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return <dialog ref={ref} onCancel={(event) => { event.preventDefault(); onClose(); }} className={`dialog-panel p-0 backdrop:bg-black/60 ${drawer ? 'drawer-panel' : ''}`} aria-label={title}>
    <div className={drawer ? 'flex min-h-full flex-col' : ''}>
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-surface px-5 py-4">
        <h2 className="display text-2xl text-brand">{title}</h2><button className="btn-plain rounded-lg p-2" aria-label={`Close ${title}`} onClick={onClose}><X size={19} /></button>
      </header>
      {children}
    </div>
  </dialog>;
}
