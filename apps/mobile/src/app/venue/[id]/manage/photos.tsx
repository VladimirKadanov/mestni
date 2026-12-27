import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Button, Text, space } from '@mestni/ui';
import { ProofPicker } from '@/components/owner/ProofPicker';
import { useProofQueue } from '@/components/owner/useProofQueue';
import { PhotoThumb } from '@/components/photos/PhotoThumb';
import { FormError } from '@/components/revenue/FormError';
import { Screen } from '@/components/Screen';
import { ErrorState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { confirmDestructive } from '@/lib/confirm';
import { photoErrorMessage } from '@/lib/photos';
import { uploadOwnerPhoto } from '@/lib/photoUpload';
import { useVenue } from '@/lib/queries';
import { MAX_OWNER_PHOTOS } from '@/lib/revenue';
import { useDeleteOwnerPhoto, useOwnerPhotosChanged } from '@/lib/revenueQueries';

/** Photos the venue publishes itself: add up to ten, tap one to delete it. */
export default function OwnerPhotosScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, fill } = useI18n();
  const venue = useVenue(id);
  const queue = useProofQueue(uploadOwnerPhoto);
  const changed = useOwnerPhotosChanged(id);
  const remove = useDeleteOwnerPhoto(id);
  if (venue.isPending) return <Loading />;
  if (venue.isError) return <ErrorState error={venue.error} onRetry={() => void venue.refetch()} />;
  const photos = venue.data.ownerPhotos;
  const limit = fill(t.managePhotos.limit, { max: MAX_OWNER_PHOTOS });
  const waiting = queue.photos.filter((p) => p.status !== 'done').length;

  const upload = async () => {
    await queue.upload(id);
    queue.clearDone();
    changed();
  };

  return (
    <Screen scroll edges={['bottom']}>
      <Text variant="caption" tone="secondary">
        {t.managePhotos.rights}
      </Text>
      {photos.length ? (
        <View style={styles.grid}>
          {photos.map((p, i) => (
            <PhotoThumb
              key={p.id}
              photo={p}
              size={104}
              label={fill(t.managePhotos.photoOf, { index: i + 1, total: photos.length })}
              onPress={() =>
                confirmDestructive({
                  title: t.managePhotos.deleteTitle,
                  message: t.managePhotos.deleteBody,
                  confirmLabel: t.common.delete,
                  cancelLabel: t.common.cancel,
                  onConfirm: () => remove.mutate(p.id),
                })
              }
            />
          ))}
        </View>
      ) : (
        <Text variant="body" tone="secondary">
          {t.managePhotos.empty}
        </Text>
      )}
      <FormError error={remove.error} />

      {photos.length >= MAX_OWNER_PHOTOS ? (
        <Text variant="body">{limit}</Text>
      ) : (
        <>
          <Text variant="label" tone="secondary">
            {t.managePhotos.add}
          </Text>
          <ProofPicker
            photos={queue.photos}
            max={MAX_OWNER_PHOTOS - photos.length}
            onAdd={queue.add}
            onRemove={queue.remove}
            disabled={queue.uploading}
            errorText={(code, strings) =>
              code === 'photo_limit_reached' ? limit : photoErrorMessage(code, strings)
            }
          />
        </>
      )}
      {queue.uploading && queue.progress ? (
        <Text variant="bodyStrong" accessibilityLiveRegion="polite">
          {fill(t.managePhotos.uploading, { current: queue.progress.current, total: queue.progress.total })}
        </Text>
      ) : null}
      {waiting ? <Button label={t.managePhotos.upload} loading={queue.uploading} onPress={() => void upload()} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({ grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs } });
