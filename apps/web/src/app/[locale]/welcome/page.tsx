import { saveName } from '~/actions/auth';
import { ActionForm } from '~/components/ActionForm';
import { AuthPage } from '~/components/AuthPage';
import { requireMe } from '~/lib/api';
import { getI18n } from '~/lib/i18n';
import { privateMeta } from '~/lib/meta';
import { one, safeNext, withQuery } from '~/lib/routes';

type Props = PageProps<'/[locale]/welcome'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.displayName.title);

/** Pick (or change) the name shown next to reviews. */
export default async function Welcome({ params, searchParams }: Props) {
  const { t, w, to, locale } = await getI18n(params);
  const asked = one((await searchParams).next);
  const me = await requireMe(locale, withQuery('/welcome', { next: asked }));
  return (
    <AuthPage side={w.auth.side}>
      <h1>{t.displayName.title}</h1>
      <p>{t.displayName.intro}</p>
      <ActionForm action={saveName.bind(null, locale, asked ? safeNext(asked) : to('/profile'))} submit={t.displayName.continue}>
        <div className="field">
          <label htmlFor="displayName">{t.displayName.label}</label>
          <input
            className="input"
            id="displayName"
            name="displayName"
            autoComplete="nickname"
            maxLength={50}
            required
            defaultValue={me.displayName ?? ''}
            placeholder={t.displayName.placeholder}
          />
        </div>
      </ActionForm>
    </AuthPage>
  );
}
