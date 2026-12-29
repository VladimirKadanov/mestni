import { redirect } from 'next/navigation';
import { priceLabel } from '@/lib/format';
import { venueDraft } from '@/lib/owner';
import { saveVenue } from '~/actions/venue';
import { ActionForm } from '~/components/ActionForm';
import { ManageShell } from '~/components/ManageShell';
import { requireMe } from '~/lib/api';
import { getVenue } from '~/lib/data';
import { getI18n } from '~/lib/i18n';
import { privateMeta } from '~/lib/meta';

type Props = PageProps<'/[locale]/venue/[id]/edit'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.venueEdit.title);

export default async function EditVenue({ params }: Props) {
  const i18n = await getI18n(params);
  const { t, to, locale } = i18n;
  const { id } = await params;
  const me = await requireMe(locale, `/venue/${id}/edit`);
  const v = await getVenue(id);
  if (!v.viewer.isOwner && me.role !== 'admin') redirect(to(`/venue/${v.id}`));
  const d = venueDraft(v);
  const e = t.venueEdit;
  return (
    <ManageShell venue={v} current="/edit" title={e.title} i18n={i18n}>
      <div className="narrow stack">
      <p>{e.intro}</p>
      <ActionForm action={saveVenue.bind(null, locale, v.id)} submit={e.save}>
        <div className="field">
          <label htmlFor="phone">{e.phone}</label>
          <input className="input" id="phone" name="phone" type="tel" maxLength={32} defaultValue={d.phone} placeholder={e.phonePlaceholder} />
        </div>
        <div className="field">
          <label htmlFor="website">{e.website}</label>
          <input className="input" id="website" name="website" inputMode="url" maxLength={2048} defaultValue={d.website} placeholder={e.websitePlaceholder} />
        </div>
        <div className="field">
          <label htmlFor="openingHours">{e.hours}</label>
          <input className="input" id="openingHours" name="openingHours" maxLength={255} defaultValue={d.openingHours} aria-describedby="hours-hint" />
          <p className="small quiet" id="hours-hint">
            {e.hoursHint}
          </p>
        </div>
        <div className="field">
          <label htmlFor="priceLevel">{e.price}</label>
          <select className="input" id="priceLevel" name="priceLevel" defaultValue={d.priceLevel ?? ''}>
            <option value="">{e.priceNone}</option>
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {priceLabel(n)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="menuUrl">{e.menu}</label>
          <input className="input" id="menuUrl" name="menuUrl" inputMode="url" maxLength={2048} defaultValue={d.menuUrl} placeholder={e.menuPlaceholder} />
        </div>
      </ActionForm>
      </div>
    </ManageShell>
  );
}
