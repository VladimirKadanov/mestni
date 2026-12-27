import 'server-only';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { marked } from 'marked';
import type { Locale } from '@/i18n/strings';

export type LegalDoc = 'privacy' | 'terms';

/** Same rule as site/build.mjs: "[ОПЕРАТОР]", "[N]" and the like are still to be filled in. */
const PLACEHOLDER = /\\?\[(?:[A-ZА-Я][A-ZА-Я ]*|N)\\?\]/u;

/** The privacy policy and terms, from the same files the GitHub Pages site is built from. */
export async function legalPage(doc: LegalDoc, locale: Locale): Promise<{ title: string; html: string; draft: boolean }> {
  const md = await readFile(join(process.cwd(), '../../site/src', locale, `${doc}.md`), 'utf8');
  return {
    title: /^# (.+)$/m.exec(md)?.[1] ?? '',
    html: await marked.parse(md),
    draft: PLACEHOLDER.test(md),
  };
}
