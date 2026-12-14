import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, TextField, space } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';

/** The API takes list names of 1 to 80 characters (spaces at the ends are dropped). */
export const LIST_NAME_MAX = 80;

/** Name a new list or rename one. */
export function ListNameForm({
  initial = '',
  submitLabel,
  loading,
  error,
  onSubmit,
  onCancel,
}: {
  initial?: string;
  submitLabel: string;
  loading?: boolean;
  /** A message from the server, e.g. the list limit. */
  error?: string | null;
  onSubmit: (name: string) => void;
  onCancel?: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(initial);
  const [missing, setMissing] = useState(false);

  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setMissing(true);
      return;
    }
    onSubmit(trimmed);
  };

  return (
    <View style={styles.form}>
      <TextField
        label={t.lists.newListLabel}
        placeholder={t.lists.newListPlaceholder}
        value={name}
        onChangeText={(v) => {
          setName(v);
          setMissing(false);
        }}
        maxLength={LIST_NAME_MAX}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={submit}
        error={missing ? t.lists.nameRequired : (error ?? undefined)}
      />
      <View style={styles.row}>
        {onCancel ? <Button label={t.common.cancel} variant="ghost" fullWidth={false} onPress={onCancel} /> : null}
        <Button label={submitLabel} fullWidth={false} loading={loading} onPress={submit} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: space.sm },
  row: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm },
});
