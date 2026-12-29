'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { Locale } from '@/i18n/strings';
import { errorMessage } from '@/lib/errors';
import { authedCall } from '~/lib/api';
import { text, type FormState } from '~/lib/form';
import { actionI18n, signInIfNeeded } from './shared';

const refresh = () => revalidatePath('/', 'layout');

/** Put a venue in a list or take it out. */
export async function setInList(locale: Locale, venueId: string, listId: string, inList: boolean, back: string): Promise<FormState> {
  const i18n = actionI18n(locale);
  const params = { path: { listId, venueId } };
  try {
    await authedCall((api) =>
      inList ? api.PUT('/v1/me/lists/{listId}/venues/{venueId}', { params }) : api.DELETE('/v1/me/lists/{listId}/venues/{venueId}', { params }),
    );
  } catch (err) {
    signInIfNeeded(err, i18n, back);
    return { error: errorMessage(err, i18n.t) };
  }
  refresh();
  return {};
}

/** From the list's own page, which then offers to undo it. */
export async function takeOut(locale: Locale, venueId: string, listId: string): Promise<FormState> {
  const failed = await setInList(locale, venueId, listId, false, `/lists/${listId}`);
  if (failed.error) return failed;
  redirect(actionI18n(locale).to(`/lists/${listId}?removed=${venueId}`));
}

export async function putBack(locale: Locale, venueId: string, listId: string): Promise<FormState> {
  const failed = await setInList(locale, venueId, listId, true, `/lists/${listId}`);
  if (failed.error) return failed;
  redirect(actionI18n(locale).to(`/lists/${listId}`));
}

export async function createList(locale: Locale, venueId: string | null, _: FormState, form: FormData): Promise<FormState> {
  const i18n = actionI18n(locale);
  const name = text(form, 'name');
  if (!name) return { error: i18n.t.lists.nameRequired, fields: ['name'] };
  try {
    const list = await authedCall((api) => api.POST('/v1/me/lists', { body: { name } }));
    // Also when the next step fails: the list is there.
    refresh();
    if (venueId) {
      await authedCall((api) => api.PUT('/v1/me/lists/{listId}/venues/{venueId}', { params: { path: { listId: list.id, venueId } } }));
    }
  } catch (err) {
    signInIfNeeded(err, i18n, venueId ? `/venue/${venueId}` : '/lists');
    return { error: errorMessage(err, i18n.t), fields: ['name'] };
  }
  return { ok: i18n.w.form.saved };
}

export async function renameList(locale: Locale, listId: string, _: FormState, form: FormData): Promise<FormState> {
  const i18n = actionI18n(locale);
  const name = text(form, 'name');
  if (!name) return { error: i18n.t.lists.nameRequired, fields: ['name'] };
  try {
    await authedCall((api) => api.PATCH('/v1/me/lists/{listId}', { params: { path: { listId } }, body: { name } }));
  } catch (err) {
    signInIfNeeded(err, i18n, '/lists');
    return { error: errorMessage(err, i18n.t), fields: ['name'] };
  }
  refresh();
  return { ok: i18n.w.form.saved };
}

export async function deleteList(locale: Locale, listId: string): Promise<FormState> {
  const i18n = actionI18n(locale);
  try {
    await authedCall((api) => api.DELETE('/v1/me/lists/{listId}', { params: { path: { listId } } }));
  } catch (err) {
    signInIfNeeded(err, i18n, '/lists');
    return { error: errorMessage(err, i18n.t) };
  }
  refresh();
  redirect(i18n.to('/lists'));
}
