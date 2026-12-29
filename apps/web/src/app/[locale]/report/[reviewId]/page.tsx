import { notFound } from 'next/navigation';
import { reportReview } from '~/actions/venue';
import { ActionForm } from '~/components/ActionForm';
import { requireMe } from '~/lib/api';
import { getI18n } from '~/lib/i18n';
import { privateMeta } from '~/lib/meta';
import { isUuid } from '~/lib/routes';

type Props = PageProps<'/[locale]/report/[reviewId]'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.report.title);

export default async function Report({ params }: Props) {
  const { t, locale } = await getI18n(params);
  const { reviewId } = await params;
  if (!isUuid(reviewId)) notFound();
  await requireMe(locale, `/report/${reviewId}`);
  return (
    <div className="wrap narrow stack">
      <h1>{t.report.title}</h1>
      <ActionForm action={reportReview.bind(null, locale, reviewId)} submit={t.report.send}>
        <fieldset className="stack-sm">
          <legend>{t.report.question}</legend>
          <div className="options tight">
            {Object.entries(t.report.reasons).map(([value, label]) => (
              <label key={value}>
                <input type="radio" name="reason" value={value} required />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="field">
          <label htmlFor="note">{t.report.noteLabel}</label>
          <textarea className="input" id="note" name="note" maxLength={1000} />
        </div>
      </ActionForm>
    </div>
  );
}
