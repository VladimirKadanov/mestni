import type { Metadata } from 'next';
import { fill } from '@/i18n/translate';
import { venueName } from '@/lib/format';
import { Link } from '~/components/Link';
import { getMe, publicCall, signInHref } from '~/lib/api';
import { money } from '~/lib/billing';
import { getI18n } from '~/lib/i18n';
import { pageMeta } from '~/lib/meta';

type Props = PageProps<'/[locale]/business'>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const i18n = await getI18n(params);
  return pageMeta(i18n, '/business', i18n.w.business.title, i18n.w.business.intro);
}

export default async function Business({ params }: Props) {
  const { t, w, to, locale } = await getI18n(params);
  const b = w.business;
  const [me, plans] = await Promise.all([
    getMe(),
    // The page is worth showing without the prices too.
    publicCall((api) => api.GET('/v1/plans')).catch(() => null),
  ]);
  const price = (interval: 'month' | 'year') => {
    const found = plans?.prices.find((x) => x.interval === interval);
    return plans && found ? money(found.amountCents, plans.currency, locale) : null;
  };
  const [month, year] = [price('month'), price('year')];
  return (
    <div className="wrap reading stack-lg">
      <header className="stack">
        <h1>{b.title}</h1>
        <p>{b.intro}</p>
      </header>
      {me?.ownedVenues.length ? (
        <section className="card stack-sm">
          <h2>{b.yourVenues}</h2>
          <ul className="items">
            {me.ownedVenues.map((v) => (
              <li key={v.id} className="row between">
                <h3>{venueName(v, locale)}</h3>
                <span className="row">
                  <Link href={to(`/venue/${v.id}`)}>{b.openPage}</Link>
                  <Link href={to(`/venue/${v.id}/edit`)}>{t.owner.editDetails}</Link>
                  <Link href={to(`/business/venues/${v.id}/plan`)}>{w.plan.link}</Link>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="stack-sm">
        <h2>{b.freeTitle}</h2>
        <ul className="ticks">
          {b.free.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </section>
      <section className="stack-sm">
        <h2>{w.plan.paidTitle}</h2>
        <ul className="ticks">
          {w.plan.includes.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
        {month && year ? <p>{fill(w.plan.prices, { month, year })}</p> : null}
      </section>
      <section className="stack-sm">
        <h2>{b.howTitle}</h2>
        <ol className="steps">
          {b.how.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ol>
        <p className="row">
          <Link className="btn" href={to('/search')}>
            {b.find}
          </Link>
          {me ? <Link href={to('/profile/claims')}>{b.claims}</Link> : <Link href={signInHref(locale, '/business')}>{b.signIn}</Link>}
        </p>
      </section>
      <section className="owner-strip">
        <div className="stack-sm">
          <h2>{b.scoreTitle}</h2>
          <p>{b.scoreBody}</p>
        </div>
      </section>
    </div>
  );
}
