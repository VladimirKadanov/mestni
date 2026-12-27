'use client';

import { useActionState } from 'react';
import type { FormAction } from '~/lib/form';

export function ToggleForm({ on, action, label, onText }: { on: boolean; action: FormAction; label: string; onText: string }) {
  const [state, dispatch, pending] = useActionState(action, {});
  return (
    <form action={dispatch}>
      <button className="check" aria-pressed={on} disabled={pending}>
        {label}
        {on ? <span className="small">{onText}</span> : null}
      </button>
      {state.error ? (
        <p className="msg" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
