import { fill } from '@/i18n/translate';
import { relativeDate } from '@/lib/format';
import { HIDE_REASONS, MAX_DECISION_NOTE } from '@/lib/owner';
import { hideReview, rejectReport } from '~/actions/admin';
import { ActionForm } from '~/components/ActionForm';
import { AdminShell, Outcome } from '~/components/AdminShell';
import { Link } from '~/components/Link';
import { Bars } from '~/components/Score';
import { getQueues, requireAdmin } from '~/lib/admin';
import { getI18n } from '~/lib/i18n';
import { privateMeta } from '~/lib/meta';
import { one } from '~/lib/routes';

type Props = PageProps<'/[locale]/admin/reports'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.admin.reports);

/** Open reports, oldest first: hide the review and tell its author why, or reject the report. */
export default async function Reports({ params, searchParams }: Props) {
  const i18n = await getI18n(params);
  const { t, w, to, locale } = i18n;
  await requireAdmin(i18n, '/admin/reports');
  const { reports } = await getQueues();
  const query = await searchParams;
  const done = one(query.done);
  const unsent = one(query.mail) === 'failed';
  return (
    <AdminShell current="reports" title={t.admin.reports} i18n={i18n}>
      {done === 'hidden' ? <Outcome lines={unsent ? [t.admin.hiddenEmailFailed] : [t.admin.hidden]} warning={unsent ? '' : null} /> : null}
      {done === 'rejected' ? <Outcome lines={[t.admin.reportRejected]} /> : null}
      {reports.length ? null : <p>{t.admin.reportsEmpty}</p>}
      {reports.map((report) => {
        const r = report.review;
        return (
          <article key={report.id} className="card stack">
            <div className="row between">
              <h2 className="badge warm">{fill(t.admin.reportReason, { reason: t.report.reasons[report.reason] })}</h2>
              <span className="small quiet">{relativeDate(report.createdAt, t, locale)}</span>
            </div>
            {report.note ? (
              <dl className="kv">
                <div>
                  <dt>{t.admin.reporterNote}</dt>
                  <dd>{report.note}</dd>
                </div>
              </dl>
            ) : null}
            <div className="quote">
              <div className="row between">
                <b>{fill(t.admin.reviewBy, { name: r.authorDisplayName ?? t.review.anonymous })}</b>
                <Bars rating={r.rating} i18n={i18n} />
              </div>
              {r.body ? <p>{r.body}</p> : null}
              <p className="small">
                <Link href={to(`/venue/${r.venueId}`)}>{r.venueName}</Link>
              </p>
              {r.status === 'hidden' ? <p className="small quiet">{t.admin.reviewHidden}</p> : null}
            </div>
            <div className="acts">
            {r.status === 'published' ? (
              <details>
                <summary>{t.admin.hide}</summary>
                <div className="under">
                  <ActionForm action={hideReview.bind(null, locale, r.id)} submit={t.admin.confirmHide} busy={w.form.working}>
                    <fieldset className="stack-sm">
                      <legend>{t.admin.hideReasonLabel}</legend>
                      <div className="options tight">
                        {HIDE_REASONS.map((x) => (
                          <label key={x}>
                            <input type="radio" name="reason" value={x} required />
                            {t.admin.hideReasons[x]}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <div className="field">
                      <label htmlFor={`why-${report.id}`}>{t.admin.explanationLabel}</label>
                      <textarea
                        className="input"
                        id={`why-${report.id}`}
                        name="explanation"
                        maxLength={MAX_DECISION_NOTE}
                        required
                        aria-describedby={`why-hint-${report.id}`}
                      />
                      <p className="small quiet" id={`why-hint-${report.id}`}>
                        {t.admin.explanationWarning}
                      </p>
                    </div>
                  </ActionForm>
                </div>
              </details>
            ) : null}
            <ActionForm action={rejectReport.bind(null, locale, report.id)} submit={t.admin.rejectReport} busy={w.form.working} tone="second" />
            </div>
          </article>
        );
      })}
    </AdminShell>
  );
}
