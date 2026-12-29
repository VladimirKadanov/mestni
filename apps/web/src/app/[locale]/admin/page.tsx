import { CreditCard, Flag, Store } from 'lucide-react';
import { AdminShell } from '~/components/AdminShell';
import { Link } from '~/components/Link';
import { getQueues, requireAdmin } from '~/lib/admin';
import { getI18n } from '~/lib/i18n';
import { privateMeta } from '~/lib/meta';

type Props = PageProps<'/[locale]/admin'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.admin.title);

/** What waits for a decision. */
export default async function Admin({ params }: Props) {
  const i18n = await getI18n(params);
  const { t, to } = i18n;
  await requireAdmin(i18n, '/admin');
  const q = await getQueues();
  const cards = [
    { href: '/admin/reports', icon: Flag, title: t.admin.reports, about: t.admin.reportsEntry, count: q.reports.length },
    { href: '/admin/claims', icon: Store, title: t.admin.claims, about: t.admin.claimsEntry, count: q.claims.length },
    { href: '/admin/plans', icon: CreditCard, title: t.adminPlans.title, about: t.adminPlans.entry, count: q.requests.length },
  ];
  return (
    <AdminShell current="" title={t.admin.title} i18n={i18n}>
      <ul className="entries">
        {cards.map(({ href, icon: Icon, title, about, count }) => (
          <li key={href}>
            <Link className="entry" href={to(href)}>
              <Icon size={28} aria-hidden />
              <b>{title}</b>
              <span className="big">{count}</span>
              <span className="quiet">{about}</span>
            </Link>
          </li>
        ))}
      </ul>
    </AdminShell>
  );
}
