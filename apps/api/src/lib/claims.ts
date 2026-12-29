import type { Db, Queryable } from '../db.js';
import type { Notice } from './email.js';
import { deleteStoredFiles, type ErrorLog } from './photos.js';
import type { ObjectStorage } from './storage.js';

// Venue claims: a person asks to be recognised as a venue's owner and sends
// proof; an administrator approves or rejects. Proof images are private and
// deleted claim_proof_retention_days after the decision.

type Locale = 'bg' | 'en';

/** Longer side of a stored proof image, in pixels. One size is enough for a person to read it. */
export const PROOF_SIZE = 2048;

/** Object key of a proof image. */
export const proofKey = (claimId: string, proofId: string) => `claims/${claimId}/${proofId}.jpg`;

export async function isVenueOwner(db: Queryable, venueId: string, profileId: string): Promise<boolean> {
  const { rowCount } = await db.query(`select 1 from venue_owners where restaurant_id = $1 and profile_id = $2`, [
    venueId,
    profileId,
  ]);
  return (rowCount ?? 0) > 0;
}

export async function setting(db: Queryable, key: string, fallback: number): Promise<number> {
  const { rows } = await db.query<{ value: number }>(`select value from app_settings where key = $1`, [key]);
  return rows[0]?.value ?? fallback;
}

/** The note stored on, and sent with, pending claims rejected because another claim was approved. */
export function siblingRejectionNote(locale: Locale): string {
  return locale === 'en'
    ? 'Another claim for this venue was approved.'
    : 'Одобрена е друга заявка за това заведение.';
}

/** Explanation for hiding a new owner's own review of their venue (sent with the hide notice). */
export function ownerReviewExplanation(locale: Locale): string {
  return locale === 'en'
    ? 'We have confirmed you as an owner of this venue. Owners may not review their own venue, so your review is no longer shown.'
    : 'Потвърдихме ви като собственик на това заведение. Собствениците не могат да пишат ревюта за своето заведение, затова ревюто ви вече не се показва.';
}

export interface ClaimNoticeContext {
  locale: Locale;
  displayName: string | null;
  venueName: string;
  note: string | null;
  contactEmail: string;
  legalBaseUrl: string;
}

const termsUrl = (base: string, locale: Locale) => `${base}/${locale === 'en' ? 'en/' : ''}terms/`;

export function claimApprovedNotice(c: ClaimNoticeContext): Notice {
  const terms = termsUrl(c.legalBaseUrl, c.locale);
  if (c.locale === 'en') {
    return {
      subject: `You are now the owner of ${c.venueName} on Mestni`,
      text: [
        `Hello${c.displayName ? ` ${c.displayName}` : ''},`,
        `We have approved your claim: the profile of ${c.venueName} on Mestni is now linked to your account, and the venue page shows that it is confirmed by the owner.`,
        'In the app or on our website you can now update the phone number, website, opening hours, price level and menu link, and reply publicly to reviews. Replies are shown as the venue\'s answer, without your name.',
        `As an owner you may not review your own venue (terms of use, section 3, rule 3): ${terms}`,
        ...(c.note ? [`Note from our team: ${c.note}`] : []),
        `Questions? Reply to this email or write to ${c.contactEmail}.`,
        'Mestni',
      ].join('\n\n'),
    };
  }
  return {
    subject: `Потвърдихме ви като собственик на ${c.venueName} в Местни`,
    text: [
      `Здравейте${c.displayName ? `, ${c.displayName}` : ''},`,
      `Одобрихме заявката ви: профилът на ${c.venueName} в Местни вече е свързан с вашия профил, а на страницата на заведението пише, че е потвърдено от собственика.`,
      'От приложението или сайта вече можете да променяте телефона, уебсайта, работното време, ценовото ниво и линка към менюто, както и да отговаряте публично на ревютата. Отговорите се показват от името на заведението, без вашето име.',
      `Като собственик не можете да пишете ревюта за своето заведение (условия за ползване, раздел 3, правило 3): ${terms}`,
      ...(c.note ? [`Бележка от нашия екип: ${c.note}`] : []),
      `Имате въпроси? Отговорете на този имейл или пишете на ${c.contactEmail}.`,
      'Местни',
    ].join('\n\n'),
  };
}

export function claimRejectedNotice(c: ClaimNoticeContext & { note: string; proofRetentionDays: number }): Notice {
  if (c.locale === 'en') {
    return {
      subject: `Your claim for ${c.venueName} was not approved`,
      text: [
        `Hello${c.displayName ? ` ${c.displayName}` : ''},`,
        `We have looked at your claim to be the owner of ${c.venueName} on Mestni and could not approve it.`,
        `Reason: ${c.note}`,
        `We delete the proof images you sent ${c.proofRetentionDays} days after this decision. You can send a new claim with other proof at any time.`,
        `If you think this is a mistake, reply to this email or write to ${c.contactEmail}.`,
        'Mestni',
      ].join('\n\n'),
    };
  }
  return {
    subject: `Заявката ви за ${c.venueName} не е одобрена`,
    text: [
      `Здравейте${c.displayName ? `, ${c.displayName}` : ''},`,
      `Прегледахме заявката ви като собственик на ${c.venueName} в Местни и не можем да я одобрим.`,
      `Причина: ${c.note}`,
      `Снимките, които изпратихте като доказателство, изтриваме ${c.proofRetentionDays} дни след това решение. Можете по всяко време да подадете нова заявка с други доказателства.`,
      `Ако смятате, че е станала грешка, отговорете на този имейл или пишете на ${c.contactEmail}.`,
      'Местни',
    ].join('\n\n'),
  };
}

/** Storage keys of proof files still stored for the claims matched by `where` (`c` = venue_claims). */
export async function proofKeysOfClaims(db: Queryable, where: string, params: unknown[]): Promise<string[]> {
  const { rows } = await db.query<{ storage_key: string }>(
    `select pf.storage_key from venue_claim_proofs pf join venue_claims c on c.id = pf.claim_id
      where pf.deleted_at is null and ${where}`,
    params,
  );
  return rows.map((r) => r.storage_key);
}

/**
 * Retention: deletes the proof files of claims decided more than
 * claim_proof_retention_days ago (rows get deleted_at), then the claims
 * themselves that don't back a current ownership. Approved claims of current
 * owners are kept, without their proof files. A failed file delete is logged
 * for clean-up by hand, as with review photos.
 */
export async function purgeOldClaimProofs(
  db: Db,
  storage: ObjectStorage | null,
  log: ErrorLog = { error: (obj, msg) => console.error(msg, obj) },
): Promise<{ proofsDeleted: number; claimsDeleted: number }> {
  const days = await setting(db, 'claim_proof_retention_days', 90);
  const proofs = await db.query<{ storage_key: string }>(
    `update venue_claim_proofs pf set deleted_at = now()
       from venue_claims c
      where c.id = pf.claim_id and pf.deleted_at is null
        and c.status <> 'pending' and c.decided_at < now() - make_interval(days => $1)
      returning pf.storage_key`,
    [days],
  );
  await deleteStoredFiles(
    storage,
    proofs.rows.map((r) => r.storage_key),
    log,
  );
  const claims = await db.query(
    `delete from venue_claims c
      where c.status <> 'pending' and c.decided_at < now() - make_interval(days => $1)
        and not exists (select 1 from venue_owners vo where vo.claim_id = c.id)`,
    [days],
  );
  return { proofsDeleted: proofs.rowCount ?? 0, claimsDeleted: claims.rowCount ?? 0 };
}
