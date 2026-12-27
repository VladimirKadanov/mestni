import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Button, Text, colors, palette, radius, space } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { photoErrorMessage, type LocalPhoto } from '@/lib/photos';
import { canUseCamera, pickFromLibrary, preparePhoto, takePhoto, type PickResult } from '@/lib/photoUpload';

const SIZE = 96;
let nextKey = 0;

/**
 * Proof photos for a venue claim: pick from the library or take one, each
 * prepared like a review photo (JPEG, at most 2048 px). Shows each photo's
 * upload state; nothing is sent from here.
 */
export function ProofPicker({
  photos,
  max,
  onAdd,
  onRemove,
  disabled,
  errorText = photoErrorMessage,
}: {
  photos: LocalPhoto[];
  /** How many photos may be added in all (picked ones included). */
  max: number;
  onAdd: (photos: LocalPhoto[]) => void;
  onRemove: (key: string) => void;
  disabled?: boolean;
  /** Why a photo failed; review photo wording unless given. */
  errorText?: typeof photoErrorMessage;
}) {
  const { t } = useI18n();
  const [preparing, setPreparing] = useState(0);
  const [problem, setProblem] = useState<{ message: string; settings?: boolean } | null>(null);
  const left = Math.max(0, max - photos.length - preparing);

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
    const ready: LocalPhoto[] = [];
    let failed = false;
    for (const asset of assets) {
      try {
        ready.push({ key: `proof${++nextKey}`, ...(await preparePhoto(asset)), status: 'pending' });
      } catch {
        failed = true;
      } finally {
        setPreparing((n) => n - 1);
      }
    }
    if (ready.length) onAdd(ready);
    if (failed) setProblem({ message: t.photos.pickFailed });
  };

  const pick = (from: 'library' | 'camera') => {
    setProblem(null);
    (from === 'library' ? pickFromLibrary(left) : takePhoto())
      .then(handle)
      .catch(() => setProblem({ message: t.photos.pickFailed }));
  };

  return (
    <View style={styles.wrap}>
      {photos.length || preparing ? (
        <View style={styles.grid}>
          {photos.map((p) => (
            <View key={p.key} style={styles.cell}>
              <View style={[styles.tile, p.status === 'failed' && styles.failed]}>
                <Image source={p.uri} style={styles.image} contentFit="cover" accessibilityLabel={t.claim.proofTitle} />
                {p.status === 'uploading' ? (
                  <View style={styles.overlay}>
                    <ActivityIndicator color={palette.white} />
                  </View>
                ) : p.status === 'done' ? (
                  <View style={styles.done}>
                    <Ionicons name="checkmark" size={16} color={palette.white} />
                  </View>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t.photos.remove}
                    disabled={disabled}
                    onPress={() => onRemove(p.key)}
                    hitSlop={8}
                    style={({ pressed }) => [styles.remove, pressed && { opacity: 0.7 }, disabled && { opacity: 0.4 }]}
                  >
                    <Ionicons name="close" size={16} color={palette.white} />
                  </Pressable>
                )}
              </View>
              {p.status === 'failed' ? (
                <Text variant="caption" tone="primary" style={styles.small}>
                  {errorText(p.error, t)}
                </Text>
              ) : null}
            </View>
          ))}
          {Array.from({ length: preparing }, (_, i) => (
            <View key={`prep${i}`} style={[styles.tile, styles.center]} accessibilityLabel={t.photos.preparing}>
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
      {problem ? (
        <View accessibilityLiveRegion="polite">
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

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  cell: { width: SIZE, gap: space.xxs },
  tile: { width: SIZE, height: SIZE, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.field },
  failed: { borderWidth: 2, borderColor: colors.primary },
  center: { alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  small: { fontSize: 12, lineHeight: 15 },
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
  overlay: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(35,28,23,0.4)',
  },
  done: {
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
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
});
