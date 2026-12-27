import { redirect } from 'next/navigation';
import { sendCode } from '~/actions/auth';
import { ActionForm } from '~/components/ActionForm';
import { getMe } from '~/lib/api';
import { getI18n } from '~/lib/i18n';
import { privateMeta } from '~/lib/meta';
import { one, safeNext } from '~/lib/routes';

type Props = PageProps<'/[locale]/sign-in'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.auth.title);

export default async function SignIn({ params, searchParams }: Props) {
  const { t, w, to, locale } = await getI18n(params);
  const asked = one((await searchParams).next);
  const next = asked ? safeNext(asked) : to('/');
  if (await getMe()) redirect(next);
  return (
    <div className="wrap narrow stack">
      <h1>{t.auth.title}</h1>
      <p>{t.auth.intro}</p>
      <ActionForm action={sendCode.bind(null, locale, next)} submit={t.auth.sendCode} busy={w.form.working}>
        <div className="field">
          <label htmlFor="email">{t.auth.emailLabel}</label>
          <input className="input" id="email" name="email" type="email" autoComplete="email" maxLength={254} required placeholder={t.auth.emailPlaceholder} />
        </div>
      </ActionForm>
    </div>
  );
}
