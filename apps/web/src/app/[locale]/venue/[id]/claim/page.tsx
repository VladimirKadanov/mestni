import { redirect } from 'next/navigation';
import { fill } from '@/i18n/translate';
import { venueName } from '@/lib/format';
import { canClaim } from '@/lib/owner';
import { claimVenue } from '~/actions/venue';
import { ActionForm } from '~/components/ActionForm';
import { Link } from '~/components/Link';
import { requireMe } from '~/lib/api';
import { getVenue } from '~/lib/data';
import { getI18n } from '~/lib/i18n';
import { privateMeta } from '~/lib/meta';

type Props = PageProps<'/[locale]/venue/[id]/claim'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.claim.title);

export default async function ClaimPage({ params }: Props) {
  const { t, w, to, locale } = await getI18n(params);
  const { id } = await params;
  const me = await requireMe(locale, `/venue/${id}/claim`);
  const v = await getVenue(id);
  const name = venueName(v, locale);
  if (v.viewer.isOwner) redirect(to('/business'));
  return (
    <div className="wrap narrow stack">
      <p className="crumbs">
        <Link href={to(`/venue/${v.id}`)}>{name}</Link>
      </p>
      <h1>{t.claim.title}</h1>
      {canClaim(v) ? (
        <>
          <p>{fill(t.claim.intro, { venue: name })}</p>
          <ActionForm action={claimVenue.bind(null, locale, v.id)} submit={w.claim.next} busy={t.claim.creating}>
            <div className="field">
              <label htmlFor="contactEmail">{t.claim.emailLabel}</label>
              <input className="input" id="contactEmail" name="contactEmail" type="email" autoComplete="email" maxLength={254} required defaultValue={me.email} />
            </div>
            <div className="field">
              <label htmlFor="contactPhone">{t.claim.phoneLabel}</label>
              <input className="input" id="contactPhone" name="contactPhone" type="tel" autoComplete="tel" maxLength={32} required placeholder={t.claim.phonePlaceholder} />
            </div>
            <div className="field">
              <label htmlFor="note">{t.claim.noteLabel}</label>
              <textarea className="input" id="note" name="note" maxLength={1000} placeholder={t.claim.notePlaceholder} />
            </div>
            <p className="small quiet">
              {t.claim.termsNote} <Link href={to('/terms')}>{t.claim.termsLink}</Link>.
            </p>
          </ActionForm>
        </>
      ) : (
        <p>{t.claim.venueClaimed}</p>
      )}
    </div>
  );
}
