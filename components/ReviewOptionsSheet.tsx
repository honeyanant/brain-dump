import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useCallback, useEffect, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Switch, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import {
  clearDailyReviewReminder,
  ensureNotificationPermission,
  scheduleDailyReviewReminder,
} from '@/services/notifications/reviewReminder';
import { loadLlmState, updateLlmState } from '@/services/storage/appPrefs';
import MaterialIcons from "@expo/vector-icons/MaterialIcons";

type Props = {
  visible: boolean;
  onClose: () => void;
  onStartReview: () => void;
};

export function ReviewOptionsSheet({ visible, onClose, onStartReview }: Props) {
  const insets = useSafeAreaInsets();
  const translateY = useSharedValue(0);
  const ctx = useSharedValue(0);
  const [reminderOn, setReminderOn] = useState(false);
  const [reminderTime, setReminderTime] = useState(() => {
    const d = new Date();
    d.setHours(9, 0, 0, 0);
    return d;
  });
  const [reminderError, setReminderError] = useState<string | null>(null);

  const closeSheet = useCallback(() => {
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!visible) return;
    translateY.value = 0;
    setReminderError(null);
    void (async () => {
      const s = await loadLlmState();
      if (s.reviewReminderHour != null && s.reviewReminderMinute != null) {
        const d = new Date();
        d.setHours(s.reviewReminderHour, s.reviewReminderMinute, 0, 0);
        setReminderTime(d);
        setReminderOn(true);
      } else {
        setReminderOn(false);
        const d = new Date();
        d.setHours(9, 0, 0, 0);
        setReminderTime(d);
      }
    })();
  }, [visible]);

  const pan = Gesture.Pan()
    .activeOffsetY(10)
    .onStart(() => {
      ctx.value = translateY.value;
    })
    .onUpdate((e) => {
      translateY.value = Math.max(0, ctx.value + e.translationY);
    })
    .onEnd((e) => {
      if (translateY.value > 90 || e.velocityY > 650) {
        translateY.value = withTiming(420, { duration: 220 }, (finished) => {
          if (finished) runOnJS(closeSheet)();
        });
      } else {
        translateY.value = withSpring(0, { damping: 28, stiffness: 320 });
      }
    });

  const sheetAnim = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const persistReminderTime = useCallback(async (d: Date) => {
    setReminderError(null);
    await scheduleDailyReviewReminder(d.getHours(), d.getMinutes());
    await updateLlmState({
      reviewReminderHour: d.getHours(),
      reviewReminderMinute: d.getMinutes(),
    });
  }, []);

  const onToggleReminder = useCallback(
    async (next: boolean) => {
      setReminderError(null);
      if (!next) {
        await clearDailyReviewReminder();
        await updateLlmState({ reviewReminderHour: null, reviewReminderMinute: null });
        setReminderOn(false);
        return;
      }
      const ok = await ensureNotificationPermission();
      if (!ok) {
        setReminderError('Turn on notifications to use the daily reminder.');
        return;
      }
      try {
        await persistReminderTime(reminderTime);
        setReminderOn(true);
      } catch (err) {
        setReminderError(err instanceof Error ? err.message : String(err));
        setReminderOn(false);
      }
    },
    [persistReminderTime, reminderTime]
  );

  const onTimeChange = useCallback(
    (_: unknown, d?: Date) => {
      if (!d) return;
      setReminderTime(d);
      if (!reminderOn) return;
      void (async () => {
        try {
          await persistReminderTime(d);
        } catch (err) {
          setReminderError(err instanceof Error ? err.message : String(err));
        }
      })();
    },
    [persistReminderTime, reminderOn]
  );

  if (Platform.OS === 'web') return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={styles.modalRoot}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <GestureDetector gesture={pan}>
          <Animated.View
            style={[
              styles.sheet,
              { paddingBottom: 16 + insets.bottom },
              sheetAnim,
            ]}
          >
            <View style={styles.handleBarWrap} accessibilityRole="adjustable" accessibilityLabel="Drag down to close">
              <View style={styles.handleBar} />
            </View>

            <Pressable
              style={styles.optionRow}
              onPress={() => {
                onStartReview();
                onClose();
              }}
              accessibilityRole="button"
              accessibilityLabel="Start review"
            >
              <View style={styles.iconCircle}>
                <Ionicons name="albums-outline" size={22} color="#2F7A64" />
              </View>
              <ThemedText style={styles.optionLabel}>Start Review</ThemedText>
              <Ionicons name="chevron-forward" size={22} color="#9A9AA0" />
            </Pressable>

            <View style={styles.optionDivider} />

            <View style={styles.reminderBlock}>
              <View style={styles.optionRowStatic}>
                <View style={styles.iconCircle}>
                  <Ionicons name="notifications-outline" size={22} color="#2F7A64" />
                </View>
                <View style={styles.optionTextBlock}>
                  <ThemedText style={styles.optionTitle}>Daily Review Reminder</ThemedText>
                  <ThemedText style={styles.optionSubtext}>Get a gentle nudge to clear your mind</ThemedText>
                </View>
                <Switch
                  accessibilityLabel="Daily review reminder"
                  value={reminderOn}
                  onValueChange={(v) => void onToggleReminder(v)}
                  trackColor={{ false: '#E8E8ED', true: '#91ccb6' }}
                  thumbColor={reminderOn ? 'white' : '#f4f3f4'}
                />
              </View>
              {reminderOn ? (
                <View style={styles.timeRow}>
                  <View style={styles.timePickerWrap}>
                    <DateTimePicker
                      mode="time"
                      value={reminderTime}
                      display={Platform.OS === 'ios' ? 'compact' : 'default'}
                      onChange={onTimeChange}
                    />
                  </View>
                </View>
              ) : null}
              {reminderError ? <ThemedText style={styles.reminderError}>{reminderError}</ThemedText> : null}
              {!reminderOn ? (
                <Pressable
                  onPress={() => void ensureNotificationPermission()}
                  style={styles.permissionHintBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Open notification settings"
                >
                  <ThemedText style={styles.permissionHint}>Enable notifications to use reminders</ThemedText>
                </Pressable>
              ) : null}
            </View>
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(20, 24, 22, 0.32)',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 8,
    gap: 8,
    shadowColor: '#BFC8C4',
    shadowOpacity: 0.2,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
  handleBarWrap: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  handleBar: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E8E8ED',
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E8F5F1',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#C5E8DC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 4,
    borderRadius: 16,
  },
  optionDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#E8E8ED',
    marginVertical: 4,
  },
  optionRowStatic: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  optionLabel: {
    flex: 1,
    fontSize: 16,
    fontFamily: 'Inter-Regular',
    fontWeight: '600',
    color: '#1D1D1F',
  },
  optionTextBlock: {
    flex: 1,
    gap: 4,
    minWidth: 0,
  },
  optionTitle: {
    fontSize: 16,
    fontFamily: 'Inter-Regular',
    fontWeight: '600',
    color: '#1D1D1F',
  },
  optionSubtext: {
    fontSize: 13,
    fontFamily: 'Inter-Regular',
    color: '#6D7380',
    lineHeight: 18,
  },
  reminderBlock: {
    gap: 4,
    paddingBottom: 8,
  },
  timeRow: {
    paddingLeft: 58,
    paddingTop: 4,
  },
  timePickerWrap: {
    alignItems: 'flex-start',
    marginLeft: Platform.OS === 'ios' ? -10 : -2,
  },
  reminderError: {
    fontSize: 13,
    fontFamily: 'Inter-Regular',
    color: '#B14D4D',
    paddingLeft: 58,
    marginTop: 4,
  },
  permissionHintBtn: {
    paddingLeft: 58,
    paddingTop: 4,
  },
  permissionHint: {
    fontSize: 13,
    fontFamily: 'Inter-Regular',
    color: '#6D7380',
    fontWeight: '600',
  },
});
