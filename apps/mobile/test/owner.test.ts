import { describe, expect, it } from 'vitest';
import { strings } from '@/i18n/strings';
import { plural } from '@/i18n/translate';
import { ApiError } from '@/lib/errors';
import {
  HIDE_REASONS,
  MAX_PROOFS_PER_CLAIM,
  canClaim,
  claimBody,
  claimStatusLabel,
  claimStatusTone,
  decisionSummary,
  isForbidden,
  isValidEmail,
  isValidPhone,
  ownerErrorMessage,
  proofsLeft,
  replyBody,
  serverFields,
  showClaimsEntry,
  validateClaim,
  venueDraft,
  venuePatch,
  withScheme,
  VENUE_FIELDS,
} from '@/lib/owner';

const bg = strings.bg;

describe('claim form', () => {
  const ok = { contactEmail: ' owner@primer.bg ', contactPhone: '+359 88 123 4567', note: '', photoCount: 1 };

  it('accepts a complete claim and trims it for the API', () => {
    expect(validateClaim(ok)).toEqual([]);
    expect(claimBody(ok)).toEqual({ contactEmail: 'owner@primer.bg', contactPhone: '+359 88 123 4567' });
    expect(claimBody({ ...ok, note: '  управител  ' }).note).toBe('управител');
  });

  it('needs 1 to 3 photos', () => {
    expect(validateClaim({ ...ok, photoCount: 0 })).toEqual(['photos']);
    expect(validateClaim({ ...ok, photoCount: MAX_PROOFS_PER_CLAIM })).toEqual([]);
    expect(validateClaim({ ...ok, photoCount: 4 })).toEqual(['photos']);
  });

  it('flags a bad email, phone or a long note', () => {
    expect(validateClaim({ ...ok, contactEmail: 'owner@', contactPhone: 'abc', note: 'x'.repeat(1001) })).toEqual([
      'contactEmail',
      'contactPhone',
      'note',
    ]);
  });

  it('checks phones like the API', () => {
    expect(isValidPhone('02 123 4567')).toBe(true);
    expect(isValidPhone('+359 (2) 123-45-67')).toBe(true);
    expect(isValidPhone('12')).toBe(false);
    expect(isValidPhone('+ 359')).toBe(false);
    expect(isValidEmail('a@b.bg')).toBe(true);
    expect(isValidEmail('a b@c.bg')).toBe(false);
  });
});

describe('claims', () => {
  const venue = (isClaimed: boolean, isOwner: boolean) => ({ isClaimed, viewer: { isOwner } });

  it('offers "Are you the owner?" only for unclaimed venues', () => {
    expect(canClaim(venue(false, false))).toBe(true);
    expect(canClaim(venue(true, false))).toBe(false);
    expect(canClaim(venue(false, true))).toBe(false);
  });

  it('counts the proof photos a pending claim can still take', () => {
    expect(proofsLeft({ status: 'pending', proofCount: 0 })).toBe(3);
    expect(proofsLeft({ status: 'pending', proofCount: 2 })).toBe(1);
    expect(proofsLeft({ status: 'pending', proofCount: 5 })).toBe(0);
    expect(proofsLeft({ status: 'rejected', proofCount: 0 })).toBe(0);
  });

  it('labels every status in both languages', () => {
    for (const s of ['pending', 'approved', 'rejected', 'withdrawn'] as const) {
      expect(claimStatusLabel(s, strings.bg)).not.toBe('');
      expect(claimStatusLabel(s, strings.en)).not.toBe('');
    }
    expect(claimStatusLabel('pending', bg)).toBe('Чака преглед');
    expect(claimStatusTone('approved')).toBe('trust');
    expect(claimStatusTone('rejected')).toBe('primary');
  });

  it('shows "My claims" only with a claim or an owned venue', () => {
    expect(showClaimsEntry(null, 0)).toBe(false);
    expect(showClaimsEntry({ ownedVenues: [] }, 0)).toBe(false);
    expect(showClaimsEntry({ ownedVenues: [] }, 1)).toBe(true);
    expect(showClaimsEntry({ ownedVenues: [{ id: 'v', name: 'Х', nameLatin: null }] }, 0)).toBe(true);
  });
});

describe('venue details form', () => {
  const venue = { phone: '02 123 4567', website: 'https://old.bg', openingHours: null, priceLevel: 2, menuUrl: null };
  const original = venueDraft(venue);

  it('sends nothing when nothing changed', () => {
    expect(venuePatch(original, { ...original })).toEqual({ patch: {}, errors: [] });
    expect(venuePatch(original, { ...original, phone: ' 02 123 4567 ' }).patch).toEqual({});
  });

  it('sends only changed fields and clears emptied ones', () => {
    const { patch, errors } = venuePatch(original, {
      ...original,
      phone: '',
      openingHours: ' Mo-Fr 10:00-22:00; Sa,Su 11:00-23:00 ',
      priceLevel: null,
      menuUrl: 'primer.bg/menu',
    });
    expect(errors).toEqual([]);
    expect(patch).toEqual({
      phone: null,
      openingHours: 'Mo-Fr 10:00-22:00; Sa,Su 11:00-23:00',
      priceLevel: null,
      menuUrl: 'https://primer.bg/menu',
    });
  });

  it('requires https for the menu, http or https for the website', () => {
    expect(venuePatch(original, { ...original, menuUrl: 'http://primer.bg/menu' }).errors).toEqual(['menuUrl']);
    expect(venuePatch(original, { ...original, website: 'http://new.bg' }).errors).toEqual([]);
    expect(venuePatch(original, { ...original, website: 'ftp://new.bg' }).errors).toEqual(['website']);
    expect(venuePatch(original, { ...original, website: 'not a site' }).errors).toEqual(['website']);
    expect(venuePatch(original, { ...original, phone: 'call us' }).errors).toEqual(['phone']);
    expect(venuePatch(original, { ...original, openingHours: 'x'.repeat(256) }).errors).toEqual(['openingHours']);
  });

  it('adds https:// to addresses typed without a scheme', () => {
    expect(withScheme('mestni.bg')).toBe('https://mestni.bg');
    expect(withScheme(' http://mestni.bg ')).toBe('http://mestni.bg');
    expect(withScheme('  ')).toBe('');
  });

  it('reads the fields a validation error names', () => {
    const err = new ApiError(400, 'validation_error', 'Invalid request', [
      { path: 'menuUrl', message: 'Invalid URL' },
      { path: 'other', message: 'x' },
    ]);
    expect(serverFields(err, VENUE_FIELDS)).toEqual(['menuUrl']);
    expect(serverFields(new ApiError(403, 'forbidden', 'no'), VENUE_FIELDS)).toEqual([]);
    expect(ApiError.from({ error: { code: 'validation_error', message: 'm', details: [{ path: 'phone', message: 'bad' }, 3] } }, { status: 400 }).details).toEqual([
      { path: 'phone', message: 'bad' },
    ]);
  });
});

describe('replies', () => {
  it('trims and checks the length', () => {
    expect(replyBody('  Благодарим!  ')).toBe('Благодарим!');
    expect(replyBody('   ')).toBeNull();
    expect(replyBody('x'.repeat(2001))).toBeNull();
    expect(replyBody('x'.repeat(2000))).toHaveLength(2000);
  });
});

describe('administration', () => {
  it('has a label for every hide reason', () => {
    for (const r of HIDE_REASONS) expect(bg.admin.hideReasons[r]).toBeTruthy();
    expect(HIDE_REASONS).toHaveLength(8);
  });

  it('summarises an approval and warns when the email failed', () => {
    const p = (forms: { one: string; other: string }, n: number) => plural(forms, n, 'bg');
    const summary = decisionSummary(
      { status: 'approved', emailSent: false, hiddenReviewId: 'r1', rejectedClaimIds: ['a', 'b'] },
      bg,
      p,
    );
    expect(summary.lines).toEqual([bg.admin.approved, bg.admin.hiddenOwnReview, plural(bg.admin.rejectedOthers, 2, 'bg')]);
    expect(summary.warning).toBe(bg.admin.decisionEmailFailed);
    expect(decisionSummary({ status: 'rejected', emailSent: true, hiddenReviewId: null, rejectedClaimIds: [] }, bg, p)).toEqual({
      lines: [bg.admin.claimRejected],
      warning: null,
    });
  });

  it('treats 403 as "not an admin any more"', () => {
    expect(isForbidden(new ApiError(403, 'forbidden', 'no'))).toBe(true);
    expect(isForbidden(new ApiError(404, 'not_found', 'no'))).toBe(false);
    expect(isForbidden(new Error('x'))).toBe(false);
  });

  it('has sentences for the owner and admin error codes', () => {
    expect(ownerErrorMessage(new ApiError(409, 'venue_claimed', ''), bg)).toBe(bg.claim.venueClaimed);
    expect(ownerErrorMessage(new ApiError(409, 'claim_pending', ''), bg)).toBe(bg.claim.claimPending);
    expect(ownerErrorMessage(new ApiError(422, 'proof_required', ''), bg)).toBe(bg.admin.proofRequired);
    expect(ownerErrorMessage(new ApiError(422, 'owner_cannot_review', ''), bg)).toBe(bg.owner.cannotReview);
    expect(ownerErrorMessage(new ApiError(0, 'network_error', ''), bg)).toBe(bg.errors.network);
  });
});
