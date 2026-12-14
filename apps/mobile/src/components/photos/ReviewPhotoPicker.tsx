import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Button, Text, colors, palette, radius, space } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { MAX_PHOTOS_PER_REVIEW, photoErrorMessage, photosLeft, type LocalPhoto } from '@/lib/photos';
import { canUseCamera, pickFromLibrary, preparePhoto, takePhoto, type PickResult } from '@/lib/photoUpload';
import type { Photo } from '@/lib/types';
import { photoSrc } from './PhotoThumb';

const SIZE = 96;

export interface PhotoChanges {
  /** The review's photos on the server. */
  existing: Photo[];
  /** Of those, the ones to delete when the form is saved. */
  removedIds: string[];
  /** Picked here, uploaded after the review is saved. */
  local: LocalPhoto[];
  onToggleRemoved: (photoId: string) => void;
  onAdd: (photos: LocalPhoto[]) => void;
  onRemoveLocal: (key: string) => void;
}

let nextKey = 0;

/**
 * The photos part of the review form: current photos (tap × to mark one for
 * deletion, tap again to keep it), new ones from the library or the camera,
 * up to 6 in all. Nothing is sent until the form is saved.
 */
export function ReviewPhotoPicker({ changes, disabled }: { changes: PhotoChanges; disabled: boolean }) {
  const { t, fill } = useI18n();
  const { existing, removedIds, local } = changes;
  const [preparing, setPreparing] = useState(0);
  const [problem, setProblem] = useState<{ message: string; settings?: boolean } | null>(null);

  const kept = existing.filter((p) => !removedIds.includes(p.id)).length;
  const left = photosLeft(kept, local.length + preparing);

  const handle = async (result: PickResult) => {
    if (result.status === 'canceled') return;
    if (result.status === 'denied') {
      setProblem({ message: t.photos.cameraDenied, settings: !result.canAskAgain });
      return;
    }
    if (result.status === 'unavailable') {
      setProblem({ message: t.photos.cameraUnavailable });
      return;
    }
    const assets = result.assets.slice(0, left);
    setPreparing((n) => n + assets.length);
    let failed = false;
    const ready: LocalPhoto[] = [];
    for (const asset of assets) {
      try {
        const prepared = await preparePhoto(asset);
        ready.push({ key: `p${++nextKey}`, ...prepared, status: 'pending' });
      } catch {
        failed = true;
      } finally {
        setPreparing((n) => n - 1);
      }
    }
    if (ready.length) changes.onAdd(ready);
    if (failed) setProblem({ message: t.photos.pickFailed });
  };

  const pick = (from: 'library' | 'camera') => {
    setProblem(null);
    const run = from === 'library' ? pickFromLibrary(left) : takePhoto();
    run.then(handle).catch(() => setProblem({ message: t.photos.pickFailed }));
  };

  return (
    <View style={styles.wrap}>
      <Text variant="label" tone="secondary">
        {t.photos.title}
      </Text>

      {existing.length || local.length || preparing ? (
        <View style={styles.grid}>
          {existing.map((p, i) => {
            const removed = removedIds.includes(p.id);
            return (
              <Tile key={p.id} uri={photoSrc(p.urls.thumb)} dimmed={removed} label={fill(t.photos.photoOf, { index: i + 1, total: existing.length })}>
                {removed ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t.photos.undoRemove}
                    disabled={disabled}
                    onPress={() => changes.onToggleRemoved(p.id)}
                    style={styles.undo}
                  >
                    <Ionicons name="arrow-undo" size={18} color={palette.white} />
                    <Text variant="caption" style={styles.undoText} numberOfLines={2}>
                      {t.photos.willBeRemoved}
                    </Text>
                  </Pressable>
                ) : (
                  <RemoveButton label={t.photos.remove} disabled={disabled} onPress={() => changes.onToggleRemoved(p.id)} />
                )}
              </Tile>
            );
          })}
          {local.map((p) => (
            <View key={p.key} style={styles.localWrap}>
              <Tile uri={p.uri} failed={p.status === 'failed'} label={t.photos.title}>
                {p.status === 'uploading' ? (
                  <View style={styles.overlay}>
                    <ActivityIndicator color={palette.white} />
                  </View>
                ) : p.status === 'done' ? (
                  <View style={styles.doneBadge}>
                    <Ionicons name="checkmark" size={16} color={palette.white} />
                  </View>
                ) : (
                  <RemoveButton label={t.photos.remove} disabled={disabled} onPress={() => changes.onRemoveLocal(p.key)} />
                )}
              </Tile>
              {p.status === 'failed' ? (
                <Text variant="caption" tone="primary" style={styles.tileError} accessibilityLabel={photoErrorMessage(p.error, t)}>
                  {t.photos.notUploaded}
                </Text>
              ) : null}
            </View>
          ))}
          {Array.from({ length: preparing }, (_, i) => (
            <View key={`prep${i}`} style={[styles.tile, styles.placeholder]} accessibilityLabel={t.photos.preparing}>
              <ActivityIndicator color={colors.primary} />
            </View>
          ))}
        </View>
      ) : null}

      {left > 0 ? (
        <View style={styles.buttons}>
          <Button
            label={t.photos.fromLibrary}
            variant="secondary"
            fullWidth={false}
            disabled={disabled}
            leading={<Ionicons name="images-outline" size={18} color={colors.text} />}
            onPress={() => pick('library')}
          />
          {canUseCamera ? (
            <Button
              label={t.photos.takePhoto}
              variant="secondary"
              fullWidth={false}
              disabled={disabled}
              leading={<Ionicons name="camera-outline" size={18} color={colors.text} />}
              onPress={() => pick('camera')}
            />
          ) : null}
        </View>
      ) : null}
      <Text variant="caption" tone="secondary">
        {left > 0 ? fill(t.photos.hint, { max: MAX_PHOTOS_PER_REVIEW }) : fill(t.photos.limit, { max: MAX_PHOTOS_PER_REVIEW })}
      </Text>
      {problem ? (
        <View style={styles.problem} accessibilityLiveRegion="polite">
          <Text variant="caption" tone="primary">
            {problem.message}
          </Text>
          {problem.settings ? (
            <Button label={t.near.openSettings} variant="ghost" fullWidth={false} onPress={() => void Linking.openSettings()} />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function Tile({
  uri,
  label,
  dimmed,
  failed,
  children,
}: {
  uri: string;
  label: string;
  dimmed?: boolean;
  failed?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <View style={[styles.tile, failed && styles.failedTile]}>
      <Image source={uri} style={[styles.image, dimmed && styles.dimmed]} contentFit="cover" accessibilityLabel={label} />
      {children}
    </View>
  );
}

function RemoveButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.remove, pressed && { opacity: 0.7 }, disabled && { opacity: 0.4 }]}
    >
      <Ionicons name="close" size={16} color={palette.white} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  localWrap: { width: SIZE, gap: space.xxs },
  tile: { width: SIZE, height: SIZE, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.field },
  failedTile: { borderWidth: 2, borderColor: colors.primary },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  dimmed: { opacity: 0.35 },
  remove: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(35,28,23,0.7)',
  },
  undo: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    padding: 4,
    backgroundColor: 'rgba(35,28,23,0.55)',
  },
  undoText: { color: palette.white, textAlign: 'center', fontSize: 12, lineHeight: 15 },
  overlay: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(35,28,23,0.4)',
  },
  doneBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.trust,
  },
  tileError: { fontSize: 12, lineHeight: 15 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  problem: { gap: space.xxs },
});
