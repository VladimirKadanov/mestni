import { fill } from '@/i18n/translate';
import { venueName } from '@/lib/format';
import { dismissRequest } from '~/actions/admin';
import { ActionForm } from '~/components/ActionForm';
import { AdminPlan } from '~/components/AdminPlan';
import { AdminShell, Outcome } from '~/components/AdminShell';
import { Link } from '~/components/Link';
import { adminCall, getQueues, requireAdmin } from '~/lib/admin';
import { authedCall } from '~/lib/api';
import { money } from '~/lib/billing';
import { getI18n } from '~/lib/i18n';
import { privateMeta } from '~/lib/meta';
import { one, withQuery } from '~/lib/routes';

type Props = PageProps<'/[locale]/admin/plans'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.adminPlans.title);

/** Venues waiting for an invoice, then every plan switched on by hand. */
export default async function Plans({ params, searchParams }: Props) {
  const i18n = await getI18n(params);
  const { t, w, to, locale } = i18n;
  const a = t.adminPlans;
  await requireAdmin(i18n, '/admin/plans');
  const [{ requests }, { items: plans }] = await Promise.all([getQueues(), adminCall(authedCall((api) => api.GET('/v1/admin/plans')))]);
  return (
    <AdminShell current="plans" title={a.title} i18n={i18n}>
      {one((await searchParams).done) === 'dismissed' ? <Outcome lines={[a.dismissed]} /> : null}
      <section className="stack">
        <h2>{a.requests}</h2>
        {requests.length ? null : <p>{a.requestsEmpty}</p>}
        {requests.map((r) => {
          const facts: [string, string | null][] = [
            [a.wants, fill(r.interval === 'year' ? a.year : a.month, { price: money(r.amountCents, 'EUR', locale) })],
            [a.company, r.companyName],
            [a.eik, r.eik],
            [a.vat, r.vatNumber],
            [a.address, r.address],
            [a.invoiceEmail, r.email],
          ];
          return (
            <article key={r.id} className="card stack">
              <h3>
                <Link href={to(`/venue/${r.venue.id}`)}>{venueName(r.venue, locale)}</Link>
              </h3>
              <dl className="kv cols">
                {facts.map(([label, value]) =>
                  value ? (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ) : null,
                )}
              </dl>
              <p>
                <Link className="btn" href={to(withQuery(`/admin/plans/${r.venue.id}`, { request: r.id, interval: r.interval }))}>
                  {a.paid}
                </Link>
              </p>
              <details>
                <summary>{a.dismiss}</summary>
                <div className="under">
                  <ActionForm action={dismissRequest.bind(null, locale, r.id)} submit={a.dismiss} busy={w.form.working} tone="second">
                    <div className="field">
                      <label htmlFor={`note-${r.id}`}>{a.dismissNote}</label>
                      <textarea className="input short" id={`note-${r.id}`} name="note" maxLength={500} required aria-describedby={`hint-${r.id}`} />
                      <p className="small quiet" id={`hint-${r.id}`}>
                        {a.dismissHint}
                      </p>
                    </div>
                  </ActionForm>
                </div>
              </details>
            </article>
          );
        })}
      </section>
      <section className="stack">
        <h2>{a.plans}</h2>
        <p className="quiet">{w.admin.howTo}</p>
        {plans.length ? null : <p>{a.plansEmpty}</p>}
        {plans.map((p) => (
          <AdminPlan key={p.id} plan={p} i18n={i18n} title={<Link href={to(`/admin/plans/${p.venue.id}`)}>{venueName(p.venue, locale)}</Link>} />
        ))}
      </section>
    </AdminShell>
  );
}
