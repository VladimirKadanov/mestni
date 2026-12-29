import { plural } from '@/i18n/translate';
import type { Plural } from '@/i18n/strings';
import { phoneHref } from '@/lib/format';
import { isOpenReservation, MAX_RESERVATION_NOTE } from '@/lib/revenue';
import type { VenueReservation } from '@/lib/types';
import { answerReservation, saveReservationSettings } from '~/actions/manage';
import { ActionForm } from '~/components/ActionForm';
import { Link } from '~/components/Link';
import { ManageShell, NeedsPlan } from '~/components/ManageShell';
import { Reservation, scopeOf } from '~/components/Reservation';
import { authedCall } from '~/lib/api';
import { getI18n, type I18n } from '~/lib/i18n';
import { loadManaged, manageHref } from '~/lib/manage';
import { privateMeta } from '~/lib/meta';
import { one } from '~/lib/routes';

type Props = PageProps<'/[locale]/business/venues/[id]/reservations'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.manage.reservations);

const PARTY = [2, 4, 6, 8, 10, 12, 15, 20, 30, 40, 50];
const NOTICE = [0, 1, 2, 3, 4, 6, 12, 24, 48, 72, 168];
const AHEAD = [1, 3, 7, 14, 30, 60, 90, 180, 365];

export default async function ManageReservations({ params, searchParams }: Props) {
  const i18n = await getI18n(params);
  const { t, to } = i18n;
  const { venue, manage, isOwner } = await loadManaged(i18n, (await params).id, '/reservations');
  const m = t.manageReservations;
  const query = await searchParams;
  const scope = scopeOf(one(query.scope));
  const settings = manage.reservationSettings;
  const path = manageHref(venue.id, '/reservations');
  // Guests' names and phones are for the venue, not for administrators.
  const list = isOwner
    ? await authedCall((api) => api.GET('/v1/venues/{venueId}/reservations', { params: { path: { venueId: venue.id }, query: { scope } } }))
    : null;
  // Answered, but the email to the guest didn't go out.
  const toCall = list?.items.find((r) => r.id === one(query.call));

  return (
    <ManageShell venue={venue} current="/reservations" title={t.manage.reservations} i18n={i18n} pending={manage.pendingReservations}>
      {toCall ? (
        <p className="msg" role="alert">
          {m.emailFailed} {toCall.guestName}, <a href={phoneHref(toCall.guestPhone)}>{toCall.guestPhone}</a>
        </p>
      ) : null}
      {manage.plan ? null : <NeedsPlan venueId={venue.id} i18n={i18n} />}
      {list ? (
        <section className="stack">
          <nav className="chips">
            <Link className="chip" href={to(path)} aria-current={scope === 'upcoming' ? 'true' : undefined}>
              {t.reservations.upcoming}
            </Link>
            <Link className="chip" href={to(`${path}?scope=past`)} aria-current={scope === 'past' ? 'true' : undefined}>
              {t.reservations.past}
            </Link>
          </nav>
          {list.items.length ? null : <p>{scope === 'past' ? m.emptyPast : m.emptyUpcoming}</p>}
          {list.items.map((r) => (
            <Reservation key={r.id} reservation={r} title={r.guestName} details={<p><a href={phoneHref(r.guestPhone)}>{r.guestPhone}</a></p>} i18n={i18n}>
              {isOpenReservation(r) ? <Answer reservation={r} venueId={venue.id} i18n={i18n} /> : null}
            </Reservation>
          ))}
        </section>
      ) : (
        <p>{m.onlyOwner}</p>
      )}
      {manage.plan || settings.enabled ? (
        <section className="card stack" aria-labelledby="settings">
          <div className="row between">
            <h2 id="settings">{m.accept}</h2>
            <span className={settings.enabled ? 'badge' : 'badge warm'}>{settings.enabled ? m.on : m.off}</span>
          </div>
          {settings.enabled ? null : <p className="quiet">{m.offBody}</p>}
          {manage.plan ? (
            <ActionForm action={saveReservationSettings.bind(null, i18n.locale, venue.id)} submit={settings.enabled ? m.save : m.turnOn} key={String(settings.enabled)}>
              <input type="hidden" name="enabled" value="yes" />
              <div className="pair">
                <Choice name="maxPartySize" label={m.maxParty} values={PARTY} value={settings.maxPartySize} words={t.reserve.people} i18n={i18n} />
                <Choice name="minNoticeHours" label={m.notice} values={NOTICE} value={settings.minNoticeHours} words={m.hours} i18n={i18n} />
                <Choice name="maxDaysAhead" label={m.ahead} values={AHEAD} value={settings.maxDaysAhead} words={m.days} i18n={i18n} />
              </div>
            </ActionForm>
          ) : null}
          {settings.enabled ? (
            <ActionForm action={saveReservationSettings.bind(null, i18n.locale, venue.id)} submit={m.turnOff} tone="link">
              <input type="hidden" name="enabled" value="no" />
              <input type="hidden" name="maxPartySize" value={settings.maxPartySize} />
              <input type="hidden" name="minNoticeHours" value={settings.minNoticeHours} />
              <input type="hidden" name="maxDaysAhead" value={settings.maxDaysAhead} />
            </ActionForm>
          ) : null}
        </section>
      ) : null}
    </ManageShell>
  );
}

function Choice({ name, label, values, value, words, i18n }: { name: string; label: string; values: number[]; value: number; words: Plural; i18n: I18n }) {
  // A value set elsewhere may not be on the scale.
  const all = values.includes(value) ? values : [...values, value].sort((a, b) => a - b);
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <select className="input" id={name} name={name} defaultValue={value}>
        {all.map((n) => (
          <option key={n} value={n}>
            {plural(words, n, i18n.locale)}
          </option>
        ))}
      </select>
    </div>
  );
}

function Answer({ reservation: r, venueId, i18n }: { reservation: VenueReservation; venueId: string; i18n: I18n }) {
  const { t, locale } = i18n;
  const m = t.manageReservations;
  const pending = r.status === 'pending';
  const form = (answer: 'confirm' | 'decline', label: string, submit: string) => (
    <details className={answer === 'confirm' ? 'main' : undefined}>
      <summary>{answer === 'confirm' ? m.confirm : pending ? m.decline : m.cancelConfirmed}</summary>
      <div className="under">
        <ActionForm action={answerReservation.bind(null, locale, venueId, r.id, answer)} submit={submit} tone={answer === 'confirm' ? 'primary' : 'second'}>
          <div className="field">
            <label htmlFor={`${answer}-${r.id}`}>{label}</label>
            <textarea className="input short" id={`${answer}-${r.id}`} name="note" maxLength={MAX_RESERVATION_NOTE} aria-describedby={`${answer}-hint-${r.id}`} />
            <p className="small quiet" id={`${answer}-hint-${r.id}`}>
              {m.noteHint}
            </p>
          </div>
        </ActionForm>
      </div>
    </details>
  );
  return (
    <div className="acts">
      {pending ? form('confirm', m.noteConfirm, m.sendConfirm) : null}
      {form('decline', m.noteDecline, pending ? m.sendDecline : t.reservations.cancel)}
    </div>
  );
}
