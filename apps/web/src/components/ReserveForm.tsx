'use client';

import { useEffect, useState } from 'react';
import type { Locale, Strings } from '@/i18n/strings';
import { fill, plural } from '@/i18n/translate';
import { MAX_GUEST_NAME, MAX_RESERVATION_NOTE } from '@/lib/revenue';
import { requestReservation } from '~/actions/reservations';
import { ActionForm } from './ActionForm';

export function ReserveForm({
  locale,
  venueId,
  days,
  firstDaySlots,
  slots,
  maxPartySize,
  name,
  t,
  busy,
}: {
  locale: Locale;
  venueId: string;
  days: { value: string; label: string }[];
  /** The venue's notice cuts only the first day short. */
  firstDaySlots: string[];
  slots: string[];
  maxPartySize: number;
  name: string;
  t: Strings['reserve'];
  busy: string;
}) {
  const [day, setDay] = useState(days[0]?.value);
  const [time, setTime] = useState('');
  // Without JavaScript the times can't follow the day: offer them all, the API refuses what is too soon.
  const [live, setLive] = useState(false);
  useEffect(() => setLive(true), []);
  const times = live && day === days[0]?.value ? firstDaySlots : slots;
  return (
    <ActionForm action={requestReservation.bind(null, locale, venueId)} submit={t.submit} busy={busy}>
      <div className="pair">
        <div className="field">
          <label htmlFor="date">{t.day}</label>
          <select className="input" id="date" name="date" value={day} onChange={(e) => setDay(e.target.value)}>
            {days.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="time">{t.time}</label>
          <select className="input" id="time" name="time" required value={times.includes(time) ? time : ''} onChange={(e) => setTime(e.target.value)}>
            <option value="">{t.timeRequired}</option>
            {times.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="partySize">{t.party}</label>
        <select className="input" id="partySize" name="partySize" defaultValue={Math.min(2, maxPartySize)} aria-describedby="party-hint">
          {Array.from({ length: maxPartySize }, (_, i) => (
            <option key={i} value={i + 1}>
              {plural(t.people, i + 1, locale)}
            </option>
          ))}
        </select>
        <p className="small quiet" id="party-hint">
          {fill(t.partyMax, { count: maxPartySize })}
        </p>
      </div>
      <div className="field">
        <label htmlFor="guestName">{t.name}</label>
        <input className="input" id="guestName" name="guestName" autoComplete="name" maxLength={MAX_GUEST_NAME} required defaultValue={name} />
      </div>
      <div className="field">
        <label htmlFor="guestPhone">{t.phone}</label>
        <input className="input" id="guestPhone" name="guestPhone" type="tel" autoComplete="tel" maxLength={32} required aria-describedby="phone-hint" />
        <p className="small quiet" id="phone-hint">
          {t.phoneHint}
        </p>
      </div>
      <div className="field">
        <label htmlFor="note">{t.note}</label>
        <textarea className="input" id="note" name="note" maxLength={MAX_RESERVATION_NOTE} placeholder={t.notePlaceholder} />
      </div>
    </ActionForm>
  );
}
