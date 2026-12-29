import { fill, plural } from '@/i18n/translate';
import { venueName } from '@/lib/format';
import { signInMethodsLabel } from '@/lib/socialAuth';
import { deleteAccount, saveLanguage, signOut } from '~/actions/auth';
import { AccountShell } from '~/components/AccountShell';
import { ActionForm } from '~/components/ActionForm';
import { Avatar } from '~/components/Avatar';
import { Link } from '~/components/Link';
import { Review } from '~/components/Review';
import { Stitch } from '~/components/Stitch';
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
    <AccountShell me={me} current="profile" i18n={i18n}>
      <header className="person">
        <Avatar name={me.displayName ?? me.email} large />
        <div>
          <h1>{me.displayName ?? t.profile.title}</h1>
          <p className="quiet">
            {me.email} · {plural(t.profile.reviewCount, me.reviewCount, locale)}
          </p>
        </div>
      </header>

      <section className="stack" aria-labelledby="mine">
        <h2 id="mine">{t.profile.myReviews}</h2>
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
          <div className="empty">
            <Stitch seed="review" />
            <p>{t.profile.noReviews}</p>
            <Link className="btn" href={to('/search')}>
              {t.rankings.findPlaces}
            </Link>
          </div>
        )}
        {reviews.nextCursor ? (
          <p>
            <Link className="btn second" href={to(withQuery('/profile', { cursor: reviews.nextCursor }))}>
              {t.venue.loadMore}
            </Link>
          </p>
        ) : null}
      </section>

      <section className="card stack-sm narrow" aria-labelledby="settings">
        <h2 id="settings">{w.profile.settings}</h2>
        <p>
          <Link href={to('/welcome')}>{t.profile.editName}</Link>
        </p>
        <ActionForm key={me.locale} action={saveLanguage.bind(null, locale)} submit={t.common.save} tone="second">
          <div className="field">
            <label htmlFor="locale">{w.profile.emailLanguage}</label>
            <select className="input" id="locale" name="locale" defaultValue={me.locale}>
              <option value="bg">{t.language.bg}</option>
              <option value="en">{t.language.en}</option>
            </select>
          </div>
        </ActionForm>
        {me.signInMethods.length ? <p className="small quiet">{fill(t.socialAuth.methodsLine, { methods: signInMethodsLabel(me.signInMethods, t) })}</p> : null}
        <div className="row between">
          <ActionForm action={signOut.bind(null, locale)} submit={t.profile.signOut} tone="link" />
          <ActionForm
            action={deleteAccount.bind(null, locale)}
            submit={t.profile.deleteAccount}
            tone="link"
            confirm={`${t.profile.deleteConfirmTitle}\n\n${t.profile.deleteConfirmBody}`}
          />
        </div>
      </section>
    </AccountShell>
  );
}
