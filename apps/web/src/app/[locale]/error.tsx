'use client';

import { Problem } from '~/components/Problem';

export default function ErrorPage() {
  // Reload rather than re-render: the page has to ask the API again.
  return <Problem kind="error" retry={() => window.location.reload()} />;
}
