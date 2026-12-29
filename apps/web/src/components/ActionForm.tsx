'use client';

import { startTransition, useActionState, useEffect, useRef, type ReactNode } from 'react';
import type { FormAction } from '~/lib/form';

/**
 * A form that posts to a server action, shows its answer and keeps what was
 * typed when something is wrong (React would clear it). Without JavaScript it
 * still posts.
 */
export function ActionForm({
  action,
  submit,
  busy,
  tone = 'primary',
  confirm,
  className = 'stack',
  children,
}: {
  action: FormAction;
  submit: ReactNode;
  /** Shown on the button while the answer is on its way. */
  busy?: string;
  tone?: 'primary' | 'second' | 'link' | 'item';
  /** Asked first, for what can't be undone. */
  confirm?: string;
  className?: string;
  children?: ReactNode;
}) {
  const [state, dispatch, pending] = useActionState(action, {});
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const wrong = new Set(state.fields ?? []);
    let first: HTMLElement | null = null;
    for (const el of form.current?.querySelectorAll<HTMLInputElement>('.input') ?? []) {
      if (wrong.has(el.name)) {
        el.setAttribute('aria-invalid', 'true');
        first ??= el;
      } else el.removeAttribute('aria-invalid');
    }
    first?.focus();
  }, [state]);

  // Back from another site (a payment page) the browser may show this page as
  // it was left, with the button still busy.
  useEffect(() => {
    const again = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload();
    };
    window.addEventListener('pageshow', again);
    return () => window.removeEventListener('pageshow', again);
  }, []);

  return (
    <form
      ref={form}
      className={className}
      action={dispatch}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending || (confirm && !window.confirm(confirm))) return;
        const data = new FormData(e.currentTarget);
        startTransition(() => dispatch(data));
      }}
    >
      {children}
      {state.error ? (
        <p className="msg" role="alert">
          {state.error}
        </p>
      ) : null}
      {state.ok ? (
        <p className="msg good" role="status">
          {state.ok}
        </p>
      ) : null}
      <div>
        <button className={tone === 'link' ? 'link-btn' : tone === 'item' ? 'menu-item' : tone === 'second' ? 'btn second' : 'btn'} disabled={pending}>
          {pending && busy ? busy : submit}
        </button>
      </div>
    </form>
  );
}
