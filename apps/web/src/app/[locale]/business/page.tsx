import type { Metadata } from 'next';
import { fill } from '@/i18n/translate';
import { venueName } from '@/lib/format';
import { Link } from '~/components/Link';
import { Stitch } from '~/components/Stitch';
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
    <>
      <section className="band">
        <Stitch seed="owners8" ground="pine" className="hero-art" />
        <div className="wrap">
          <h1>{b.title}</h1>
          <p>{b.intro}</p>
          <div className="row">
            <Link className="btn" href={to('/search')}>
              {b.find}
            </Link>
            {me ? null : <Link href={signInHref(locale, '/business')}>{b.signIn}</Link>}
          </div>
        </div>
      </section>
      <div className="wrap stack-xl">
        {me?.ownedVenues.length ? (
          <section className="stack">
            <div className="head-row">
              <h2>{b.yourVenues}</h2>
              <Link className="more" href={to('/profile/claims')}>
                {b.claims}
              </Link>
            </div>
            <ul className="entries">
              {me.ownedVenues.map((v) => (
                <li key={v.id} className="entry">
                  <Stitch seed={v.id} band />
                  <b>{venueName(v, locale)}</b>
                  <Link className="btn slim" href={to(`/business/venues/${v.id}`)}>
                    {t.manage.open}
                  </Link>
                  <p className="row small">
                    <Link href={to(`/venue/${v.id}`)}>{b.openPage}</Link>
                    <Link href={to(`/business/venues/${v.id}/plan`)}>{w.plan.link}</Link>
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <section className="stack">
          <h2>{b.howTitle}</h2>
          <ol className="steps">
            {b.how.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ol>
          {me && !me.ownedVenues.length ? (
            <p>
              <Link href={to('/profile/claims')}>{b.claims}</Link>
            </p>
          ) : null}
        </section>
        <div className="plans">
          <section>
            <h2>{b.freeTitle}</h2>
            <p className="price">{money(0, plans?.currency ?? 'EUR', locale)}</p>
            <ul className="ticks">
              {b.free.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </section>
          <section className="paid">
            <h2>{w.plan.paidTitle}</h2>
            {month && year ? (
              <div className="stack-sm">
                <p className="price">
                  {month} <small>{b.aMonth}</small>
                </p>
                <p className="quiet">{fill(b.orYear, { price: year })}</p>
              </div>
            ) : null}
            <ul className="ticks">
              {w.plan.includes.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </section>
        </div>
        <section className="needs">
          <div className="stack-sm">
            <h2>{b.scoreTitle}</h2>
            <p>{b.scoreBody}</p>
          </div>
        </section>
      </div>
    </>
  );
}
