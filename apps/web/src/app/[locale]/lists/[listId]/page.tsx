import { notFound } from 'next/navigation';
import { fill, plural } from '@/i18n/translate';
import { listName, venueName } from '@/lib/format';
import { deleteList, putBack, renameList, takeOut } from '~/actions/lists';
import { AccountShell } from '~/components/AccountShell';
import { ActionForm } from '~/components/ActionForm';
import { Link } from '~/components/Link';
import { Stitch } from '~/components/Stitch';
import { VenueCard } from '~/components/VenueCard';
import { authedCall, pageOr, requireMe } from '~/lib/api';
import { getI18n } from '~/lib/i18n';
import { privateMeta } from '~/lib/meta';
import { isUuid, one, withQuery } from '~/lib/routes';

type Props = PageProps<'/[locale]/lists/[listId]'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.lists.title);

export default async function ListPage({ params, searchParams }: Props) {
  const i18n = await getI18n(params);
  const { t, w, to, locale } = i18n;
  const { listId } = await params;
  const path = `/lists/${listId}`;
  const me = await requireMe(locale, path);
  const lists = await authedCall((api) => api.GET('/v1/me/lists', { params: { query: {} } }));
  const list = lists.items.find((l) => l.id === listId);
  if (!list) notFound();
  const query = await searchParams;
  const cursor = one(query.cursor);
  const removed = one(query.removed);
  const page = await pageOr(
    cursor,
    to(path),
    authedCall((api) =>
      api.GET('/v1/me/lists/{listId}/venues', { params: { path: { listId }, query: { limit: 48, ...(cursor ? { cursor } : {}) } } }),
    ),
  );
  const name = listName(list, t);
  return (
    <AccountShell me={me} current="lists" i18n={i18n}>
      <header className="stack-sm">
        <p className="crumbs">
          <Link href={to('/lists')}>{t.lists.title}</Link>
        </p>
        <h1>{name}</h1>
        <p className="quiet">{plural(t.lists.count, list.itemCount, locale)}</p>
      </header>
      {removed && isUuid(removed) && !page.items.some((v) => v.id === removed) ? (
        <div className="msg good undo" role="status">
          {fill(t.toast.removedFromList, { list: name })}
          <ActionForm action={putBack.bind(null, locale, removed, listId)} submit={t.common.undo} tone="link" />
        </div>
      ) : null}
      {page.items.length ? (
        <ul className="venues">
          {page.items.map((v) => (
            <li key={v.id}>
              <VenueCard
                venue={v}
                i18n={i18n}
                heading="h2"
                extra={
                  <ActionForm
                    action={takeOut.bind(null, locale, v.id, listId)}
                    submit={
                      <>
                        <span aria-hidden="true">{t.lists.remove}</span>
                        <span className="sr">{fill(t.lists.removeLabel, { name: venueName(v, locale) })}</span>
                      </>
                    }
                    tone="link"
                  />
                }
              />
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty">
          <Stitch seed={listId} />
          <p>{t.lists.empty}</p>
          <Link className="btn" href={to('/search')}>
            {t.rankings.findPlaces}
          </Link>
        </div>
      )}
      {page.nextCursor ? (
        <p>
          <Link className="btn second" href={to(withQuery(path, { cursor: page.nextCursor }))}>
            {w.search.next}
          </Link>
        </p>
      ) : null}
      {list.kind === 'custom' ? (
        <section className="narrow stack">
          <ActionForm action={renameList.bind(null, locale, listId)} submit={t.lists.rename} tone="second">
            <div className="field">
              <label htmlFor="name">{t.lists.newListLabel}</label>
              <input className="input" id="name" name="name" maxLength={80} required defaultValue={name} />
            </div>
          </ActionForm>
          <ActionForm
            action={deleteList.bind(null, locale, listId)}
            submit={t.lists.delete}
            tone="link"
            confirm={`${fill(t.lists.deleteConfirmTitle, { name })}\n\n${t.lists.deleteConfirmBody}`}
          />
        </section>
      ) : null}
    </AccountShell>
  );
}
