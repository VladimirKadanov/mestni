import { notFound } from 'next/navigation';

/** Any address no other page answers: the site's own "no such page", in the right language. */
export default function Nothing() {
  notFound();
}
