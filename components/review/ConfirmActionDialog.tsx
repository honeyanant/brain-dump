import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';

type Props = {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  onClose: () => void;
  onConfirm: () => void;
  /** Default matches schedule (mint). Use destructive for delete confirmations. */
  confirmVariant?: 'primary' | 'destructive';
};

export function ConfirmActionDialog({
  visible,
  title,
  message,
  confirmLabel,
  onClose,
  onConfirm,
  confirmVariant = 'primary',
}: Props) {
  const destructive = confirmVariant === 'destructive';
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <ThemedText style={styles.title}>{title}</ThemedText>
          <ThemedText style={styles.message}>{message}</ThemedText>
          <View style={styles.actionsRow}>
            <Pressable onPress={onClose} style={styles.cancelBtn} accessibilityRole="button">
              <ThemedText style={styles.cancelLabel}>Cancel</ThemedText>
            </Pressable>
            <Pressable
              onPress={onConfirm}
              style={[styles.confirmBtn, destructive && styles.confirmBtnDestructive]}
              accessibilityRole="button"
            >
              <ThemedText style={[styles.confirmLabel, destructive && styles.confirmLabelDestructive]}>
                {confirmLabel}
              </ThemedText>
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
    backgroundColor: 'rgba(20, 24, 22, 0.24)',
    justifyContent: 'center',
    padding: 20,
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    gap: 10,
    shadowColor: '#BFC8C4',
    shadowOpacity: 0.2,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
  },
  title: {
    fontSize: 18,
    lineHeight: 24,
    fontFamily: 'Inter-Bold',
    fontWeight: '700',
    color: '#1D1D1F',
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: 'Inter-Regular',
    color: '#1D1D1F',
    opacity: 0.78,
  },
  actionsRow: {
    marginTop: 8,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  cancelBtn: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E8E8ED',
  },
  confirmBtn: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#E8F5F1',
  },
  confirmBtnDestructive: {
    backgroundColor: '#FDEEEE',
  },
  cancelLabel: {
    fontSize: 13,
    fontFamily: 'Inter-Regular',
    fontWeight: '600',
    color: '#1D1D1F',
  },
  confirmLabel: {
    fontSize: 13,
    fontFamily: 'Inter-Regular',
    fontWeight: '600',
    color: '#2F7A64',
  },
  confirmLabelDestructive: {
    color: '#B14D4D',
  },
});
