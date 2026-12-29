import { notFound } from 'next/navigation';
import { shiftISODate, sofiaISODate, venueName } from '@/lib/format';
import { createPlan } from '~/actions/admin';
import { ActionForm } from '~/components/ActionForm';
import { AdminPlan } from '~/components/AdminPlan';
import { AdminShell, Outcome } from '~/components/AdminShell';
import { Link } from '~/components/Link';
import { PlanDates } from '~/components/PlanDates';
import { adminCall, requireAdmin } from '~/lib/admin';
import { authedCall } from '~/lib/api';
import { getVenue } from '~/lib/data';
import { getI18n } from '~/lib/i18n';
import { privateMeta } from '~/lib/meta';
import { isUuid, one } from '~/lib/routes';

type Props = PageProps<'/[locale]/admin/plans/[venueId]'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.adminPlans.title);

/** Switch on a venue's plan after its invoice was paid (or as a trial), and end one early. */
export default async function VenuePlans({ params, searchParams }: Props) {
  const i18n = await getI18n(params);
  const { t, w, to, locale } = i18n;
  const a = t.adminPlans;
  const { venueId } = await params;
  await requireAdmin(i18n, `/admin/plans/${venueId}`);
  if (!isUuid(venueId)) notFound();
  const query = await searchParams;
  const [venue, { items: plans }] = await Promise.all([
    getVenue(venueId),
    adminCall(authedCall((api) => api.GET('/v1/admin/plans', { params: { query: { venueId } } }))),
  ]);
  const asked = one(query.request);
  const request = asked && isUuid(asked) ? asked : null;
  const unsent = one(query.mail) === 'failed';

  // A new plan starts where the last one ends.
  const today = sofiaISODate();
  const last = plans.filter((p) => p.status !== 'ended').reduce((max, p) => (p.endsOn > max ? p.endsOn : max), '');
  const first = last >= today ? shiftISODate(last, 1) : today;
  return (
    <AdminShell current="plans" title={venueName(venue, locale)} i18n={i18n}>
      {one(query.done) === 'created' ? <Outcome lines={[unsent ? a.emailFailed : a.created]} warning={unsent ? '' : null} /> : null}
      <p className="row">
        <Link href={to(`/venue/${venueId}`)}>{t.admin.openVenue}</Link>
        <Link href={to(`/business/venues/${venueId}`)}>{t.manage.open}</Link>
      </p>
      {plans.length ? (
        <section className="stack">
          <h2>{a.plans}</h2>
          {plans.map((p) => (
            <AdminPlan key={p.id} plan={p} i18n={i18n} />
          ))}
        </section>
      ) : null}
      <section className="card stack narrow">
        <h2>{a.newPlan}</h2>
        {/* A fresh form after each plan. */}
        <ActionForm key={plans.map((p) => p.id + p.status).join()} action={createPlan.bind(null, locale, venueId, request)} submit={a.create} busy={w.form.working}>
          <div className="options">
            {(['invoice', 'trial'] as const).map((s) => (
              <label key={s}>
                <input type="radio" name="source" value={s} defaultChecked={s === 'invoice'} />
                <b>{a.source[s]}</b>
              </label>
            ))}
          </div>
          <PlanDates first={first} today={today} months={one(query.interval) === 'month' ? 1 : 12} words={{ from: a.from, to: a.to, length: a.length }} />
          <fieldset className="stack-sm">
            <legend>{a.highlight}</legend>
            <div className="options tight">
              {(['yes', 'no'] as const).map((x) => (
                <label key={x}>
                  <input type="radio" name="highlight" value={x} defaultChecked={x === 'yes'} />
                  {a[x]}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="field">
            <label htmlFor="note">{a.note}</label>
            <input className="input" id="note" name="note" maxLength={500} />
          </div>
        </ActionForm>
      </section>
    </AdminShell>
  );
}
