'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';

/** A button that opens a small panel. Works without JavaScript; with it, closes on Escape, a click elsewhere, and after going to another page. */
export function Menu({ label, name, className = '', children }: { label: ReactNode; /** Said by screen readers instead of `label`. */ name?: string; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDetailsElement>(null);
  const place = `${usePathname()}?${useSearchParams()}`;
  useEffect(() => {
    if (box.current) box.current.open = false;
  }, [place]);
  useEffect(() => {
    const away = (e: Event) => {
      if (box.current?.open && !box.current.contains(e.target as Node)) box.current.open = false;
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !box.current?.open) return;
      box.current.open = false;
      box.current.querySelector('summary')?.focus();
    };
    document.addEventListener('click', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('click', away);
      document.removeEventListener('keydown', esc);
    };
  }, []);
  return (
    <details ref={box} className={`menu ${className}`}>
      <summary aria-label={name}>{label}</summary>
      <div>{children}</div>
    </details>
  );
}
