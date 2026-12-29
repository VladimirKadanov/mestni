import { CalendarDays, FileCheck, Heart, ShieldCheck, Store, UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Me } from '@/lib/types';
import type { I18n } from '~/lib/i18n';
import { Shell } from './Shell';

export type AccountPage = 'profile' | 'lists' | 'reservations' | 'claims';

export function AccountShell({ me, current, i18n, children }: { me: Me; current: AccountPage; i18n: I18n; children: ReactNode }) {
  const { t, w, to } = i18n;
  return (
    <Shell
      title={me.displayName ?? t.profile.title}
      label={w.nav.account}
      items={[
        { href: to('/profile'), label: t.profile.title, icon: UserRound, current: current === 'profile' },
        { href: to('/lists'), label: t.lists.title, icon: Heart, current: current === 'lists' },
        { href: to('/reservations'), label: t.reservations.mine, icon: CalendarDays, current: current === 'reservations' },
        { href: to('/profile/claims'), label: t.myClaims.title, icon: FileCheck, current: current === 'claims' },
        ...(me.ownedVenues.length ? [{ href: to('/business'), label: w.business.yourVenues, icon: Store, current: false }] : []),
        ...(me.role === 'admin' ? [{ href: to('/admin'), label: t.admin.title, icon: ShieldCheck, current: false }] : []),
      ]}
    >
      {children}
    </Shell>
  );
}
