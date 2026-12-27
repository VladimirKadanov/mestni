import { redirect } from 'next/navigation';
import { fill } from '@/i18n/translate';
import { longDate, sofiaISODate, venueName } from '@/lib/format';
import { askForInvoice, manageBilling, payByCard, withdrawInvoice } from '~/actions/billing';
import { ActionForm } from '~/components/ActionForm';
import { Link } from '~/components/Link';
import { WaitForPlan } from '~/components/WaitForPlan';
import { authedCall, publicCall, requireMe } from '~/lib/api';
import { money } from '~/lib/billing';
import { getVenue } from '~/lib/data';
import { getI18n } from '~/lib/i18n';
import { privateMeta } from '~/lib/meta';
import { one } from '~/lib/routes';

type Props = PageProps<'/[locale]/business/venues/[id]/plan'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).w.plan.title);

export default async function Plan({ params, searchParams }: Props) {
  const { t, w, to, locale } = await getI18n(params);
  const p = w.plan;
  const { id } = await params;
  const me = await requireMe(locale, `/business/venues/${id}/plan`);
  const v = await getVenue(id);
  if (!v.viewer.isOwner && me.role !== 'admin') redirect(to(`/venue/${v.id}`));
  const [plans, s] = await Promise.all([
    publicCall((api) => api.GET('/v1/plans')),
    authedCall((api) => api.GET('/v1/venues/{venueId}/subscription', { params: { path: { venueId: v.id } } })),
  ]);
  const checkout = one((await searchParams).checkout);
  const day = (iso: string) => longDate(iso.slice(0, 10), t);
  const byCard = s.source === 'card' && s.status !== 'none' && s.status !== 'canceled';
  const canBuy = !s.plan && !byCard;

  const choose = (
    <fieldset className="stack-sm">
      <legend>{p.period}</legend>
      <div className="options">
        {plans.prices.map(({ interval, amountCents }, i) => (
          <label key={interval}>
            <input type="radio" name="interval" value={interval} defaultChecked={i === 0} required />
            <b>{p.intervals[interval]}</b>
            <span>{fill(p.per[interval], { price: money(amountCents, plans.currency, locale) })}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );

  return (
    <div className="wrap reading stack-lg">
      <header className="stack-sm">
        <p className="crumbs">
          <Link href={to('/business')}>{w.business.title}</Link>
          {' / '}
          <Link href={to(`/venue/${v.id}`)}>{venueName(v, locale)}</Link>
        </p>
        <h1>{p.title}</h1>
        {checkout === 'success' ? (
          s.plan ? (
            <p className="msg good" role="status">
              {p.paid}
            </p>
          ) : (
            <WaitForPlan waiting={p.waiting} slow={p.slow} />
          )
        ) : null}
        {checkout === 'cancelled' && canBuy ? <p className="msg">{p.cancelled}</p> : null}
      </header>

      <section className="card stack" aria-labelledby="now">
        <h2 id="now">{p.now}</h2>
        {s.status === 'past_due' ? <p className="msg">{p.pastDue}</p> : null}
        {s.plan ? (
          <div className="stack-sm">
            <p>
              <b>{fill(s.plan.startsOn > sofiaISODate() ? p.startsOn : p.active, { date: day(s.plan.startsOn > sofiaISODate() ? s.plan.startsOn : s.plan.endsOn) })}</b>
            </p>
            {s.source ? <p className="quiet">{p.source[s.source]}</p> : null}
            {byCard && s.currentPeriodEnd && s.status === 'active' ? (
              <p>{fill(s.cancelAtPeriodEnd ? p.ends : p.renews, { date: day(s.currentPeriodEnd) })}</p>
            ) : null}
            {s.source === 'card' && !s.cancelAtPeriodEnd ? null : <p className="quiet">{p.after}</p>}
          </div>
        ) : (
          <p>{p.none}</p>
        )}
        {s.canManageBilling ? (
          <ActionForm action={manageBilling.bind(null, locale, v.id)} submit={p.manage} tone="second" />
        ) : byCard ? (
          <p className="quiet">{p.manageElsewhere}</p>
        ) : null}
        {s.invoiceRequest ? (
          <div className="stack-sm">
            <p className="msg good">
              {fill(p.invoiceSent, {
                company: s.invoiceRequest.companyName,
                period: p.invoicePeriods[s.invoiceRequest.interval],
                email: s.invoiceRequest.email,
              })}
            </p>
            {plans.cardPayments && v.viewer.isOwner ? <p className="quiet">{p.withdrawForCard}</p> : null}
            {v.viewer.isOwner ? (
              <ActionForm action={withdrawInvoice.bind(null, locale, v.id)} submit={p.withdraw} tone="link" confirm={p.withdrawConfirm} />
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="stack-sm">
        <h2>{p.paidTitle}</h2>
        <ul className="ticks">
          {p.includes.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
        <p className="quiet">{p.fair}</p>
      </section>

      {/* An open invoice request blocks card payment. While Stripe confirms a payment, don't invite a second one. */}
      {canBuy && v.viewer.isOwner && checkout !== 'success' ? (
        <>
          {plans.cardPayments && !s.invoiceRequest ? (
            <section className="card stack" aria-labelledby="card">
              <h2 id="card">{p.cardTitle}</h2>
              <p>{p.cardBody}</p>
              <ActionForm action={payByCard.bind(null, locale, v.id)} submit={p.cardSubmit} busy={w.form.working}>
                {choose}
              </ActionForm>
            </section>
          ) : null}
          {s.invoiceRequest ? null : (
            <section className="card stack" aria-labelledby="invoice">
              <h2 id="invoice">{p.invoiceTitle}</h2>
              <p>{p.invoiceBody}</p>
              <ActionForm action={askForInvoice.bind(null, locale, v.id)} submit={p.invoiceSubmit} busy={w.form.working} tone={plans.cardPayments ? 'second' : 'primary'}>
                {choose}
                <div className="field">
                  <label htmlFor="companyName">{p.company}</label>
                  <input className="input" id="companyName" name="companyName" autoComplete="organization" maxLength={200} required />
                </div>
                <div className="field">
                  <label htmlFor="eik">{p.eik}</label>
                  <input className="input" id="eik" name="eik" inputMode="numeric" maxLength={20} required aria-describedby="eik-hint" />
                  <p className="small quiet" id="eik-hint">
                    {p.eikHint}
                  </p>
                </div>
                <div className="field">
                  <label htmlFor="vatNumber">{p.vat}</label>
                  <input className="input" id="vatNumber" name="vatNumber" maxLength={20} />
                </div>
                <div className="field">
                  <label htmlFor="address">{p.address}</label>
                  <input className="input" id="address" name="address" autoComplete="street-address" maxLength={300} required />
                </div>
                <div className="field">
                  <label htmlFor="email">{p.email}</label>
                  <input className="input" id="email" name="email" type="email" autoComplete="email" maxLength={254} defaultValue={me.email ?? ''} required />
                </div>
              </ActionForm>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
