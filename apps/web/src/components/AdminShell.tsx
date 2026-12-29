import { CreditCard, Flag, LayoutDashboard, Store } from 'lucide-react';
import type { ReactNode } from 'react';
import { getQueues } from '~/lib/admin';
import type { I18n } from '~/lib/i18n';
import { Shell } from './Shell';

export type AdminPage = '' | 'reports' | 'claims' | 'plans';

export async function AdminShell({ current, title, i18n, children }: { current: AdminPage; title: string; i18n: I18n; children: ReactNode }) {
  const { t, w, to } = i18n;
  const q = await getQueues();
  return (
    <Shell
      title={t.admin.title}
      label={t.admin.title}
      items={[
        { href: to('/admin'), label: w.admin.overview, icon: LayoutDashboard, current: current === '' },
        { href: to('/admin/reports'), label: t.admin.reports, icon: Flag, current: current === 'reports', count: q.reports.length },
        { href: to('/admin/claims'), label: t.admin.claims, icon: Store, current: current === 'claims', count: q.claims.length },
        { href: to('/admin/plans'), label: t.adminPlans.title, icon: CreditCard, current: current === 'plans', count: q.requests.length },
      ]}
    >
      <h1>{title}</h1>
      {children}
    </Shell>
  );
}

/** How the last decision went, after what it was about has left the page. */
export function Outcome({ lines, warning }: { lines: readonly string[]; warning?: string | null }) {
  if (!lines.length) return null;
  return (
    <div className={warning != null ? 'msg' : 'msg good'} role="status">
      <p>{lines.join(' ')}</p>
      {warning ? <p>{warning}</p> : null}
    </div>
  );
}
