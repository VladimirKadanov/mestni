import NextLink from 'next/link';
import type { ComponentProps } from 'react';

/** Links don't prefetch: every page asks the API, and a list has dozens of them. */
export function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />;
}
