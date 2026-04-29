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
  const [activeFilter, setActiveFilter] = useState<'all' | BrainDumpEntryRow['detectedType']>('all');

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => {
      setFeedback(null);
    }, 2600);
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

  const promptSchedule = useCallback((id: number) => {
    Alert.alert('Schedule task?', 'Open scheduler for this task?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Schedule', onPress: () => setScheduleEntryId(id) },
    ]);
  }, []);

  const onDelete = async (id: number) => {
    await deleteEntry(id);
    await refresh();
  };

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
    await refresh();
  };

  const filteredEntries = useMemo(
    () => (activeFilter === 'all' ? entries : entries.filter((entry) => entry.detectedType === activeFilter)),
    [activeFilter, entries]
  );

  const top = filteredEntries[0];
  const dragX = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    dragX.setValue(0);
  }, [dragX, top?.id]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy),
        onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderGrant: () => {
          setCardGestureActive(true);
        },
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, g) => {
          dragX.setValue(g.dx);
        },
        onPanResponderRelease: (_, g) => {
          setCardGestureActive(false);
          if (!top) {
            Animated.spring(dragX, { toValue: 0, useNativeDriver: false, friction: 7 }).start();
            return;
          }
          if (g.dx > 90) {
            Animated.timing(dragX, {
              toValue: 320,
              duration: 180,
              useNativeDriver: false,
            }).start(() => {
              dragX.setValue(0);
              void onComplete(top.id);
            });
          } else if (g.dx < -90) {
            Animated.spring(dragX, { toValue: 0, useNativeDriver: false, friction: 7 }).start(() => {
              promptSchedule(top.id);
            });
          } else {
            Animated.spring(dragX, { toValue: 0, useNativeDriver: false, friction: 7 }).start();
          }
        },
        onPanResponderTerminate: () => {
          setCardGestureActive(false);
          Animated.spring(dragX, { toValue: 0, useNativeDriver: false, friction: 7 }).start();
        },
      }),
    [dragX, onComplete, promptSchedule, top]
  );

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView scrollEnabled={!cardGestureActive} contentContainerStyle={styles.container}>
        <ThemedText style={styles.subtitle}>Swipe right to complete, left to schedule.</ThemedText>
        <View style={styles.filterRow}>
          {(['all', 'task', 'reminder', 'thought', 'unknown'] as const).map((type) => (
            <Pressable
              key={type}
              onPress={() => setActiveFilter(type)}
              style={[styles.filterChip, activeFilter === type && styles.filterChipActive]}
            >
              <ThemedText style={[styles.filterChipText, activeFilter === type && styles.filterChipTextActive]}>
                {type === 'all' ? 'All' : type[0].toUpperCase() + type.slice(1)}
              </ThemedText>
            </Pressable>
          ))}
        </View>
        {feedback ? <ThemedText style={styles.feedback}>{feedback}</ThemedText> : null}
        {error ? <ThemedText style={styles.error}>{error}</ThemedText> : null}

        {filteredEntries.length === 0 ? (
          <View style={styles.empty}>
            <ThemedText>
              {entries.length === 0 ? 'Nothing to review right now.' : 'No items for this filter yet.'}
            </ThemedText>
          </View>
        ) : (
          filteredEntries.map((entry, index) => {
            const cardStyle = [styles.card, cardToneStyles[entry.detectedType], index === 0 && styles.topCard];
            const content = (
              <>
                <ThemedText style={styles.meta}>
                  {new Date(entry.createdAt).toLocaleString()} · {entry.detectedType}
                </ThemedText>
                <ThemedText style={styles.content}>{entry.content}</ThemedText>
                <View style={styles.actions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Complete"
                    onPress={() => void onComplete(entry.id)}
                    style={styles.iconActionBtn}
                  >
                    <MaterialIcons name="check-circle" size={25} color="#91ccb6" />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Schedule"
                    onPress={() => setScheduleEntryId(entry.id)}
                    style={styles.iconActionBtn}
                  >
                    <MaterialIcons name="event" size={25} color="#1e5a8a" />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Elaborate"
                    onPress={() => router.push(`/elaborate/${entry.id}` as never)}
                    style={styles.iconActionBtn}
                  >
                    <MaterialIcons name="edit" size={25} color="#4a6787" />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Delete"
                    onPress={() => void onDelete(entry.id)}
                    style={styles.iconActionBtn}
                  >
                    <MaterialIcons name="delete-outline" size={25} color="#8f2d2d" />
                  </Pressable>
                </View>
              </>
            );
            if (index === 0) {
              const rotate = dragX.interpolate({
                inputRange: [-220, 0, 220],
                outputRange: ['-5deg', '0deg', '5deg'],
                extrapolate: 'clamp',
              });
              return (
                <Animated.View
                  key={entry.id}
                  style={[cardStyle, { transform: [{ translateX: dragX }, { rotate }] }]}
                  {...panResponder.panHandlers}
                >
                  {content}
                </Animated.View>
              );
            }
            return (
              <View key={entry.id} style={cardStyle}>
                {content}
              </View>
            );
          })
        )}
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

const cardToneStyles = StyleSheet.create({
  task: {
    backgroundColor: '#e7f8ef',
    borderColor: '#7ec8a4',
  },
  reminder: {
    backgroundColor: '#fff4dd',
    borderColor: '#e3c182',
  },
  thought: {
    backgroundColor: '#eaf2ff',
    borderColor: '#9bb8ea',
  },
  unknown: {
    backgroundColor: '#f2edf8',
    borderColor: '#c5b4de',
  },
});

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F5F5F7', paddingTop: -35}, /*TODO : check this padding*/
  container: { padding: 18, gap: 12, paddingBottom: 40, paddingTop: 0},
  subtitle: { opacity: 0.7, color: '#1D1D1F', fontFamily: 'Inter-Regular' },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterChip: {
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E8E8ED',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  filterChipActive: {
    borderColor: '#A7D7C5',
    backgroundColor: '#A7D7C5',
  },
  filterChipText: {
    fontSize: 13,
    color: '#1D1D1F',
  },
  filterChipTextActive: {
    color: '#1D1D1F',
    fontWeight: '600',
  },
  empty: {
    marginTop: 20,
    padding: 20,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
  },
  card: {
    borderRadius: 18,
    padding: 14,
    backgroundColor: '#FFFFFF',
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E8E8ED',
  },
  topCard: {
    borderColor: '#A7D7C5',
  },
  meta: { fontSize: 12, opacity: 0.65, color: '#1D1D1F', fontFamily: 'Inter-Regular' },
  content: { fontSize: 16, lineHeight: 22, color: '#1D1D1F', fontFamily: 'Inter-Regular' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, alignItems: 'center' },
  iconActionBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feedback: { color: '#1D1D1F', fontWeight: '600', fontFamily: 'Inter-Regular' },
  error: { color: '#1D1D1F', fontFamily: 'Inter-Regular' },
});
