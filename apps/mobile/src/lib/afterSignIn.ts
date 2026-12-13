import type { useRouter } from 'expo-router';

type Router = ReturnType<typeof useRouter>;

/**
 * Where to go once an auth step finishes. Each sign-in step replaces the one
 * before it, so exactly one auth modal sits on top of where the person was:
 * replace it with `next` (e.g. the review form), or close it.
 *
 * `next` comes from a route param; only accept paths inside the app.
 */
export function finishAuth(router: Router, next: string | undefined): void {
  if (next && next.startsWith('/') && !next.startsWith('//')) router.replace(next as never);
  else if (router.canGoBack()) router.back();
  else router.replace('/');
}
