import { plural } from '@/i18n/translate';
import { listName } from '@/lib/format';
import { createList } from '~/actions/lists';
import { ActionForm } from '~/components/ActionForm';
import { Link } from '~/components/Link';
import { authedCall, requireMe } from '~/lib/api';
import { getI18n } from '~/lib/i18n';
import { privateMeta } from '~/lib/meta';

type Props = PageProps<'/[locale]/lists'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.lists.title);

export default async function Lists({ params }: Props) {
  const { t, to, locale } = await getI18n(params);
  await requireMe(locale, '/lists');
  const { items } = await authedCall((api) => api.GET('/v1/me/lists', { params: { query: {} } }));
  return (
    <div className="wrap reading stack-lg">
      <header className="stack-sm">
        <h1>{t.lists.title}</h1>
        <p className="quiet">{t.lists.emptyAll}</p>
      </header>
      <ul className="items">
        {items.map((l) => (
          <li key={l.id} className="row between">
            <h2>
              <Link href={to(`/lists/${l.id}`)}>{listName(l, t)}</Link>
            </h2>
            <span className="quiet">{plural(t.lists.count, l.itemCount, locale)}</span>
          </li>
        ))}
      </ul>
      <ActionForm action={createList.bind(null, locale, null)} submit={t.lists.create} tone="second">
        <div className="field">
          <label htmlFor="name">{t.lists.newList}</label>
          <input className="input" id="name" name="name" maxLength={80} required placeholder={t.lists.newListPlaceholder} />
        </div>
      </ActionForm>
    </div>
  );
}
