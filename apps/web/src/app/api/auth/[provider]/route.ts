import { randomBytes, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import { ApiError } from '@/lib/errors';
import { appleFullName } from '@/lib/socialAuth';
import { publicCall } from '~/lib/api';
import { siteUrl, socialClientId } from '~/lib/env';
import { isLocale } from '~/lib/i18n';
import { href, safeNext, withQuery } from '~/lib/routes';
import { finishSignIn } from '~/lib/signIn';
import { appleName, authorizeUrl, isSocialProvider, readStart, socialReturnUrl, type SocialStart } from '~/lib/social';

const COOKIE = 'mestni_social';
/**
 * SameSite=None, or the browser would leave it out of the provider's form
 * post back to us; that needs Secure (browsers accept it on localhost). Only
 * for this path, for ten minutes, and used once.
 */
const options = { httpOnly: true, secure: true, sameSite: 'none', path: '/api/auth' } as const;

const go = (path: string) => new Response(null, { status: 303, headers: { location: siteUrl() + path, 'cache-control': 'no-store' } });

/** Off to Google or Apple. */
export async function GET(req: NextRequest, { params }: RouteContext<'/api/auth/[provider]'>) {
  const { provider } = await params;
  const query = req.nextUrl.searchParams;
  const asked = query.get('locale') ?? '';
  const locale = isLocale(asked) ? asked : 'bg';
  const clientId = isSocialProvider(provider) ? socialClientId(provider) : '';
  if (!isSocialProvider(provider) || !clientId) return go(href(locale, '/sign-in'));
  const random = () => randomBytes(24).toString('base64url');
  const start: SocialStart = { provider, state: random(), nonce: random(), next: safeNext(query.get('next')), locale };
  (await cookies()).set(COOKIE, JSON.stringify(start), { ...options, maxAge: 10 * 60 });
  return new Response(null, { status: 303, headers: { location: authorizeUrl(start, clientId, siteUrl()), 'cache-control': 'no-store' } });
}

function same(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}

/** And back, with a form post from the provider's page. */
export async function POST(req: NextRequest, { params }: RouteContext<'/api/auth/[provider]'>) {
  const { provider } = await params;
  const jar = await cookies();
  const start = readStart(jar.get(COOKIE)?.value);
  jar.delete({ name: COOKIE, ...options });

  const form = await req.formData().catch(() => null);
  const field = (name: string) => {
    const v = form?.get(name);
    return typeof v === 'string' && v ? v : null;
  };
  const back = (error?: string) => go(withQuery(href(start?.locale ?? 'bg', '/sign-in'), { next: start?.next, error }));
  // Someone else's answer, or one that came too late.
  if (!start || start.provider !== provider || !same(field('state') ?? '', start.state)) return back('failed');
  const refused = field('error');
  // They changed their mind: the sign-in page again, without a complaint.
  if (refused) return back(refused === 'access_denied' || refused === 'user_cancelled_authorize' ? undefined : 'failed');
  const token = field('id_token');
  if (!token) return back('failed');

  try {
    const { nonce } = start;
    const code = field('code');
    const fullName = appleFullName(appleName(field('user')));
    const session = await publicCall((api) =>
      start.provider === 'google'
        ? api.POST('/v1/auth/google', { body: { idToken: token, nonce } })
        : api.POST('/v1/auth/apple', {
            body: {
              identityToken: token,
              nonce,
              ...(code ? { authorizationCode: code, redirectUri: socialReturnUrl(siteUrl(), 'apple') } : {}),
              ...(fullName ? { fullName: fullName.slice(0, 200) } : {}),
            },
          }),
    );
    return go(await finishSignIn(session, start.locale, start.next));
  } catch (err) {
    return back(err instanceof ApiError ? err.code : 'failed');
  }
}
