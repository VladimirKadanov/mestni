import type { ReactNode } from 'react';
import { Stitch } from './Stitch';

/** Signing in: the form, and beside it (on a computer) an embroidery and what an account is for. */
export function AuthPage({ side, children }: { side: string; children: ReactNode }) {
  return (
    <div className="wrap">
      <div className="auth">
        <div className="auth-form">{children}</div>
        <div className="auth-art">
          <Stitch seed="signin7" ground="pine" />
          <p>{side}</p>
        </div>
      </div>
    </div>
  );
}
