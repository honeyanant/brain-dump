import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { ThemedText } from '@/components/themed-text';

type Category = 'help' | 'feedback';

type Props = {
  visible: boolean;
  category: Category;
  onClose: () => void;
  onSend: (message: string) => void | Promise<void>;
};

export function SupportEmailDialog({ visible, category, onClose, onSend }: Props) {
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (visible) setMessage('');
  }, [visible, category]);

  const title = category === 'help' ? 'Contact us' : 'Send feedback';
  const hint =
    category === 'help'
      ? 'Tell us what you need help with. We’ll open your mail app to send this to the team.'
      : 'Share your thoughts or report an issue. We’ll open your mail app to send this to the team.';

  const handleSend = () => {
    void Promise.resolve(onSend(message)).then(() => {});
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <View style={styles.sheet}>
          <ThemedText style={styles.title}>{title}</ThemedText>
          <ThemedText style={styles.hint}>{hint}</ThemedText>
          <TextInput
            value={message}
            onChangeText={setMessage}
            placeholder="Your message…"
            placeholderTextColor="#B4B4BA"
            multiline
            textAlignVertical="top"
            style={styles.input}
            accessibilityLabel="Message"
          />
          <View style={styles.actionsRow}>
            <Pressable onPress={onClose} style={styles.cancelBtn} accessibilityRole="button">
              <ThemedText style={styles.cancelLabel}>Cancel</ThemedText>
            </Pressable>
            <Pressable onPress={handleSend} style={styles.sendBtn} accessibilityRole="button">
              <ThemedText style={styles.sendLabel}>Send</ThemedText>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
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
    maxHeight: '85%',
  },
  title: {
    fontSize: 18,
    lineHeight: 24,
    fontFamily: 'Inter-Bold',
    fontWeight: '700',
    color: '#1D1D1F',
  },
  hint: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: 'Inter-Regular',
    color: '#1D1D1F',
    opacity: 0.78,
  },
  input: {
    marginTop: 4,
    minHeight: 120,
    maxHeight: 220,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E8E8ED',
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    lineHeight: 22,
    fontFamily: 'Inter-Regular',
    color: '#1D1D1F',
    backgroundColor: '#FAFAFA',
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
  sendBtn: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#E8F5F1',
  },
  cancelLabel: {
    fontSize: 13,
    fontFamily: 'Inter-Regular',
    fontWeight: '600',
    color: '#1D1D1F',
  },
  sendLabel: {
    fontSize: 13,
    fontFamily: 'Inter-Regular',
    fontWeight: '600',
    color: '#2F7A64',
  },
});
