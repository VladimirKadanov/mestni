import type { I18n } from '~/lib/i18n';
import { legalPage, type LegalDoc } from '~/lib/legal';

export async function Legal({ doc, i18n }: { doc: LegalDoc; i18n: I18n }) {
  const { html, draft } = await legalPage(doc, i18n.locale);
  return (
    <div className="wrap reading">
      {draft ? <p className="msg">{i18n.w.legal.draft}</p> : null}
      {/* Our own text from site/src in this repository, not anyone's input. */}
      <article className="legal" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
