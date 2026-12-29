import type { FastifyBaseLogger } from 'fastify';
import type { Db, Queryable } from '../db.js';
import { sofiaDateTime } from './dates.js';
import { setting } from './claims.js';
import type { Mailer, Notice } from './email.js';
import { formatVisitDate, venueNameFor } from './moderation.js';
import { greeting, sendNotices, venueOwners, type Recipient } from './plans.js';

// Reservations are requests: the venue confirms or declines each one, and
// every step is emailed to the other side.

export interface ReservationRow {
  id: string;
  restaurant_id: string;
  profile_id: string;
  starts_at: Date;
  party_size: number;
  guest_name: string;
  guest_phone: string;
  note: string | null;
  status: 'pending' | 'confirmed' | 'declined' | 'cancelled_by_guest' | 'cancelled_by_venue' | 'expired';
  venue_note: string | null;
  created_at: Date;
  venue_name: string;
  venue_name_latin: string | null;
  venue_phone: string | null;
  venue_address: string | null;
  email: string;
  display_name: string | null;
  locale: 'bg' | 'en';
}

/** `rs` = reservations, `r` = restaurants, `p` = the guest's profile. A request nobody answered in time reads as expired. */
export const RESERVATION_SELECT = `
  rs.id, rs.restaurant_id, rs.profile_id, rs.starts_at, rs.party_size, rs.guest_name, rs.guest_phone, rs.note,
  case when rs.status = 'pending' and rs.starts_at <= now() then 'expired' else rs.status end as status,
  rs.venue_note, rs.created_at,
  r.name as venue_name, r.name_latin as venue_name_latin, r.phone as venue_phone, r.address as venue_address,
  p.email, p.display_name, p.locale`;
export const RESERVATION_FROM = `reservations rs
  join restaurants r on r.id = rs.restaurant_id
  join profiles p on p.id = rs.profile_id`;

function base(r: ReservationRow) {
  return {
    id: r.id,
    ...sofiaDateTime(r.starts_at),
    startsAt: r.starts_at.toISOString(),
    partySize: r.party_size,
    guestName: r.guest_name,
    guestPhone: r.guest_phone,
    note: r.note,
    status: r.status,
    venueNote: r.venue_note,
    createdAt: r.created_at.toISOString(),
  };
}

export const serializeMyReservation = (r: ReservationRow) => ({
  ...base(r),
  venue: {
    id: r.restaurant_id,
    name: r.venue_name,
    nameLatin: r.venue_name_latin,
    phone: r.venue_phone,
    address: r.venue_address,
  },
});

/** What the venue sees: the guest's name and phone for this booking, never their account or email. */
export const serializeVenueReservation = base;

const when = (r: ReservationRow, locale: 'bg' | 'en') => {
  const { date, time } = sofiaDateTime(r.starts_at);
  return locale === 'en' ? `${formatVisitDate(date, 'en')} at ${time}` : `${formatVisitDate(date, 'bg')} в ${time} ч.`;
};
const people = (n: number, locale: 'bg' | 'en') =>
  locale === 'en' ? `${n} ${n === 1 ? 'person' : 'people'}` : `${n} ${n === 1 ? 'човек' : 'души'}`;

/** Free text on one line, so it can't pose as a paragraph of the email itself. */
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

type VenueEvent = 'requested' | 'cancelled';

function venueNotice(event: VenueEvent, to: Recipient, r: ReservationRow): Notice {
  const name = venueNameFor(to.locale, r.venue_name, r.venue_name_latin);
  const at = when(r, to.locale);
  const details =
    to.locale === 'en'
      ? [`When: ${at}`, `Party: ${people(r.party_size, 'en')}`, `Name: ${r.guest_name}`, `Phone: ${r.guest_phone}`]
      : [`Кога: ${at}`, `Брой: ${people(r.party_size, 'bg')}`, `Име: ${r.guest_name}`, `Телефон: ${r.guest_phone}`];
  if (r.note && event === 'requested') details.push(to.locale === 'en' ? `Note: ${oneLine(r.note)}` : `Бележка: ${oneLine(r.note)}`);
  if (to.locale === 'en') {
    return event === 'requested'
      ? {
          subject: `Reservation request for ${name}: ${at}`,
          text: [
            greeting(to),
            `You have a new reservation request for ${name}.`,
            details.join('\n'),
            'Confirm or decline it in the Mestni app or on our website: venue page → Reservations. The guest is waiting for your answer.',
            'Please use the name and phone number only for this reservation.',
            'Mestni',
          ].join('\n\n'),
        }
      : {
          subject: `Reservation cancelled for ${name}: ${at}`,
          text: [greeting(to), `The guest cancelled their reservation at ${name}.`, details.join('\n'), 'Mestni'].join('\n\n'),
        };
  }
  return event === 'requested'
    ? {
        subject: `Заявка за резервация в ${name}: ${at}`,
        text: [
          greeting(to),
          `Имате нова заявка за резервация в ${name}.`,
          details.join('\n'),
          'Потвърдете я или я откажете в приложението или на сайта на Местни: страницата на заведението → Резервации. Гостът чака отговора ви.',
          'Моля, използвайте името и телефона само за тази резервация.',
          'Местни',
        ].join('\n\n'),
      }
    : {
        subject: `Отменена резервация в ${name}: ${at}`,
        text: [greeting(to), `Гостът отмени резервацията си в ${name}.`, details.join('\n'), 'Местни'].join('\n\n'),
      };
}

type GuestEvent = 'confirmed' | 'declined' | 'cancelled_by_venue';

function guestNotice(event: GuestEvent, r: ReservationRow): Notice {
  const to: Recipient = r;
  const en = to.locale === 'en';
  const name = venueNameFor(to.locale, r.venue_name, r.venue_name_latin);
  const at = when(r, to.locale);
  const party = people(r.party_size, to.locale);
  const [subject, line] = {
    confirmed: en
      ? [`Confirmed: ${name}, ${at}`, `${name} confirmed your reservation for ${party} on ${at}.`]
      : [`Потвърдена резервация: ${name}, ${at}`, `${name} потвърди резервацията ви за ${party} на ${at}`],
    declined: en
      ? [`${name} can't take your reservation`, `${name} declined your reservation request for ${party} on ${at}.`]
      : [`${name} не може да приеме резервацията ви`, `${name} отказа заявката ви за ${party} на ${at}`],
    cancelled_by_venue: en
      ? [`${name} cancelled your reservation`, `${name} cancelled your reservation for ${party} on ${at}.`]
      : [`${name} отмени резервацията ви`, `${name} отмени резервацията ви за ${party} на ${at}`],
  }[event] as [string, string];
  const text = [greeting(to), line];
  if (r.venue_note) text.push(en ? `Message from the venue: ${oneLine(r.venue_note)}` : `Съобщение от заведението: ${oneLine(r.venue_note)}`);
  if (event === 'confirmed') {
    const contact = [r.venue_address, r.venue_phone].filter(Boolean).join(', ');
    if (contact) text.push(contact);
    text.push(
      en
        ? "If your plans change, please cancel in the app or on our website (Profile → My reservations) so the venue can give the table to someone else."
        : 'Ако плановете ви се променят, моля, отменете резервацията в приложението или на сайта (Профил → Моите резервации), за да може заведението да даде масата на друг.',
    );
  }
  text.push(en ? 'Mestni' : 'Местни');
  return { subject, text: text.join('\n\n') };
}

export async function notifyVenue(db: Queryable, mailer: Mailer, log: FastifyBaseLogger, event: VenueEvent, r: ReservationRow) {
  return sendNotices(mailer, log, `reservation ${event}`, await venueOwners(db, r.restaurant_id), (to) =>
    venueNotice(event, to, r),
  );
}

export async function notifyGuest(mailer: Mailer, log: FastifyBaseLogger, event: GuestEvent, r: ReservationRow) {
  return sendNotices(mailer, log, `reservation ${event}`, [r], () => guestNotice(event, r));
}

/**
 * After an owner is gone (removed, or deleted their account): where nobody
 * is left to answer, requests still waiting are declined and the guests told.
 * Confirmed reservations stay, the venue already knows about them.
 */
export async function declineUnanswerable(db: Db, mailer: Mailer, log: FastifyBaseLogger, venueIds: string[]) {
  if (venueIds.length === 0) return;
  const { rows } = await db.query<ReservationRow>(
    `with declined as (
       update reservations set status = 'declined', decided_at = now()
        where restaurant_id = any($1::uuid[]) and status = 'pending' and starts_at > now()
          and not exists (select 1 from venue_owners vo where vo.restaurant_id = reservations.restaurant_id)
        returning *
     )
     select ${RESERVATION_SELECT} from ${RESERVATION_FROM.replace('reservations rs', 'declined rs')}`,
    [venueIds],
  );
  for (const r of rows) await notifyGuest(mailer, log, 'declined', r);
}

/** Retention: deletes reservations reservation_retention_days after the visit. The daily counts stay. */
export async function purgeOldReservations(db: Db): Promise<number> {
  const days = await setting(db, 'reservation_retention_days', 90);
  const { rowCount } = await db.query(`delete from reservations where starts_at < now() - make_interval(days => $1)`, [
    days,
  ]);
  return rowCount ?? 0;
}

