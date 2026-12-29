import type { FastifyBaseLogger } from 'fastify';
import type { Config } from '../config.js';
import type { Db, Queryable } from '../db.js';
import { isAdmin } from '../plugins/auth.js';
import { isVenueOwner } from './claims.js';
import type { Mailer, Notice } from './email.js';
import { ApiError, forbidden, notFound } from './errors.js';
import { formatVisitDate, venueNameFor } from './moderation.js';

// Paid plans: what they unlock (offers, reservations, the highlighted
// position) is checked here. Editing, replies, photos and statistics are free.

export type Locale = 'bg' | 'en';

export async function hasPlan(db: Queryable, venueId: string): Promise<boolean> {
  const { rows } = await db.query<{ ok: boolean }>(`select venue_has_plan($1) as ok`, [venueId]);
  return rows[0]!.ok;
}

export async function requirePlan(db: Queryable, venueId: string): Promise<void> {
  if (!(await hasPlan(db, venueId))) {
    throw new ApiError(403, 'plan_required', 'This needs an active paid plan for the venue');
  }
}

/** The venue must exist and be shown (404), and the caller be its owner or an admin (403). */
export async function requireVenueManager(db: Db, venueId: string, profileId: string): Promise<void> {
  const { rowCount } = await db.query(
    `select 1 from restaurants where id = $1 and status <> 'hidden' and venue_is_listed(verification_status)`,
    [venueId],
  );
  if (!rowCount) throw notFound('Venue');
  if (!(await isVenueOwner(db, venueId, profileId)) && !(await isAdmin(db, profileId))) throw forbidden();
}

export interface ActivePlan {
  startsOn: string;
  endsOn: string;
  includesHighlight: boolean;
  source: 'invoice' | 'trial' | 'card';
}

/** Today's plan. Back-to-back periods (a renewal added early) read as one: endsOn is the last day of all. */
export async function loadActivePlan(db: Queryable, venueId: string): Promise<ActivePlan | null> {
  const { rows } = await db.query<{ starts_on: string; ends_on: string; includes_highlight: boolean; source: ActivePlan['source'] }>(
    `with recursive current as (
       select starts_on, ends_on, includes_highlight, source from venue_active_plans
        where restaurant_id = $1 order by ends_on desc limit 1
     ), chain as (
       select ends_on from current
       union all
       select n.ends_on from chain c join venue_plans n
         on n.restaurant_id = $1 and n.ended_at is null and n.starts_on = c.ends_on + 1
     )
     select c.starts_on, (select max(ends_on) from chain) as ends_on, c.includes_highlight, c.source from current c`,
    [venueId],
  );
  const p = rows[0];
  return p ? { startsOn: p.starts_on, endsOn: p.ends_on, includesHighlight: p.includes_highlight, source: p.source } : null;
}

/** The next plan switched on for a later day than `after` (the last day of today's plan), back-to-back periods as one. */
export async function loadUpcomingPlan(db: Queryable, venueId: string, after: string | null): Promise<Omit<ActivePlan, 'source'> | null> {
  const { rows } = await db.query<{ starts_on: string; ends_on: string; includes_highlight: boolean }>(
    `with recursive next as (
       select starts_on, ends_on, includes_highlight from venue_plans
        where restaurant_id = $1 and ended_at is null and starts_on > greatest(today_sofia(), $2::date)
        order by starts_on limit 1
     ), chain as (
       select ends_on from next
       union all
       select n.ends_on from chain c join venue_plans n
         on n.restaurant_id = $1 and n.ended_at is null and n.starts_on = c.ends_on + 1
     )
     select starts_on, (select max(ends_on) from chain) as ends_on, includes_highlight from next`,
    [venueId, after],
  );
  const p = rows[0];
  return p ? { startsOn: p.starts_on, endsOn: p.ends_on, includesHighlight: p.includes_highlight } : null;
}

export interface Recipient {
  email: string;
  display_name: string | null;
  locale: Locale;
}

export interface VenueNames {
  name: string;
  name_latin: string | null;
}

/** Everyone who owns the venue, for notices. */
export async function venueOwners(db: Queryable, venueId: string): Promise<Recipient[]> {
  const { rows } = await db.query<Recipient>(
    `select p.email, p.display_name, p.locale from venue_owners vo join profiles p on p.id = vo.profile_id
      where vo.restaurant_id = $1 order by vo.created_at`,
    [venueId],
  );
  return rows;
}

/**
 * Sends one notice per recipient, in their language. Runs after the commit;
 * failures are logged. True when there were recipients and every send worked.
 */
export async function sendNotices(
  mailer: Mailer,
  log: FastifyBaseLogger,
  what: string,
  to: Recipient[],
  build: (r: Recipient) => Notice,
): Promise<boolean> {
  const results = await Promise.allSettled(to.map((r) => mailer.sendNotice(r.email, build(r))));
  for (const r of results) if (r.status === 'rejected') log.error({ err: r.reason, what }, 'notice not sent');
  return results.length > 0 && results.every((r) => r.status === 'fulfilled');
}

export const greeting = (r: Recipient) =>
  r.locale === 'en'
    ? `Hello${r.display_name ? ` ${r.display_name}` : ''},`
    : `Здравейте${r.display_name ? `, ${r.display_name}` : ''},`;

export function planStartedNotice(
  r: Recipient,
  venue: VenueNames,
  plan: { status: string; startsOn: string; endsOn: string; includesHighlight: boolean },
  cfg: Config,
): Notice {
  const name = venueNameFor(r.locale, venue.name, venue.name_latin);
  const from = formatVisitDate(plan.startsOn, r.locale);
  const to = formatVisitDate(plan.endsOn, r.locale);
  const later = plan.status === 'upcoming';
  if (r.locale === 'en') {
    return {
      subject: later ? `The paid plan for ${name} starts on ${from}` : `The paid plan for ${name} is active until ${to}`,
      text: [
        greeting(r),
        `${name} has a paid plan on Mestni from ${from} to ${to}, both days included.`,
        `${later ? 'From then on' : 'From now on'} you can publish offers and accept reservation requests: in the app or on our website, from the venue page.${plan.includesHighlight ? ' The venue is also shown in the highlighted position in its city, labeled as advertising.' : ''}`,
        "The plan never changes the venue's score, its reviews or its place in the rankings.",
        `The plan does not renew by itself. Questions? Reply to this email or write to ${cfg.CONTACT_EMAIL}.`,
        'Mestni',
      ].join('\n\n'),
    };
  }
  return {
    subject: later ? `Платеният план за ${name} започва на ${from}` : `Платеният план за ${name} е активен до ${to}`,
    text: [
      greeting(r),
      `${name} има платен план в Местни от ${from} до ${to} включително.`,
      `${later ? 'От тази дата' : 'Вече'} можете да публикувате оферти и да приемате заявки за резервации от страницата на заведението, в приложението или на сайта ни.${plan.includesHighlight ? ' Заведението се показва и на откроена позиция в своя град, обозначена като реклама.' : ''}`,
      'Планът никога не променя оценката на заведението, ревютата му или мястото му в класациите.',
      `Планът не се подновява автоматично. Имате въпроси? Отговорете на този имейл или пишете на ${cfg.CONTACT_EMAIL}.`,
      'Местни',
    ].join('\n\n'),
  };
}

export function offerHiddenNotice(r: Recipient, venue: VenueNames, title: string, reason: string, cfg: Config): Notice {
  const name = venueNameFor(r.locale, venue.name, venue.name_latin);
  const terms = `${cfg.LEGAL_BASE_URL}/${r.locale === 'en' ? 'en/' : ''}terms/`;
  if (r.locale === 'en') {
    return {
      subject: `An offer of ${name} has been hidden`,
      text: [
        greeting(r),
        `We have hidden the offer "${title}" of ${name}. Users no longer see it.`,
        `Reason: ${reason}`,
        `The rules for offers are in our terms of use: ${terms}`,
        'The decision was made by a person on our team, not by automated tools.',
        `If you disagree, reply to this email or write to ${cfg.CONTACT_EMAIL} within 6 months and we will review the decision again. You can also turn to a certified out-of-court dispute settlement body under Article 21 of the EU Digital Services Act, or to a court.`,
        'Mestni',
      ].join('\n\n'),
    };
  }
  return {
    subject: `Оферта на ${name} е скрита`,
    text: [
      greeting(r),
      `Скрихме офертата „${title}“ на ${name}. Потребителите вече не я виждат.`,
      `Причина: ${reason}`,
      `Правилата за офертите са в условията за ползване: ${terms}`,
      'Решението е взето от човек от нашия екип, а не от автоматизирани средства.',
      `Ако не сте съгласни, отговорете на този имейл или пишете на ${cfg.CONTACT_EMAIL} в срок от 6 месеца и ще преразгледаме решението. Можете да се обърнете и към сертифициран орган за извънсъдебно решаване на спорове по чл. 21 от Акта за цифровите услуги на ЕС или към съда.`,
      'Местни',
    ].join('\n\n'),
  };
}

export function offerRestoredNotice(r: Recipient, venue: VenueNames, title: string): Notice {
  const name = venueNameFor(r.locale, venue.name, venue.name_latin);
  return r.locale === 'en'
    ? {
        subject: `An offer of ${name} is visible again`,
        text: [greeting(r), `We have reviewed our decision: the offer "${title}" of ${name} is no longer hidden.`, 'Mestni'].join('\n\n'),
      }
    : {
        subject: `Оферта на ${name} отново се вижда`,
        text: [greeting(r), `Преразгледахме решението си: офертата „${title}“ на ${name} вече не е скрита.`, 'Местни'].join('\n\n'),
      };
}

/** To the team (CONTACT_EMAIL), so in Bulgarian. */
export function invoiceRequestedNotice(
  venueName: string,
  q: { companyName: string; eik: string; vatNumber: string | null; address: string; email: string; interval: 'month' | 'year'; amountCents: number },
): Notice {
  return {
    subject: `Заявка за фактура: ${venueName}`,
    text: [
      `Собственикът на ${venueName} иска платен план с плащане по фактура.`,
      [
        `План: ${q.interval === 'year' ? '1 година' : '1 месец'}, ${(q.amountCents / 100).toFixed(2).replace('.', ',')} €`,
        `Фирма: ${q.companyName}`,
        `ЕИК: ${q.eik}`,
        ...(q.vatNumber ? [`ДДС номер: ${q.vatNumber}`] : []),
        `Адрес: ${q.address}`,
        `Имейл за фактурата: ${q.email}`,
      ].join('\n'),
      'Изпратете фактурата, а след като бъде платена, включете плана от приложението или сайта: Профил → Администрация → Платени планове.',
    ].join('\n\n'),
  };
}

export function invoiceWithdrawnNotice(venueName: string, companyName: string): Notice {
  return {
    subject: `Оттеглена заявка за фактура: ${venueName}`,
    text: `Собственикът на ${venueName} оттегли заявката си за фактура (${companyName}). Ако вече сте я издали, анулирайте я.`,
  };
}

export function invoiceDismissedNotice(r: Recipient, venue: VenueNames, note: string, cfg: Config): Notice {
  const name = venueNameFor(r.locale, venue.name, venue.name_latin);
  return r.locale === 'en'
    ? {
        subject: `Your invoice request for ${name}`,
        text: [
          greeting(r),
          `We have closed your request for an invoice for the paid plan of ${name}.`,
          `Reason: ${note}`,
          `You can send a new request at any time. Questions? Reply to this email or write to ${cfg.CONTACT_EMAIL}.`,
          'Mestni',
        ].join('\n\n'),
      }
    : {
        subject: `Заявката ви за фактура за ${name}`,
        text: [
          greeting(r),
          `Затворихме заявката ви за фактура за платения план на ${name}.`,
          `Причина: ${note}`,
          `Можете да изпратите нова заявка по всяко време. Имате въпроси? Отговорете на този имейл или пишете на ${cfg.CONTACT_EMAIL}.`,
          'Местни',
        ].join('\n\n'),
      };
}
