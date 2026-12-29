import { redirect } from 'next/navigation';
import { fill } from '@/i18n/translate';
import { resendCode, verifyCode } from '~/actions/auth';
import { ActionForm } from '~/components/ActionForm';
import { AuthPage } from '~/components/AuthPage';
import { Link } from '~/components/Link';
import { getI18n } from '~/lib/i18n';
import { privateMeta } from '~/lib/meta';
import { withQuery } from '~/lib/routes';
import { getPendingSignIn } from '~/lib/session';

type Props = PageProps<'/[locale]/sign-in/code'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.auth.codeTitle);

export default async function Code({ params }: Props) {
  const { t, w, to, locale } = await getI18n(params);
  const pending = await getPendingSignIn();
  if (!pending) redirect(to('/sign-in'));
  return (
    <AuthPage side={w.auth.side}>
      <h1>{t.auth.codeTitle}</h1>
      <p>{fill(t.auth.codeIntro, { email: pending.email })}</p>
      <ActionForm action={verifyCode.bind(null, locale)} submit={t.auth.verify} busy={w.form.working}>
        <div className="field">
          <label htmlFor="code">{t.auth.codeLabel}</label>
          <input className="input code" id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required autoFocus />
        </div>
      </ActionForm>
      <div className="row between">
        <ActionForm action={resendCode.bind(null, locale)} submit={t.auth.resend} tone="link" />
        <Link className="link-btn" href={withQuery(to('/sign-in'), { next: pending.next })}>
          {t.auth.changeEmail}
        </Link>
      </div>
    </AuthPage>
  );
}
