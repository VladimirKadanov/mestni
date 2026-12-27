import { fill, plural } from '@/i18n/translate';
import { relativeDate, venueName } from '@/lib/format';
import { claimStatusLabel, proofsLeft } from '@/lib/owner';
import { withdrawClaim } from '~/actions/venue';
import { ActionForm } from '~/components/ActionForm';
import { Link } from '~/components/Link';
import { ProofUploader } from '~/components/ProofUploader';
import { authedCall, requireMe } from '~/lib/api';
import { getI18n } from '~/lib/i18n';
import { privateMeta } from '~/lib/meta';

type Props = PageProps<'/[locale]/profile/claims'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.myClaims.title);

export default async function Claims({ params }: Props) {
  const { t, w, to, locale } = await getI18n(params);
  await requireMe(locale, '/profile/claims');
  const { items } = await authedCall((api) => api.GET('/v1/me/claims'));
  return (
    <div className="wrap reading stack-lg">
      <h1>{t.myClaims.title}</h1>
      {items.length ? null : <p>{t.myClaims.empty}</p>}
      {items.map((c) => {
        const left = proofsLeft(c);
        return (
          <section key={c.id} className="card stack">
            <div className="row between">
              <h2>
                <Link href={to(`/venue/${c.venue.id}`)}>{venueName(c.venue, locale)}</Link>
              </h2>
              <span className={c.status === 'approved' ? 'badge' : 'badge warm'}>{claimStatusLabel(c.status, t)}</span>
            </div>
            <p className="small quiet">{fill(t.myClaims.sentOn, { date: relativeDate(c.createdAt, t, locale) })}</p>
            {c.decisionNote ? (
              <p>
                <b>{t.myClaims.teamNote}:</b> {c.decisionNote}
              </p>
            ) : null}
            {c.status === 'approved' ? (
              <p>
                {t.myClaims.approvedHint} <Link href={to('/business')}>{w.business.yourVenues}</Link>
              </p>
            ) : null}
            {c.status === 'pending' ? (
              c.proofCount ? (
                <p className="msg good">
                  {plural(t.myClaims.proofs, c.proofCount, locale)}. {fill(w.claim.done, { email: c.contactEmail })}
                </p>
              ) : (
                <>
                  <h3>{w.claim.step2}</h3>
                  <p>{t.claim.proofExplain}</p>
                  <p className="small quiet">{t.claim.proofPrivacy}</p>
                </>
              )
            ) : null}
            {left ? <ProofUploader locale={locale} claimId={c.id} left={left} t={{ claim: t.claim, myClaims: t.myClaims, photos: t.photos, errors: t.errors, common: t.common }} /> : null}
            {c.status === 'pending' ? (
              <ActionForm
                action={withdrawClaim.bind(null, locale, c.id)}
                submit={t.myClaims.withdraw}
                tone="link"
                confirm={`${t.myClaims.withdrawConfirmTitle}\n\n${t.myClaims.withdrawConfirmBody}`}
              />
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
