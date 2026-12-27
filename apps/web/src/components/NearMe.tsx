'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { locate, type LocateProblem } from '~/lib/locate';

/** Asks the browser where the person is (only when pressed) and opens `target` with `{lat}` and `{lng}` filled in. */
export function NearMe({
  target,
  label,
  busyLabel,
  problems,
}: {
  target: string;
  label: string;
  busyLabel: string;
  problems: Record<LocateProblem, string>;
}) {
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'busy' | LocateProblem>('idle');
  const go = async () => {
    setState('busy');
    const at = await locate({ precise: false });
    if ('problem' in at) return setState(at.problem);
    setState('idle');
    // About 100 m: close enough for "near me", and the address stays vague.
    router.push(target.replace('{lat}', at.lat.toFixed(3)).replace('{lng}', at.lng.toFixed(3)));
  };
  return (
    <>
      <button type="button" className="chip" onClick={go} disabled={state === 'busy'}>
        {state === 'busy' ? busyLabel : label}
      </button>
      {state !== 'idle' && state !== 'busy' ? (
        <p className="msg" role="alert">
          {problems[state]}
        </p>
      ) : null}
    </>
  );
}
