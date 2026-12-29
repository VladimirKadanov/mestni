import { fill, plural } from '@/i18n/translate';
import { longDate, sofiaISODate, venueName } from '@/lib/format';
import { ADMIN_CLAIM_FILTERS, claimStatusLabel, decisionSummary, MAX_DECISION_NOTE } from '@/lib/owner';
import type { AdminClaim } from '@/lib/types';
import { decideClaim, removeOwner } from '~/actions/admin';
import { ActionForm } from '~/components/ActionForm';
import { AdminShell, Outcome } from '~/components/AdminShell';
import { Link } from '~/components/Link';
import { Photos } from '~/components/Photos';
import { adminCall, requireAdmin } from '~/lib/admin';
import { authedCall } from '~/lib/api';
import { getI18n, type I18n } from '~/lib/i18n';
import { privateMeta } from '~/lib/meta';
import { viewerWords } from '~/lib/photos';
import { one } from '~/lib/routes';

type Props = PageProps<'/[locale]/admin/claims'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.admin.claims);

/** Ownership claims: those waiting, oldest first, and the decided ones as history. */
export default async function Claims({ params, searchParams }: Props) {
  const i18n = await getI18n(params);
  const { t, to, locale } = i18n;
  await requireAdmin(i18n, '/admin/claims');
  const query = await searchParams;
  const status = ADMIN_CLAIM_FILTERS.find((s) => s === one(query.status)) ?? 'pending';
  const { items } = await adminCall(authedCall((api) => api.GET('/v1/admin/claims', { params: { query: { status } } })));
  const done = one(query.done);
  const others = Math.min(Number(one(query.others)) || 0, 100);
  const outcome =
    done === 'approved' || done === 'rejected'
      ? decisionSummary(
          {
            status: done,
            emailSent: one(query.mail) !== 'failed',
            hiddenReviewId: one(query.review) === 'hidden' ? 'hidden' : null,
            rejectedClaimIds: Array<string>(others).fill(''),
          },
          t,
          (forms, n) => plural(forms, n, locale),
        )
      : null;
  return (
    <AdminShell current="claims" title={t.admin.claims} i18n={i18n}>
      {outcome ? <Outcome {...outcome} /> : null}
      {done === 'removed' ? <Outcome lines={[t.admin.ownerRemoved]} /> : null}
      <nav className="chips">
        {ADMIN_CLAIM_FILTERS.map((s) => (
          <Link key={s} className="chip" href={to(s === 'pending' ? '/admin/claims' : `/admin/claims?status=${s}`)} aria-current={s === status ? 'true' : undefined}>
            {t.admin.filter[s]}
          </Link>
        ))}
      </nav>
      {items.length ? null : <p>{t.admin.claimsEmpty}</p>}
      {items.map((c) => (
        <Claim key={c.id} claim={c} i18n={i18n} />
      ))}
    </AdminShell>
  );
}

function Claim({ claim: c, i18n }: { claim: AdminClaim; i18n: I18n }) {
  const { t, w, to, locale } = i18n;
  const pending = c.status === 'pending';
  const day = (iso: string) => longDate(sofiaISODate(new Date(iso)), t);
  const facts: [string, string | null][] = [
    [t.admin.claimant, [c.claimant.displayName, c.claimant.email].filter(Boolean).join(' · ')],
    [t.admin.contact, `${c.contactEmail} · ${c.contactPhone}`],
    [t.admin.note, c.note],
    [t.myClaims.teamNote, c.decisionNote],
  ];
  const decide = (decision: 'approve' | 'reject') => {
    const approve = decision === 'approve';
    const id = `${decision}-${c.id}`;
    return (
      <details className={approve ? 'main' : undefined}>
        <summary>{approve ? t.admin.approve : t.admin.reject}</summary>
        <div className="under">
          <ActionForm
            action={decideClaim.bind(null, locale, c.id, decision)}
            submit={approve ? t.admin.confirmApprove : t.admin.confirmReject}
            busy={w.form.working}
            tone={approve ? 'primary' : 'second'}
          >
            <div className="field">
              <label htmlFor={id}>{approve ? t.admin.approveNoteLabel : t.admin.rejectNoteLabel}</label>
              <textarea className="input short" id={id} name="note" maxLength={MAX_DECISION_NOTE} required={!approve} aria-describedby={`${id}-hint`} />
              <p className="small quiet" id={`${id}-hint`}>
                {t.admin.noteHint}
              </p>
            </div>
          </ActionForm>
        </div>
      </details>
    );
  };
  return (
    <article className="card stack">
      <div className="row between">
        <h2>
          <Link href={to(`/venue/${c.venue.id}`)}>{venueName(c.venue, locale)}</Link>
        </h2>
        <span className={c.status === 'approved' ? 'badge' : 'badge warm'}>{claimStatusLabel(c.status, t)}</span>
      </div>
      <p className="small quiet">{c.decidedAt ? fill(t.admin.decidedOn, { date: day(c.decidedAt) }) : fill(t.admin.submittedOn, { date: day(c.createdAt) })}</p>
      {pending && c.venue.isClaimed ? <p className="msg">{t.admin.venueAlreadyClaimed}</p> : null}
      <dl className="kv cols">
        {facts.map(([label, value]) =>
          value ? (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ) : null,
        )}
      </dl>
      <div className="stack-sm">
        <h3>{t.admin.proofs}</h3>
        {c.proofIds.length ? (
          <Photos
            className="strip"
            words={viewerWords(t)}
            photos={c.proofIds.map((id, i) => {
              const src = `/api/proofs/${c.id}/${id}`;
              const caption = fill(t.admin.proofOf, { index: i + 1, total: c.proofIds.length });
              return { id, thumb: src, large: src, alt: caption, caption };
            })}
          />
        ) : (
          <p className="quiet">{t.admin.noProofs}</p>
        )}
      </div>
      {pending ? (
        <div className="acts">
          {decide('approve')}
          {decide('reject')}
        </div>
      ) : null}
      {c.status === 'approved' && c.venue.isClaimed ? (
        <ActionForm
          action={removeOwner.bind(null, locale, c.venue.id, c.claimant.id)}
          submit={t.admin.removeOwner}
          tone="link"
          confirm={`${t.admin.removeOwnerConfirmTitle}\n\n${t.admin.removeOwnerConfirmBody}`}
        />
      ) : null}
    </article>
  );
}
