import { Heart } from 'lucide-react';
import { createList, setInList } from '~/actions/lists';
import { listName } from '@/lib/format';
import type { VenueDetail } from '@/lib/types';
import { authedCall } from '~/lib/api';
import type { I18n } from '~/lib/i18n';
import { ActionForm } from './ActionForm';
import { ToggleForm } from './ToggleForm';

/** "Save": the person's lists, each a switch, and a field for a new one. */
export async function SaveMenu({ venue, i18n }: { venue: VenueDetail; i18n: I18n }) {
  const { t, locale } = i18n;
  const { items } = await authedCall((api) => api.GET('/v1/me/lists', { params: { query: { venueId: venue.id } } }));
  const saved = items.some((l) => l.containsVenue);
  return (
    <details className="menu">
      <summary className="btn second">
        <Heart size={19} fill={saved ? 'currentColor' : 'none'} aria-hidden /> {saved ? t.lists.saved : t.lists.save}</summary>
      <div>
        <p className="small quiet">{t.lists.saveHint}</p>
        {items.map((l) => (
          <ToggleForm
            key={l.id}
            on={!!l.containsVenue}
            action={setInList.bind(null, locale, venue.id, l.id, !l.containsVenue, `/venue/${venue.id}`)}
            label={listName(l, t)}
            onText={t.lists.inList}
          />
        ))}
        <ActionForm key={items.length} action={createList.bind(null, locale, venue.id)} submit={t.lists.create} tone="link" className="stack-sm">
          <div className="field">
            <label htmlFor="new-list">{t.lists.newList}</label>
            <input className="input" id="new-list" name="name" maxLength={80} placeholder={t.lists.newListPlaceholder} />
          </div>
        </ActionForm>
      </div>
    </details>
  );
}
