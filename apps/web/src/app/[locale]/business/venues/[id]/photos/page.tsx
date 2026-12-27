import { fill } from '@/i18n/translate';
import { MAX_OWNER_PHOTOS } from '@/lib/revenue';
import { deleteOwnerPhoto } from '~/actions/manage';
import { ActionForm } from '~/components/ActionForm';
import { ManageHead } from '~/components/ManageHead';
import { OwnerPhotoUploader } from '~/components/OwnerPhotoUploader';
import { getI18n } from '~/lib/i18n';
import { loadManaged } from '~/lib/manage';
import { privateMeta } from '~/lib/meta';
import { photoSrc } from '~/lib/photos';

type Props = PageProps<'/[locale]/business/venues/[id]/photos'>;

export const generateMetadata = async ({ params }: Props) => privateMeta((await getI18n(params)).t.manage.photos);

export default async function ManagePhotos({ params }: Props) {
  const i18n = await getI18n(params);
  const { t, locale } = i18n;
  const { venue } = await loadManaged(i18n, (await params).id, '/photos');
  const m = t.managePhotos;
  const photos = venue.ownerPhotos;
  return (
    <div className="wrap reading stack-lg">
      <ManageHead venue={venue} current="/photos" title={t.manage.photos} i18n={i18n} />
      <p>{t.manage.photosEntry}. {m.rights}</p>
      {photos.length ? (
        <ul className="picked wide">
          {photos.map((p, i) => (
            <li key={p.id}>
              <img src={photoSrc(p.urls.thumb)} alt={`${t.ownerPhotos.caption} ${i + 1}`} />
              <ActionForm
                action={deleteOwnerPhoto.bind(null, locale, venue.id, p.id)}
                submit={
                  <>
                    {t.common.delete}
                    <span className="sr"> {i + 1}</span>
                  </>
                }
                tone="link"
                confirm={`${m.deleteTitle}\n\n${m.deleteBody}`}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p>{m.empty}</p>
      )}
      {photos.length < MAX_OWNER_PHOTOS ? (
        <OwnerPhotoUploader venueId={venue.id} count={photos.length} t={{ managePhotos: m, photos: t.photos, errors: t.errors }} />
      ) : (
        <p>{fill(m.limit, { max: MAX_OWNER_PHOTOS })}</p>
      )}
    </div>
  );
}
