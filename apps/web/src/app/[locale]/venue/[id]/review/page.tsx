import { redirect } from 'next/navigation';
import { fill } from '@/i18n/translate';
import { shiftISODate, sofiaISODate, venueName } from '@/lib/format';
import { deletePhoto, deleteReview } from '~/actions/venue';
import { ActionForm } from '~/components/ActionForm';
import { Link } from '~/components/Link';
import { ReviewForm } from '~/components/ReviewForm';
import { requireMe } from '~/lib/api';
import { getVenue } from '~/lib/data';
import { getI18n } from '~/lib/i18n';
import { privateMeta } from '~/lib/meta';
import { photoSrc } from '~/lib/photos';
import { withQuery } from '~/lib/routes';

type Props = PageProps<'/[locale]/venue/[id]/review'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.review.titleNew);

export default async function ReviewPage({ params }: Props) {
  const { t, w, to, locale } = await getI18n(params);
  const { id } = await params;
  const path = `/venue/${id}/review`;
  const me = await requireMe(locale, path);
  if (!me.displayName) redirect(withQuery(to('/welcome'), { next: to(path) }));
  const v = await getVenue(id);
  const back = to(`/venue/${v.id}`);
  if (v.viewer.isOwner || v.status !== 'active') redirect(back);
  const mine = v.myReview;
  const today = sofiaISODate();
  return (
    <div className="wrap narrow stack">
      <p className="crumbs">
        <Link href={back}>{venueName(v, locale)}</Link>
      </p>
      <h1>{mine ? t.review.titleEdit : t.review.titleNew}</h1>
      {mine?.photos.length ? (
        <section className="stack-sm">
          <h2>{t.photos.title}</h2>
          <ul className="picked">
            {mine.photos.map((p, i) => (
              <li key={p.id}>
                <img src={photoSrc(p.urls.thumb)} alt={fill(t.photos.photoOf, { index: i + 1, total: mine.photos.length })} />
                <ActionForm action={deletePhoto.bind(null, locale, v.id, p.id)} submit={
                    <>
                      {t.photos.remove}
                      <span className="sr"> {i + 1}</span>
                    </>
                  } tone="link" />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <ReviewForm
        locale={locale}
        venueId={v.id}
        reviewId={mine?.id ?? null}
        initial={{ rating: mine?.rating ?? 0, body: mine?.body ?? '', visitedOn: mine?.visitedOn ?? today }}
        photoCount={mine?.photos.length ?? 0}
        today={today}
        yesterday={shiftISODate(today, -1)}
        back={back}
        t={{ review: t.review, rating: t.rating, photos: t.photos, errors: t.errors }}
        w={w.review}
      />
      {mine ? (
        <ActionForm
          action={deleteReview.bind(null, locale, v.id, mine.id)}
          submit={t.review.delete}
          tone="link"
          confirm={`${t.review.deleteConfirmTitle}\n\n${t.review.deleteConfirmBody}`}
        />
      ) : null}
    </div>
  );
}
