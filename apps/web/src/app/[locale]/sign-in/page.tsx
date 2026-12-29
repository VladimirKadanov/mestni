import { redirect } from 'next/navigation';
import { ApiError } from '@/lib/errors';
import { socialSignInErrorMessage } from '@/lib/socialAuth';
import { sendCode } from '~/actions/auth';
import { ActionForm } from '~/components/ActionForm';
import { AuthPage } from '~/components/AuthPage';
import { Social } from '~/components/Social';
import { getMe } from '~/lib/api';
import { getI18n } from '~/lib/i18n';
import { privateMeta } from '~/lib/meta';
import { one, safeNext } from '~/lib/routes';
import { socialProviders } from '~/lib/signIn';

type Props = PageProps<'/[locale]/sign-in'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.auth.title);

export default async function SignIn({ params, searchParams }: Props) {
  const i18n = await getI18n(params);
  const { t, w, to, locale } = i18n;
  const query = await searchParams;
  const asked = one(query.next);
  // Set when Apple or Google sent them back without signing in.
  const failed = one(query.error);
  const next = asked ? safeNext(asked) : to('/');
  if (await getMe()) redirect(next);
  return (
    <AuthPage side={w.auth.side}>
      <h1>{t.auth.title}</h1>
      <p>{t.auth.intro}</p>
      {failed ? (
        <p className="msg" role="alert">
          {socialSignInErrorMessage(failed === 'failed' ? null : new ApiError(400, failed, failed), t)}
        </p>
      ) : null}
      <Social providers={await socialProviders()} next={next} i18n={i18n} />
      <ActionForm action={sendCode.bind(null, locale, next)} submit={t.auth.sendCode} busy={w.form.working}>
        <div className="field">
          <label htmlFor="email">{t.auth.emailLabel}</label>
          <input className="input" id="email" name="email" type="email" autoComplete="email" maxLength={254} required placeholder={t.auth.emailPlaceholder} />
        </div>
      </ActionForm>
    </AuthPage>
  );
}
