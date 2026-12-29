'use client';

import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { fill } from '@/i18n/translate';

export interface ShownPhoto {
  id: string;
  thumb: string;
  large: string;
  /** What screen readers hear. */
  alt: string;
  /** Under the photo in the viewer, e.g. "от Мария". */
  caption?: string;
}

export interface PhotoWords {
  photoOf: string;
  close: string;
  previous: string;
  next: string;
}

/**
 * Photos in a grid; pressing one opens it over the whole screen, where people
 * swipe or use the arrows. Each is a plain link to the picture, so they open
 * without JavaScript and in a new tab too.
 */
export function Photos({ photos, words, className = '' }: { photos: readonly ShownPhoto[]; words: PhotoWords; className?: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const from = useRef<HTMLElement>(null);
  const show = (e: MouseEvent<HTMLAnchorElement>, i: number) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    from.current = e.currentTarget;
    setOpen(i);
  };
  return (
    <>
      <div className={`photos ${className}`}>
        {photos.map((p, i) => (
          <a key={p.id} href={p.large} onClick={(e) => show(e, i)}>
            <img src={i === 0 && className.includes('mosaic') ? p.large : p.thumb} alt={p.alt} loading={className.includes('mosaic') ? undefined : 'lazy'} />
          </a>
        ))}
      </div>
      {open == null ? null : (
        <Viewer
          photos={photos}
          start={open}
          words={words}
          onClose={() => {
            setOpen(null);
            from.current?.focus();
          }}
        />
      )}
    </>
  );
}

function Viewer({ photos, start, words, onClose }: { photos: readonly ShownPhoto[]; start: number; words: PhotoWords; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(start);
  const last = photos.length - 1;

  const go = (to: number, behavior: ScrollBehavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth') => {
    const el = track.current;
    if (el && to >= 0 && to <= last) el.scrollTo({ left: to * el.clientWidth, behavior });
  };

  useEffect(() => {
    box.current?.showModal();
    go(start, 'instant');
    const page = document.documentElement.style;
    page.overflow = 'hidden';
    // Turning the phone changes the width: stay on the same photo.
    const turn = () => {
      const el = track.current;
      if (el) el.scrollTo({ left: shown.current * el.clientWidth, behavior: 'instant' });
    };
    window.addEventListener('resize', turn);
    return () => {
      page.overflow = '';
      window.removeEventListener('resize', turn);
    };
  }, []);

  const shown = useRef(start);
  const scrolled = () => {
    const el = track.current!;
    const at = Math.round(el.scrollLeft / el.clientWidth);
    if (at === shown.current || !photos[at]) return;
    shown.current = at;
    setCurrent(at);
  };

  const count = fill(words.photoOf, { index: current + 1, total: photos.length });
  return (
    <dialog
      ref={box}
      className="viewer"
      aria-label={count}
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') go(current + 1);
        else if (e.key === 'ArrowLeft') go(current - 1);
        else return;
        e.preventDefault();
      }}
    >
      <div className="viewer-bar">
        <p aria-live="polite">{count}</p>
        <button className="round" onClick={() => box.current?.close()} aria-label={words.close}>
          <X aria-hidden />
        </button>
      </div>
      <div className="viewer-track" ref={track} onScroll={scrolled}>
        {photos.map((p, i) => (
          <div key={p.id}>
            {/* The neighbours are ready before the swipe; the rest wait. */}
            <img src={Math.abs(i - current) <= 1 ? p.large : p.thumb} alt={p.alt} />
          </div>
        ))}
      </div>
      <div className="viewer-bar">
        <button className="round" onClick={() => go(current - 1)} disabled={current === 0} aria-label={words.previous}>
          <ChevronLeft aria-hidden />
        </button>
        <p>{photos[current]?.caption}</p>
        <button className="round" onClick={() => go(current + 1)} disabled={current === last} aria-label={words.next}>
          <ChevronRight aria-hidden />
        </button>
      </div>
    </dialog>
  );
}
