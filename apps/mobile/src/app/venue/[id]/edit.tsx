import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { Button, Chip, Text, TextField, colors, space } from '@mestni/ui';
import { Screen } from '@/components/Screen';
import { ErrorState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { errorCode } from '@/lib/errors';
import { priceLabel, venueName } from '@/lib/format';
import {
  MAX_HOURS,
  VENUE_FIELDS,
  ownerErrorMessage,
  serverFields,
  venueDraft,
  venuePatch,
  type VenueDraft,
  type VenueField,
} from '@/lib/owner';
import { useUpdateVenue } from '@/lib/ownerQueries';
import { useVenue } from '@/lib/queries';
import type { VenueDetail } from '@/lib/types';

/** The owner's "Edit details": phone, website, opening hours, price level, menu link (modal). */
export default function EditVenueScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const venue = useVenue(id);
  if (venue.isPending) return <Loading />;
  if (venue.isError) return <ErrorState error={venue.error} onRetry={() => void venue.refetch()} />;
  return <EditForm venue={venue.data} />;
}

const PRICE_LEVELS = [1, 2, 3, 4] as const;

function EditForm({ venue }: { venue: VenueDetail }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [original] = useState(() => venueDraft(venue));
  const [draft, setDraft] = useState<VenueDraft>(original);
  const [bad, setBad] = useState<VenueField[]>([]);
  const update = useUpdateVenue(venue.id);

  const set = <K extends keyof VenueDraft>(key: K, value: VenueDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setBad((b) => b.filter((f) => f !== key));
  };

  const close = () =>
    router.canGoBack() ? router.back() : router.replace({ pathname: '/venue/[id]', params: { id: venue.id } });

  const submit = () => {
    const { patch, errors } = venuePatch(original, draft);
    setBad(errors);
    if (errors.length) return;
    if (Object.keys(patch).length === 0) {
      close();
      return;
    }
    update.mutate(patch, {
      onSuccess: close,
      onError: (err) => setBad(serverFields(err, VENUE_FIELDS)),
    });
  };

  const code = errorCode(update.error);
  const message =
    update.error == null
      ? null
      : code === 'validation_error'
        ? t.venueEdit.invalid
        : code === 'forbidden'
          ? t.venueEdit.forbidden
          : ownerErrorMessage(update.error, t);
  const err = (field: VenueField, text: string) => (bad.includes(field) ? text : undefined);

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: t.venueEdit.title }} />
      <Screen scroll edges={['bottom']} contentStyle={styles.content}>
        <Text variant="heading">{venueName(venue, locale)}</Text>
        <Text variant="caption" tone="secondary">
          {t.venueEdit.intro}
        </Text>

        <TextField
          label={t.venueEdit.phone}
          placeholder={t.venueEdit.phonePlaceholder}
          value={draft.phone}
          onChangeText={(v) => set('phone', v)}
          keyboardType="phone-pad"
          inputMode="tel"
          error={err('phone', t.venueEdit.phoneInvalid)}
        />
        <TextField
          label={t.venueEdit.website}
          placeholder={t.venueEdit.websitePlaceholder}
          value={draft.website}
          onChangeText={(v) => set('website', v)}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          inputMode="url"
          error={err('website', t.venueEdit.websiteInvalid)}
        />
        <TextField
          label={t.venueEdit.hours}
          placeholder="Mo-Fr 10:00-22:00; Sa,Su 11:00-23:00"
          value={draft.openingHours}
          onChangeText={(v) => set('openingHours', v)}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={MAX_HOURS}
          helper={t.venueEdit.hoursHint}
          error={err('openingHours', t.venueEdit.hoursInvalid)}
        />

        <View style={styles.block}>
          <Text variant="label" tone="secondary">
            {t.venueEdit.price}
          </Text>
          <View style={styles.chips} accessibilityRole="radiogroup">
            <Chip label={t.venueEdit.priceNone} selected={draft.priceLevel == null} onPress={() => set('priceLevel', null)} />
            {PRICE_LEVELS.map((level) => (
              <Chip
                key={level}
                label={priceLabel(level) ?? String(level)}
                selected={draft.priceLevel === level}
                onPress={() => set('priceLevel', level)}
              />
            ))}
          </View>
        </View>

        <TextField
          label={t.venueEdit.menu}
          placeholder={t.venueEdit.menuPlaceholder}
          value={draft.menuUrl}
          onChangeText={(v) => set('menuUrl', v)}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          inputMode="url"
          error={err('menuUrl', t.venueEdit.menuInvalid)}
        />

        {message ? (
          <Text variant="body" tone="primary" accessibilityLiveRegion="polite">
            {message}
          </Text>
        ) : null}
        <Button label={t.venueEdit.save} loading={update.isPending} onPress={submit} />
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  content: { gap: space.lg, paddingBottom: space.xxl },
  block: { gap: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
});
