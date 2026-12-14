import type { FastifyBaseLogger } from 'fastify';
import type { Config } from '../config.js';
import type { Db, Queryable } from '../db.js';
import type { Mailer, Notice } from './email.js';
import { ApiError, notFound } from './errors.js';

/**
 * Why a review was hidden. Each code names the review rules of the terms of
 * use (section 3 of site/src/<lang>/terms.md) that it applies; keep the rule
 * numbers in step with that text.
 */
export const HIDE_REASONS = [
  'fake',
  'conflict_of_interest',
  'paid',
  'offensive',
  'personal_data',
  'spam',
  'photo',
  'illegal',
] as const;
export type HideReason = (typeof HIDE_REASONS)[number];

type Locale = 'bg' | 'en';

const RULES: Record<HideReason, { rules: Record<Locale, string>; bg: string; en: string }> = {
  fake: {
    rules: { bg: 'правила 1 и 2', en: 'rules 1 and 2' },
    bg: 'ревюто не описва ваше лично посещение или не отразява честно преживяването ви',
    en: 'the review does not describe your own visit or is not an honest account of it',
  },
  conflict_of_interest: {
    rules: { bg: 'правило 3', en: 'rule 3' },
    bg: 'свързани сте със заведението (конфликт на интереси)',
    en: 'you are connected to the venue (conflict of interest)',
  },
  paid: {
    rules: { bg: 'правила 3 и 4', en: 'rules 3 and 4' },
    bg: 'ревюто е платено, поръчано или срещу облага',
    en: 'the review was paid for, commissioned or given in return for a benefit',
  },
  offensive: {
    rules: { bg: 'правило 5', en: 'rule 5' },
    bg: 'ревюто съдържа обиди, заплахи, език на омразата, тормоз или неприлично съдържание',
    en: 'the review contains insults, threats, hate speech, harassment or obscene content',
  },
  personal_data: {
    rules: { bg: 'правило 6', en: 'rule 6' },
    bg: 'ревюто съдържа лични данни на други хора',
    en: "the review contains other people's personal data",
  },
  spam: {
    rules: { bg: 'правило 7', en: 'rule 7' },
    bg: 'ревюто съдържа реклама, спам или съдържание, несвързано със заведението',
    en: 'the review contains advertising, spam or content unrelated to the venue',
  },
  photo: {
    rules: { bg: 'правило 8', en: 'rule 8' },
    bg: 'снимка към ревюто не е направена от вас',
    en: 'a photo with the review was not taken by you',
  },
  illegal: {
    rules: { bg: 'правило 9', en: 'rule 9' },
    bg: 'ревюто нарушава закона или чужди права',
    en: "the review breaks the law or infringes other people's rights",
  },
};

export interface NoticeContext {
  locale: Locale;
  displayName: string | null;
  venueName: string;
  visitedOn: string;
  explanation: string;
  /** Whether a user report led to the review being looked at. */
  reported: boolean;
  contactEmail: string;
  legalBaseUrl: string;
}

const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** 'YYYY-MM-DD' as '3.11.2026 г.' (Bulgarian) or '3 November 2026' (English). */
export function formatVisitDate(date: string, locale: Locale): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return locale === 'en' ? `${d} ${MONTHS_EN[m - 1]} ${y}` : `${d}.${m}.${y} г.`;
}

const termsUrl = (base: string, locale: Locale) => `${base}/${locale === 'en' ? 'en/' : ''}terms/`;

/** The statement of reasons sent to the author when their review is hidden (DSA Art. 17). */
export function hiddenNotice(reason: HideReason, c: NoticeContext): Notice {
  const rule = RULES[reason];
  const terms = termsUrl(c.legalBaseUrl, c.locale);
  if (c.locale === 'en') {
    return {
      subject: `Your review of ${c.venueName} has been hidden`,
      text: [
        `Hello${c.displayName ? ` ${c.displayName}` : ''},`,
        `We have hidden your review of ${c.venueName} (visit on ${formatVisitDate(c.visitedOn, 'en')}). Other users no longer see it and it no longer counts toward the venue's score. You can still see it in your profile.`,
        `Reason: ${rule.en}. This breaks the review rules in our terms of use (section 3, ${rule.rules.en}): ${terms}`,
        `What we found: ${c.explanation}`,
        `${c.reported ? 'We looked at the review after a report from another user. ' : ''}The decision was made by a person on our team, not by automated tools.`,
        `If you disagree, reply to this email or write to ${c.contactEmail} within 6 months and we will review the decision again. You can also turn to a certified out-of-court dispute settlement body under Article 21 of the EU Digital Services Act, or to a court.`,
        'Mestni',
      ].join('\n\n'),
    };
  }
  return {
    subject: `Ревюто ви за ${c.venueName} е скрито`,
    text: [
      `Здравейте${c.displayName ? `, ${c.displayName}` : ''},`,
      `Скрихме ревюто ви за ${c.venueName} (посещение на ${formatVisitDate(c.visitedOn, 'bg')}). Другите потребители вече не го виждат и то не се отчита в оценката на заведението. Вие все още го виждате в профила си.`,
      `Причина: ${rule.bg}. Това нарушава правилата за ревюта в условията за ползване (раздел 3, ${rule.rules.bg}): ${terms}`,
      `Какво установихме: ${c.explanation}`,
      `${c.reported ? 'Прегледахме ревюто след сигнал от друг потребител. ' : ''}Решението е взето от човек от нашия екип, а не от автоматизирани средства.`,
      `Ако не сте съгласни, отговорете на този имейл или пишете на ${c.contactEmail} в срок от 6 месеца и ще преразгледаме решението. Можете да се обърнете и към сертифициран орган за извънсъдебно решаване на спорове по чл. 21 от Акта за цифровите услуги на ЕС или към съда.`,
      'Местни',
    ].join('\n\n'),
  };
}

/** Sent when a hidden review is published again, e.g. after the author objected. */
export function restoredNotice(c: Omit<NoticeContext, 'reported'>): Notice {
  if (c.locale === 'en') {
    return {
      subject: `Your review of ${c.venueName} is visible again`,
      text: [
        `Hello${c.displayName ? ` ${c.displayName}` : ''},`,
        `We have reviewed our decision: your review of ${c.venueName} (visit on ${formatVisitDate(c.visitedOn, 'en')}) is visible to everyone again and counts toward the venue's score.`,
        c.explanation,
        'Mestni',
      ].join('\n\n'),
    };
  }
  return {
    subject: `Ревюто ви за ${c.venueName} отново се вижда`,
    text: [
      `Здравейте${c.displayName ? `, ${c.displayName}` : ''},`,
      `Преразгледахме решението си: ревюто ви за ${c.venueName} (посещение на ${formatVisitDate(c.visitedOn, 'bg')}) отново се вижда от всички и се отчита в оценката на заведението.`,
      c.explanation,
      'Местни',
    ].join('\n\n'),
  };
}

// ---------------------------------------------------------------------------
// Hiding a review. Used by POST /v1/admin/reviews/{id}/hide and by claim
// approval (an owner's own review of their venue).
// ---------------------------------------------------------------------------

export interface ReviewForNotice {
  id: string;
  status: 'published' | 'hidden';
  profile_id: string;
  restaurant_id: string;
  visited_on: string;
  email: string;
  display_name: string | null;
  locale: Locale;
  venue_name: string;
  venue_name_latin: string | null;
}

export interface ModerationActionRow {
  id: string;
  review_id: string;
  action: string;
  reason: string | null;
  explanation: string;
  created_at: Date;
}

/** Locks the review and loads what the author's email needs. */
export async function lockReview(tx: Queryable, reviewId: string): Promise<ReviewForNotice> {
  const { rows } = await tx.query<ReviewForNotice>(
    `select rv.id, rv.status, rv.profile_id, rv.restaurant_id, rv.visited_on, p.email, p.display_name, p.locale,
            r.name as venue_name, r.name_latin as venue_name_latin
       from reviews rv
       join profiles p on p.id = rv.profile_id
       join restaurants r on r.id = rv.restaurant_id
      where rv.id = $1
      for update of rv`,
    [reviewId],
  );
  if (!rows[0]) throw notFound('Review');
  return rows[0];
}

export interface HiddenReview {
  review: ReviewForNotice;
  action: ModerationActionRow;
  reason: HideReason;
  reported: boolean;
}

/**
 * Hides a review locked with lockReview, inside the caller's transaction:
 * closes its open reports and records the decision. Send the notice with
 * sendHiddenNotice after the commit.
 */
export async function hideLockedReview(
  tx: Queryable,
  review: ReviewForNotice,
  { reason, explanation, moderatorId }: { reason: HideReason; explanation: string; moderatorId: string },
): Promise<HiddenReview> {
  if (review.status === 'hidden') throw new ApiError(409, 'already_hidden', 'The review is already hidden');
  await tx.query(`update reviews set status = 'hidden' where id = $1`, [review.id]);
  const reports = await tx.query(
    `update reports set status = 'action_taken', resolved_at = now()
      where review_id = $1 and status = 'open'`,
    [review.id],
  );
  const { rows } = await tx.query<ModerationActionRow>(
    `insert into moderation_actions (review_id, profile_id, restaurant_id, action, reason, explanation, moderator_id)
     values ($1, $2, $3, 'hide', $4, $5, $6)
     returning id, review_id, action, reason, explanation, created_at`,
    [review.id, review.profile_id, review.restaurant_id, reason, explanation, moderatorId],
  );
  return { review, action: rows[0]!, reason, reported: (reports.rowCount ?? 0) > 0 };
}

/** Venue name in the reader's language. */
export const venueNameFor = (locale: Locale, name: string, nameLatin: string | null) =>
  locale === 'en' ? (nameLatin ?? name) : name;

/** Emails the statement of reasons for a hide; returns whether it went out. */
export async function sendHiddenNotice(
  db: Db,
  mailer: Mailer,
  cfg: Pick<Config, 'CONTACT_EMAIL' | 'LEGAL_BASE_URL'>,
  log: FastifyBaseLogger,
  { review, action, reason, reported }: HiddenReview,
): Promise<boolean> {
  const notice = hiddenNotice(reason, {
    locale: review.locale,
    displayName: review.display_name,
    venueName: venueNameFor(review.locale, review.venue_name, review.venue_name_latin),
    visitedOn: review.visited_on,
    explanation: action.explanation,
    reported,
    contactEmail: cfg.CONTACT_EMAIL,
    legalBaseUrl: cfg.LEGAL_BASE_URL,
  });
  return notifyModeration(db, mailer, log, action.id, review.email, notice);
}

/** Sends after the commit; a failed send is logged and leaves notified_at null. */
export async function notifyModeration(
  db: Db,
  mailer: Mailer,
  log: FastifyBaseLogger,
  actionId: string,
  to: string,
  notice: Notice,
): Promise<boolean> {
  try {
    await mailer.sendNotice(to, notice);
  } catch (err) {
    log.error({ err, actionId }, 'moderation email not sent');
    return false;
  }
  try {
    await db.query(`update moderation_actions set notified_at = now() where id = $1`, [actionId]);
  } catch (err) {
    log.error({ err, actionId }, 'moderation email sent, but notified_at not recorded');
  }
  return true;
}
