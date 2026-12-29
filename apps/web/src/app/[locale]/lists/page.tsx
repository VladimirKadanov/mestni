import { plural } from '@/i18n/translate';
import { listName } from '@/lib/format';
import { createList } from '~/actions/lists';
import { AccountShell } from '~/components/AccountShell';
import { ActionForm } from '~/components/ActionForm';
import { Link } from '~/components/Link';
import { Stitch } from '~/components/Stitch';
import { authedCall, requireMe } from '~/lib/api';
import { getI18n } from '~/lib/i18n';
import { privateMeta } from '~/lib/meta';

type Props = PageProps<'/[locale]/lists'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.lists.title);

export default async function Lists({ params }: Props) {
  const i18n = await getI18n(params);
  const { t, to, locale } = i18n;
  const me = await requireMe(locale, '/lists');
  const { items } = await authedCall((api) => api.GET('/v1/me/lists', { params: { query: {} } }));
  return (
    <AccountShell me={me} current="lists" i18n={i18n}>
      <header className="stack-sm">
        <h1>{t.lists.title}</h1>
        <p className="quiet">{t.lists.emptyAll}</p>
      </header>
      <ul className="entries">
        {items.map((l) => (
          <li key={l.id}>
            <Link className="entry" href={to(`/lists/${l.id}`)}>
              <Stitch seed={l.id} band />
              <b>{listName(l, t)}</b>
              <span className="quiet">{plural(t.lists.count, l.itemCount, locale)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <section className="card narrow">
        <ActionForm key={items.length} action={createList.bind(null, locale, null)} submit={t.lists.create} tone="second">
          <div className="field">
            <label htmlFor="name">{t.lists.newList}</label>
            <input className="input" id="name" name="name" maxLength={80} required placeholder={t.lists.newListPlaceholder} />
          </div>
        </ActionForm>
      </section>
    </AccountShell>
  );
}
