/**
 * Venue owners and administration: form checks, labels and error sentences.
 * Plain TypeScript (no React Native) so it is unit-tested in Node.
 *
 * The checks mirror the API's (openapi.yaml), so most mistakes are caught
 * before a request; the server's 400 `details` still win (see `serverFields`).
 */
import type { Strings } from '@/i18n/strings';
import { ApiError, errorMessage } from './errors';
import type { ClaimStatus, HideReason, Me, VenueDetail } from './types';

/** The API keeps at most this many proof images per claim. */
export const MAX_PROOFS_PER_CLAIM = 3;
export const MAX_CLAIM_NOTE = 1000;
export const MAX_REPLY = 2000;
export const MAX_DECISION_NOTE = 1000;
export const MAX_HOURS = 255;

/** Same pattern as the API's phone fields. */
const PHONE = /^\+?[0-9][0-9 ()\-./]{2,31}$/;
/** Loose on purpose: the server has the final word, this only catches typos. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidPhone(value: string): boolean {
  return PHONE.test(value.trim());
}

export function isValidEmail(value: string): boolean {
  const v = value.trim();
  return v.length <= 254 && EMAIL.test(v);
}

// ------------------------------------------------------------------ claims

/** "Are you the owner?" shows only for unclaimed venues the viewer doesn't own. */
export function canClaim(venue: Pick<VenueDetail, 'isClaimed' | 'viewer'>): boolean {
  return !venue.isClaimed && !venue.viewer.isOwner;
}

export interface ClaimDraft {
  contactEmail: string;
  contactPhone: string;
  note: string;
  photoCount: number;
}

export type ClaimField = 'contactEmail' | 'contactPhone' | 'note' | 'photos';

/** Fields that need fixing before the claim can be sent (empty: ready). */
export function validateClaim(d: ClaimDraft): ClaimField[] {
  const bad: ClaimField[] = [];
  if (!isValidEmail(d.contactEmail)) bad.push('contactEmail');
  if (!isValidPhone(d.contactPhone)) bad.push('contactPhone');
  if (d.note.trim().length > MAX_CLAIM_NOTE) bad.push('note');
  if (d.photoCount < 1 || d.photoCount > MAX_PROOFS_PER_CLAIM) bad.push('photos');
  return bad;
}

/** The request body for POST /v1/venues/{id}/claims. */
export function claimBody(d: ClaimDraft): { contactEmail: string; contactPhone: string; note?: string } {
  const note = d.note.trim();
  return { contactEmail: d.contactEmail.trim(), contactPhone: d.contactPhone.trim(), ...(note ? { note } : {}) };
}

/** How many more proof photos a claim can take: none once it is decided. */
export function proofsLeft(claim: { status: ClaimStatus; proofCount: number }): number {
  if (claim.status !== 'pending') return 0;
  return Math.max(0, MAX_PROOFS_PER_CLAIM - claim.proofCount);
}

export function claimStatusLabel(status: ClaimStatus, t: Strings): string {
  return t.myClaims.status[status];
}

/** Badge tone: green for approved, paprika for everything that needs attention or ended. */
export function claimStatusTone(status: ClaimStatus): 'trust' | 'primary' {
  return status === 'approved' ? 'trust' : 'primary';
}

/** "My claims" in Profile: only for people who have a claim or own a venue. */
export function showClaimsEntry(me: Pick<Me, 'ownedVenues'> | null, claimCount: number): boolean {
  return claimCount > 0 || (me?.ownedVenues.length ?? 0) > 0;
}

// ------------------------------------------------------------------ venue details

export type VenueField = 'phone' | 'website' | 'openingHours' | 'priceLevel' | 'menuUrl';
export const VENUE_FIELDS: readonly VenueField[] = ['phone', 'website', 'openingHours', 'priceLevel', 'menuUrl'];

export interface VenueDraft {
  phone: string;
  website: string;
  openingHours: string;
  priceLevel: number | null;
  menuUrl: string;
}

export type VenuePatch = Partial<{
  phone: string | null;
  website: string | null;
  openingHours: string | null;
  priceLevel: number | null;
  menuUrl: string | null;
}>;

export function venueDraft(v: Pick<VenueDetail, 'phone' | 'website' | 'openingHours' | 'priceLevel' | 'menuUrl'>): VenueDraft {
  return {
    phone: v.phone ?? '',
    website: v.website ?? '',
    openingHours: v.openingHours ?? '',
    priceLevel: v.priceLevel ?? null,
    menuUrl: v.menuUrl ?? '',
  };
}

/**
 * A typed address without a scheme gets `https://` ("mestni.bg" ->
 * "https://mestni.bg"); one with a scheme is kept as typed.
 */
export function withScheme(url: string): string {
  const v = url.trim();
  if (!v) return v;
  return /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`;
}

function isUrl(value: string, protocols: readonly string[]): boolean {
  if (/\s/.test(value) || value.length > 2048) return false;
  const m = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]+)/i.exec(value);
  return !!m && protocols.includes(m[1]!.toLowerCase()) && m[2]!.includes('.');
}

/**
 * Compare the form with the venue and build the PATCH body: only changed
 * fields, empty text clears a field (null). `errors` lists fields to fix;
 * when it is non-empty `patch` must not be sent.
 */
export function venuePatch(original: VenueDraft, draft: VenueDraft): { patch: VenuePatch; errors: VenueField[] } {
  const errors: VenueField[] = [];
  const patch: VenuePatch = {};

  const phone = draft.phone.trim();
  if (phone && !isValidPhone(phone)) errors.push('phone');
  if (phone !== original.phone.trim()) patch.phone = phone || null;

  const website = withScheme(draft.website);
  if (website && !isUrl(website, ['http', 'https'])) errors.push('website');
  if (website !== original.website.trim()) patch.website = website || null;

  const hours = draft.openingHours.trim();
  if (hours.length > MAX_HOURS) errors.push('openingHours');
  if (hours !== original.openingHours.trim()) patch.openingHours = hours || null;

  if (draft.priceLevel !== original.priceLevel) {
    if (draft.priceLevel != null && !(Number.isInteger(draft.priceLevel) && draft.priceLevel >= 1 && draft.priceLevel <= 4)) {
      errors.push('priceLevel');
    }
    patch.priceLevel = draft.priceLevel;
  }

  const menu = withScheme(draft.menuUrl);
  if (menu && !isUrl(menu, ['https'])) errors.push('menuUrl');
  if (menu !== original.menuUrl.trim()) patch.menuUrl = menu || null;

  return { patch, errors };
}

/**
 * The fields a 400 `validation_error` names, among `known` (the server's
 * `details[].path` is the field name, e.g. "menuUrl").
 */
export function serverFields<F extends string>(err: unknown, known: readonly F[]): F[] {
  if (!(err instanceof ApiError) || err.code !== 'validation_error') return [];
  const out = new Set<F>();
  for (const d of err.details) {
    const field = d.path.split('.')[0] as F;
    if (known.includes(field)) out.add(field);
  }
  return [...out];
}

// ------------------------------------------------------------------ replies

/** The reply as it will be sent, or null when it is empty or too long. */
export function replyBody(text: string): string | null {
  const v = text.trim();
  return v.length >= 1 && v.length <= MAX_REPLY ? v : null;
}

// ------------------------------------------------------------------ administration

/** In the order of the terms of use, section 3. */
export const HIDE_REASONS: readonly HideReason[] = [
  'fake',
  'conflict_of_interest',
  'paid',
  'offensive',
  'personal_data',
  'spam',
  'photo',
  'illegal',
];

/** Statuses the admin claims screen filters by (withdrawn ones aren't worth a tab). */
export const ADMIN_CLAIM_FILTERS = ['pending', 'approved', 'rejected'] as const satisfies readonly ClaimStatus[];
export type AdminClaimFilter = (typeof ADMIN_CLAIM_FILTERS)[number];

/** 403 on an admin endpoint: the role was taken away; leave the section. */
export function isForbidden(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 403 || err.code === 'forbidden');
}

/** Lines to show after a claim was approved or rejected. */
export function decisionSummary(
  d: { status: ClaimStatus; emailSent: boolean; hiddenReviewId: string | null; rejectedClaimIds: readonly string[] },
  t: Strings,
  plural: (forms: Strings['admin']['rejectedOthers'], count: number) => string,
): { lines: string[]; warning: string | null } {
  const lines = [d.status === 'approved' ? t.admin.approved : t.admin.claimRejected];
  if (d.hiddenReviewId) lines.push(t.admin.hiddenOwnReview);
  if (d.rejectedClaimIds.length) lines.push(plural(t.admin.rejectedOthers, d.rejectedClaimIds.length));
  return { lines, warning: d.emailSent ? null : t.admin.decisionEmailFailed };
}

/** A sentence for the owner and admin flows' error codes; anything else as usual. */
export function ownerErrorMessage(err: unknown, t: Strings): string {
  if (!(err instanceof ApiError)) return errorMessage(err, t);
  switch (err.code) {
    case 'venue_claimed':
      return t.claim.venueClaimed;
    case 'claim_pending':
      return t.claim.claimPending;
    case 'claim_not_pending':
      return t.myClaims.notPending;
    case 'proof_limit_reached':
      return t.myClaims.proofLimit;
    case 'proof_required':
      return t.admin.proofRequired;
    case 'owner_cannot_review':
      return t.owner.cannotReview;
    case 'already_hidden':
      return t.admin.alreadyHidden;
    case 'report_resolved':
      return t.admin.reportResolved;
    case 'forbidden':
      return t.admin.noAccess;
    default:
      return errorMessage(err, t);
  }
}
