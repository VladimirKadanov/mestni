import type { ReactNode } from 'react';
import { fill } from '@/i18n/translate';
import { longDate } from '@/lib/format';
import type { AdminPlan as Plan } from '@/lib/types';
import { endPlan } from '~/actions/admin';
import type { I18n } from '~/lib/i18n';
import { ActionForm } from './ActionForm';

/** One plan switched on by hand, with ending it early. */
export function AdminPlan({ plan: p, title, i18n }: { plan: Plan; title?: ReactNode; i18n: I18n }) {
  const { t, locale } = i18n;
  const a = t.adminPlans;
  const period = fill(a.period, { from: longDate(p.startsOn, t), to: longDate(p.endsOn, t) });
  return (
    <article className="card stack-sm">
      <div className="row between">
        <h3>{title ?? period}</h3>
        <span className={p.status === 'active' ? 'badge' : 'badge warm'}>{a.status[p.status]}</span>
      </div>
      {title ? <p>{period}</p> : null}
      <p className="small quiet">{[a.source[p.source], p.includesHighlight ? a.highlightIncluded : null, p.note].filter(Boolean).join(' · ')}</p>
      {p.status === 'ended' ? null : (
        <ActionForm action={endPlan.bind(null, locale, p.id)} submit={a.end} tone="link" confirm={`${a.endTitle}\n\n${a.endBody}`} />
      )}
    </article>
  );
}
