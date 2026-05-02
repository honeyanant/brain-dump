import DateTimePicker from '@react-native-community/datetimepicker';
import { useMemo, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';

type Props = {
  visible: boolean;
  onClose: () => void;
  onConfirm: (date: Date) => Promise<void>;
};

export function ScheduleModal({ visible, onClose, onConfirm }: Props) {
  const [date, setDate] = useState(() => new Date(Date.now() + 60 * 60 * 1000));
  const [busy, setBusy] = useState(false);
  const label = useMemo(() => date.toLocaleString(), [date]);

  const submit = async () => {
    setBusy(true);
    try {
      await onConfirm(date);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <ThemedText type="subtitle">Schedule</ThemedText>
          <ThemedText style={styles.hint}>{label}</ThemedText>
          <DateTimePicker
            mode="datetime"
            value={date}
            display={Platform.OS === 'ios' ? 'inline' : 'default'}
            onChange={(_, d) => {
              if (d) setDate(d);
            }}
          />
          <View style={styles.row}>
            <Pressable onPress={onClose} style={styles.cancel}>
              <ThemedText>Cancel</ThemedText>
            </Pressable>
            <Pressable onPress={submit} disabled={busy} style={[styles.confirm, busy && styles.disabled]}>
              <ThemedText style={styles.confirmText}>{busy ? 'Saving…' : 'Confirm'}</ThemedText>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    padding: 20,
  },
  sheet: {
    backgroundColor: '#f1f6f3',
    borderRadius: 20,
    padding: 16,
    gap: 10,
  },
  hint: { opacity: 0.75 },
  row: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 8 },
  cancel: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  confirm: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: '#A7D7C5' },
  confirmText: { color: '#1D1D1F', fontWeight: '600' },
  disabled: { opacity: 0.5 },
});
