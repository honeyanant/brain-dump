import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useFocusEffect } from '@react-navigation/native';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, PanResponder, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScheduleModal } from '@/components/review/ScheduleModal';
import { ThemedText } from '@/components/themed-text';
import { createCalendarEvent } from '@/services/integrations/calendar';
import {
  deleteEntry,
  listReviewEntries,
  markEntryCompleted,
  scheduleEntry,
  type BrainDumpEntryRow,
} from '@/services/storage/brainDumpPersistence';

export default function ReviewScreen() {
  const router = useRouter();
  const [entries, setEntries] = useState<BrainDumpEntryRow[]>([]);
  const [scheduleEntryId, setScheduleEntryId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cardGestureActive, setCardGestureActive] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => {
      setFeedback(null);
    }, 1500);
    return () => clearTimeout(timer);
  }, [feedback]);

  const refresh = useCallback(async () => {
    setEntries(await listReviewEntries(100));
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const onComplete = useCallback(async (id: number) => {
    await markEntryCompleted(id);
    setFeedback('Task completed.');
    await refresh();
  }, [refresh]);

  const onDelete = useCallback(async (id: number) => {
    await deleteEntry(id);
    setFeedback('Task deleted.');
    await refresh();
  }, [refresh]);

  const promptSchedule = useCallback((id: number) => {
    Alert.alert('Schedule task?', 'Open scheduler for this task?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Schedule', onPress: () => setScheduleEntryId(id) },
    ]);
  }, []);

  const onConfirmSchedule = async (date: Date) => {
    if (!scheduleEntryId) return;
    const entry = entries.find((e) => e.id === scheduleEntryId);
    if (!entry) return;
    await createCalendarEvent({
      title: entry.content.slice(0, 60),
      notes: entry.note ?? entry.content,
      startDate: date,
    });
    await scheduleEntry(scheduleEntryId, date.getTime());
    setFeedback('Task scheduled.');
    await refresh();
  };

  const top = entries[0];
  const topPosition = top ? Math.max(1, entries.findIndex((entry) => entry.id === top.id) + 1) : 0;
  const isDeleteFeedback = typeof feedback === 'string' && feedback.toLowerCase().includes('delete');
  const dragX = useRef(new Animated.Value(0)).current;
  const dragY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    dragX.setValue(0);
    dragY.setValue(0);
  }, [dragX, dragY, top?.id]);

  const resetCard = useCallback(() => {
    Animated.parallel([
      Animated.spring(dragX, { toValue: 0, useNativeDriver: false, friction: 7 }),
      Animated.spring(dragY, { toValue: 0, useNativeDriver: false, friction: 7 }),
    ]).start();
  }, [dragX, dragY]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          (Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy)) || (g.dy < -12 && Math.abs(g.dy) > Math.abs(g.dx)),
        onMoveShouldSetPanResponderCapture: (_, g) =>
          (Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy)) || (g.dy < -12 && Math.abs(g.dy) > Math.abs(g.dx)),
        onPanResponderGrant: () => {
          setCardGestureActive(true);
        },
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, g) => {
          dragX.setValue(g.dx);
          dragY.setValue(g.dy);
        },
        onPanResponderRelease: (_, g) => {
          setCardGestureActive(false);
          if (!top) {
            resetCard();
            return;
          }
          if (g.dx > 90) {
            Animated.timing(dragX, { toValue: 340, duration: 180, useNativeDriver: false }).start(() => {
              dragX.setValue(0);
              dragY.setValue(0);
              void onComplete(top.id);
            });
          } else if (g.dx < -90) {
            Animated.timing(dragX, { toValue: -340, duration: 180, useNativeDriver: false }).start(() => {
              dragX.setValue(0);
              dragY.setValue(0);
              void onDelete(top.id);
            });
          } else if (g.dy < -90) {
            resetCard();
            promptSchedule(top.id);
          } else {
            resetCard();
          }
        },
        onPanResponderTerminate: () => {
          setCardGestureActive(false);
          resetCard();
        },
      }),
    [dragX, dragY, onComplete, onDelete, promptSchedule, resetCard, top]
  );

  const rotate = dragX.interpolate({
    inputRange: [-220, 0, 220],
    outputRange: ['-6deg', '-1deg', '6deg'],
    extrapolate: 'clamp',
  });
  const rightHintOpacity = dragX.interpolate({
    inputRange: [12, 90, 170],
    outputRange: [0, 0.5, 0.95],
    extrapolate: 'clamp',
  });
  const leftHintOpacity = dragX.interpolate({
    inputRange: [-170, -90, -12],
    outputRange: [0.95, 0.5, 0],
    extrapolate: 'clamp',
  });
  const upHintOpacity = dragY.interpolate({
    inputRange: [-170, -90, -12],
    outputRange: [0.95, 0.5, 0],
    extrapolate: 'clamp',
  });

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView scrollEnabled={!cardGestureActive} contentContainerStyle={styles.container}>
        <View style={styles.headerRow}>
          <Pressable onPress={() => router.back()} style={styles.headerIconBtn}>
            <MaterialIcons name="arrow-back-ios-new" size={20} color="#1D1D1F" />
          </Pressable>
          <ThemedText style={styles.headerTitle}>Review</ThemedText>
          <ThemedText style={styles.progressText}>{topPosition + ' / ' + entries.length}</ThemedText>
        </View>

        {feedback ? (
          <View style={[styles.feedbackWrap, isDeleteFeedback && styles.feedbackWrapDelete]}>
            <ThemedText style={styles.feedback}>{feedback}</ThemedText>
          </View>
        ) : null}
        {error ? <ThemedText style={styles.error}>{error}</ThemedText> : null}

        {top ? (
          <View style={styles.deckWrap}>
            {entries.length > 2 ? <View style={[styles.stackCard, styles.stackCardBack]} /> : null}
            {entries.length > 1 ? <View style={[styles.stackCard, styles.stackCardMid]} /> : null}
            <Animated.View pointerEvents="none" style={[styles.swipeHint, styles.swipeHintRight, { opacity: rightHintOpacity }]}>
              <ThemedText style={styles.swipeHintRightText}>Complete</ThemedText>
            </Animated.View>
            <Animated.View pointerEvents="none" style={[styles.swipeHint, styles.swipeHintLeft, { opacity: leftHintOpacity }]}>
              <ThemedText style={styles.swipeHintLeftText}>Delete</ThemedText>
            </Animated.View>
            <Animated.View pointerEvents="none" style={[styles.swipeHint, styles.swipeHintUp, { opacity: upHintOpacity }]}>
              <ThemedText style={styles.swipeHintUpText}>Schedule</ThemedText>
            </Animated.View>

            <Animated.View
              style={[
                styles.mainCard,
                { transform: [{ translateX: dragX }, { translateY: dragY }, { rotate }] },
              ]}
              {...panResponder.panHandlers}
            >
              <View style={styles.cardTopRow}>
                <View style={[styles.typePill, typePillStyles[top.detectedType]]}>
                  <ThemedText style={[styles.typePillText, typePillTextStyles[top.detectedType]]}>
                    {top.detectedType.toUpperCase()}
                  </ThemedText>
                </View>
                <Pressable
                  onPress={() => router.push('/elaborate/' + top.id as never)}
                  style={styles.inlineElaborateBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Elaborate"
                >
                  <MaterialIcons name="edit" size={16} color="#6D7380" />
                </Pressable>
              </View>

              <ThemedText style={styles.cardContent}>{top.content}</ThemedText>
            </Animated.View>
          </View>
        ) : (
          <View style={styles.emptyWrap}>
            <ThemedText style={styles.emptyTitle}>All clear ✨ </ThemedText>
            <ThemedText style={styles.emptyBody}>Your mind feels lighter already</ThemedText>
            <Pressable onPress={() => router.push('/(tabs)' as never)} style={styles.dumpMoreBtn}>
              <ThemedText style={styles.dumpMoreLabel}>Dump more thoughts</ThemedText>
            </Pressable>
          </View>
        )}

        {top ? (
          <View style={styles.hintRow}>
            <ThemedText style={styles.hintRight}>→ Complete</ThemedText>
            <ThemedText style={styles.hintUp}>↑ Schedule</ThemedText>
            <ThemedText style={styles.hintLeft}>← Delete</ThemedText>
          </View>
        ) : null}

        {top ? (
          <View style={styles.actionsRow}>
            <Pressable onPress={() => void onComplete(top.id)} style={[styles.actionPill, styles.actionComplete]}>
              <MaterialIcons name="check" size={18} color="#2F7A64" />
              <ThemedText style={styles.actionLabel}>Complete</ThemedText>
            </Pressable>
            <Pressable onPress={() => setScheduleEntryId(top.id)} style={[styles.actionPill, styles.actionSchedule]}>
              <MaterialIcons name="event" size={18} color="#3E6D9C" />
              <ThemedText style={styles.actionLabel}>Schedule</ThemedText>
            </Pressable>
            <Pressable onPress={() => void onDelete(top.id)} style={[styles.actionPill, styles.actionDelete]}>
              <MaterialIcons name="delete-outline" size={18} color="#B14D4D" />
              <ThemedText style={styles.actionLabel}>Delete</ThemedText>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>

      <ScheduleModal
        visible={scheduleEntryId !== null}
        onClose={() => setScheduleEntryId(null)}
        onConfirm={async (date) => {
          try {
            setError(null);
            await onConfirmSchedule(date);
          } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
          }
        }}
      />
    </SafeAreaView>
  );
}

const typePillStyles = StyleSheet.create({
  task: { backgroundColor: '#E8F5F1' },
  reminder: { backgroundColor: '#EEF3FF' },
  thought: { backgroundColor: '#F3F1FF' },
  unknown: { backgroundColor: '#E8E8ED' },
});

const typePillTextStyles = StyleSheet.create({
  task: { color: '#5FAF9A' },
  reminder: { color: '#5C7FBA' },
  thought: { color: '#7A6AB0' },
  unknown: { color: '#6D7380' },
});

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7FAF9' },
  container: {
    paddingHorizontal: 20,
    paddingBottom: 32,
    paddingTop: 8,
    gap: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 42,
  },
  headerIconBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
    color: '#1D1D1F',
  },
  progressText: {
    minWidth: 56,
    textAlign: 'right',
    fontSize: 14,
    fontFamily: 'Inter-Regular',
    color: '#1D1D1F',
    opacity: 0.7,
  },
  feedbackWrap: {
    borderRadius: 12,
    backgroundColor: '#E8F5F1',
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  feedbackWrapDelete: {
    backgroundColor: '#FDEEEE',
  },
  feedback: { color: '#1D1D1F', fontFamily: 'Inter-Regular', opacity: 0.9 },
  error: { color: '#1D1D1F', fontFamily: 'Inter-Regular' },
  deckWrap: {
    marginTop: 6,
    height: 330,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stackCard: {
    position: 'absolute',
    width: '96%',
    height: 286,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E8E8ED',
    shadowColor: '#C9D3CF',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
  stackCardMid: {
    opacity: 0.62,
    transform: [{ translateY: 16 }, { scale: 0.97 }],
  },
  stackCardBack: {
    opacity: 0.42,
    transform: [{ translateY: 30 }, { scale: 0.94 }],
  },
  swipeHint: {
    position: 'absolute',
    zIndex: 3,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  swipeHintRight: {
    right: 10,
    top: 138,
    backgroundColor: '#E8F5F1',
  },
  swipeHintLeft: {
    left: 10,
    top: 138,
    backgroundColor: '#FDEEEE',
  },
  swipeHintUp: {
    top: 16,
    alignSelf: 'center',
    backgroundColor: '#EAF1FB',
  },
  swipeHintRightText: { color: '#2F7A64', fontFamily: 'Inter-Regular', fontSize: 12, fontWeight: '600' },
  swipeHintLeftText: { color: '#B14D4D', fontFamily: 'Inter-Regular', fontSize: 12, fontWeight: '600' },
  swipeHintUpText: { color: '#3E6D9C', fontFamily: 'Inter-Regular', fontSize: 12, fontWeight: '600' },
  mainCard: {
    width: '100%',
    minHeight: 290,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    padding: 24,
    gap: 18,
    shadowColor: '#BFC8C4',
    shadowOpacity: 0.26,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 5,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  typePill: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  inlineElaborateBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    backgroundColor: '#E8E8ED',
    width: 30,
    height: 30,
  },
  typePillText: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
    letterSpacing: 0.4,
  },
  cardContent: {
    fontSize: 28,
    lineHeight: 36,
    fontFamily: 'Inter-Regular',
    color: '#1D1D1F',
  },
  hintRow: {
    marginTop: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  hintRight: { color: '#5FAF9A', fontFamily: 'Inter-Regular', fontSize: 12 },
  hintUp: { color: '#5C7FBA', fontFamily: 'Inter-Regular', fontSize: 12 },
  hintLeft: { color: '#B14D4D', fontFamily: 'Inter-Regular', fontSize: 12 },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'space-between',
  },
  actionPill: {
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    shadowColor: '#D1D5D8',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  actionComplete: { backgroundColor: '#E8F5F1' },
  actionSchedule: { backgroundColor: '#EAF1FB' },
  actionDelete: { backgroundColor: '#FDEEEE' },
  actionLabel: {
    fontSize: 14,
    fontFamily: 'Inter-Regular',
    color: '#1D1D1F',
  },
  emptyWrap: {
    marginTop: 36,
    alignItems: 'center',
    gap: 10,
  },
  emptyTitle: {
    fontSize: 28,
    lineHeight: 34,
    fontFamily: 'Inter-Bold',
    fontWeight: '700',
    color: '#1D1D1F',
  },
  emptyBody: {
    fontSize: 16,
    fontFamily: 'Inter-Regular',
    color: '#1D1D1F',
    opacity: 0.74,
  },
  dumpMoreBtn: {
    marginTop: 8,
    borderRadius: 20,
    backgroundColor: '#A7D7C5',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  dumpMoreLabel: {
    fontSize: 14,
    fontFamily: 'Inter-Regular',
    color: '#1D1D1F',
  },
});
