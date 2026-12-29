'use client';

import Form from 'next/form';
import type { ReactNode } from 'react';

/** A form of filters: a new choice in a list shows at once, typed text when it is sent. */
export function AutoForm({ action, className, search = false, children }: { action: string; className?: string; search?: boolean; children: ReactNode }) {
  return (
    <Form
      action={action}
      className={className}
      role={search ? 'search' : undefined}
      onChange={(e) => {
        if (!(e.target instanceof HTMLSelectElement)) return;
        // Another city: "near me" was about the last one.
        if (e.target.name === 'city') for (const el of e.currentTarget.querySelectorAll<HTMLInputElement>('[data-near]')) el.disabled = true;
        e.currentTarget.requestSubmit();
      }}
    >
      {children}
    </Form>
  );
}
