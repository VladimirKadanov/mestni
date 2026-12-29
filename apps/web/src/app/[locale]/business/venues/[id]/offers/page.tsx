import { fill } from '@/i18n/translate';
import { MAX_DECISION_NOTE } from '@/lib/owner';
import { MAX_OFFER_BODY, MAX_OFFER_TITLE, newOfferDraft, offerDates, offerTone, type OfferDraft } from '@/lib/revenue';
import { hideOffer, restoreOffer } from '~/actions/admin';
import { deleteOffer, saveOffer } from '~/actions/manage';
import { ActionForm } from '~/components/ActionForm';
import { ManageShell, NeedsPlan } from '~/components/ManageShell';
import { getI18n, type I18n } from '~/lib/i18n';
import { loadManaged } from '~/lib/manage';
import { privateMeta } from '~/lib/meta';

type Props = PageProps<'/[locale]/business/venues/[id]/offers'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.manage.offers);

export default async function ManageOffers({ params }: Props) {
  const i18n = await getI18n(params);
  const { t, w, locale } = i18n;
  const { venue, manage, isAdmin } = await loadManaged(i18n, (await params).id, '/offers');
  const m = t.manageOffers;
  const hasPlan = manage.plan != null;
  return (
    <ManageShell venue={venue} current="/offers" title={t.manage.offers} i18n={i18n} pending={manage.pendingReservations}>
      {hasPlan ? (
        <details className="card" open={!manage.offers.length}>
          <summary>
            <b>{m.add}</b>
          </summary>
          {/* A published offer joins the list below: the form starts over. */}
          <OfferForm key={manage.offers[0]?.id ?? ''} id="new" draft={newOfferDraft()} venueId={venue.id} offerId={null} i18n={i18n} />
        </details>
      ) : (
        <NeedsPlan venueId={venue.id} i18n={i18n} />
      )}
      {manage.offers.length ? null : <p>{m.empty}</p>}
      {manage.offers.map((o) => (
        <article key={o.id} className="card stack-sm">
          <div className="row between">
            <h2>{o.title}</h2>
            <span className={offerTone(o.status) === 'trust' ? 'badge' : 'badge warm'}>{m.status[o.status]}</span>
          </div>
          <p className="quiet">{offerDates(o, t)}</p>
          {o.body ? <p className="lines">{o.body}</p> : null}
          {o.status === 'hidden' ? (
            <>
              <p className="msg">{fill(m.hiddenBecause, { reason: o.hiddenReason ?? '' })}</p>
              {isAdmin ? <ActionForm action={restoreOffer.bind(null, locale, venue.id, o.id)} submit={m.restore} tone="second" /> : null}
            </>
          ) : (
            <>
              {!hasPlan && o.status !== 'ended' ? <p className="small quiet">{m.notShown}</p> : null}
              {hasPlan ? (
                <details>
                  <summary>{m.edit}</summary>
                  <OfferForm id={o.id} draft={o} venueId={venue.id} offerId={o.id} i18n={i18n} />
                </details>
              ) : null}
              <ActionForm
                action={deleteOffer.bind(null, locale, venue.id, o.id)}
                submit={t.common.delete}
                tone="link"
                confirm={`${m.deleteTitle}\n\n${m.deleteBody}`}
              />
              {isAdmin && o.status !== 'ended' ? (
                <details>
                  <summary>{m.hide}</summary>
                  <div className="under">
                    <ActionForm action={hideOffer.bind(null, locale, venue.id, o.id)} submit={m.hide} busy={w.form.working} tone="second">
                      <div className="field">
                        <label htmlFor={`why-${o.id}`}>{m.hideExplain}</label>
                        <textarea className="input short" id={`why-${o.id}`} name="explanation" maxLength={MAX_DECISION_NOTE} required aria-describedby={`why-hint-${o.id}`} />
                        <p className="small quiet" id={`why-hint-${o.id}`}>
                          {m.hideHint}
                        </p>
                      </div>
                    </ActionForm>
                  </div>
                </details>
              ) : null}
            </>
          )}
        </article>
      ))}
    </ManageShell>
  );
}

function OfferForm({ id, draft, venueId, offerId, i18n }: { id: string; draft: OfferDraft; venueId: string; offerId: string | null; i18n: I18n }) {
  const m = i18n.t.manageOffers;
  return (
    <div className="under">
      <ActionForm action={saveOffer.bind(null, i18n.locale, venueId, offerId)} submit={offerId ? m.saveEdit : m.save} busy={i18n.w.form.working}>
        <div className="field">
          <label htmlFor={`title-${id}`}>{m.titleLabel}</label>
          <input className="input" id={`title-${id}`} name="title" maxLength={MAX_OFFER_TITLE} required defaultValue={draft.title} placeholder={m.titlePlaceholder} />
        </div>
        <div className="field">
          <label htmlFor={`body-${id}`}>{m.bodyLabel}</label>
          <textarea className="input" id={`body-${id}`} name="body" maxLength={MAX_OFFER_BODY} defaultValue={draft.body} aria-describedby={`hint-${id}`} />
          <p className="small quiet" id={`hint-${id}`}>
            {m.bodyHint}
          </p>
        </div>
        <div className="pair">
          <div className="field">
            <label htmlFor={`from-${id}`}>{m.from}</label>
            <input className="input" type="date" id={`from-${id}`} name="startsOn" required defaultValue={draft.startsOn} />
          </div>
          <div className="field">
            <label htmlFor={`to-${id}`}>{m.to}</label>
            <input className="input" type="date" id={`to-${id}`} name="endsOn" required defaultValue={draft.endsOn} />
          </div>
        </div>
      </ActionForm>
    </div>
  );
}
