'use client';

import { usePathname } from 'next/navigation';
import { strings } from '@/i18n/strings';
import { Stitch } from './Stitch';
import { href, splitLocale } from '~/lib/routes';
import { webStrings } from '~/lib/strings';

/** Error pages get no params from Next, so the language comes from the address. */
export function Problem({ kind, retry }: { kind: 'error' | 'missing'; retry?: () => void }) {
  const { locale } = splitLocale(usePathname());
  const w = webStrings[locale].error;
  return (
    <div className="wrap reading">
      <div className="empty">
        <Stitch seed={kind} />
      <h1>{kind === 'missing' ? w.notFoundTitle : w.title}</h1>
      <p>{kind === 'missing' ? w.notFoundBody : w.body}</p>
      <div className="row">
        {retry ? (
          <button className="btn" onClick={retry}>
            {strings[locale].common.retry}
          </button>
        ) : null}
        <a className={retry ? undefined : 'btn'} href={href(locale, '/')}>
          {w.home}
        </a>
      </div>
      </div>
    </div>
  );
}
