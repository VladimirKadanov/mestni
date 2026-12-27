import { plural } from '@/i18n/translate';
import { venueName } from '@/lib/format';
import { deleteAccount, signOut } from '~/actions/auth';
import { ActionForm } from '~/components/ActionForm';
import { Link } from '~/components/Link';
import { Review } from '~/components/Review';
import { authedCall, pageOr, requireMe } from '~/lib/api';
import { getI18n } from '~/lib/i18n';
import { privateMeta } from '~/lib/meta';
import { one, withQuery } from '~/lib/routes';

type Props = PageProps<'/[locale]/profile'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.profile.title);

export default async function Profile({ params, searchParams }: Props) {
  const i18n = await getI18n(params);
  const { t, w, to, locale } = i18n;
  const me = await requireMe(locale, '/profile');
  const cursor = one((await searchParams).cursor);
  const reviews = await pageOr(
    cursor,
    to('/profile'),
    authedCall((api) => api.GET('/v1/me/reviews', { params: { query: { limit: 20, ...(cursor ? { cursor } : {}) } } })),
  );
  return (
    <div className="wrap two">
      <div className="stack">
        <h1>{me.displayName ?? t.profile.title}</h1>
        <p className="quiet">
          {me.email} · {plural(t.profile.reviewCount, me.reviewCount, locale)}
        </p>
        <h2>{t.profile.myReviews}</h2>
        {reviews.items.length ? (
          <ul className="reviews">
            {reviews.items.map((r) => (
              <li key={r.id}>
                <Review
                  review={r}
                  i18n={i18n}
                  venueName={venueName(r.venue, locale)}
                  title={<Link href={to(`/venue/${r.venue.id}`)}>{venueName(r.venue, locale)}</Link>}
                >
                  <p className="small">
                    <Link href={to(`/venue/${r.venue.id}/review`)}>{t.venue.editReview}</Link>
                  </p>
                </Review>
              </li>
            ))}
          </ul>
        ) : (
          <p>{t.profile.noReviews}</p>
        )}
        {reviews.nextCursor ? (
          <p>
            <Link className="btn second" href={to(withQuery('/profile', { cursor: reviews.nextCursor }))}>
              {t.venue.loadMore}
            </Link>
          </p>
        ) : null}
      </div>
      <aside className="card stack-sm">
        <Link href={to('/welcome')}>{t.profile.editName}</Link>
        <Link href={to('/lists')}>{t.lists.title}</Link>
        <Link href={to('/reservations')}>{t.reservations.mine}</Link>
        <Link href={to('/profile/claims')}>{t.myClaims.title}</Link>
        {me.ownedVenues.length ? <Link href={to('/business')}>{w.business.yourVenues}</Link> : null}
        <ActionForm action={signOut.bind(null, locale)} submit={t.profile.signOut} tone="link" />
        <ActionForm
          action={deleteAccount.bind(null, locale)}
          submit={t.profile.deleteAccount}
          tone="link"
          confirm={`${t.profile.deleteConfirmTitle}\n\n${t.profile.deleteConfirmBody}`}
        />
      </aside>
    </div>
  );
}
