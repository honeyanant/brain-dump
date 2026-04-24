import { useFocusEffect } from '@react-navigation/native';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, PanResponder, Pressable, ScrollView, StyleSheet, View } from 'react-native';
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

  const top = entries[0];
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy),
        onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderGrant: () => {
          setCardGestureActive(true);
        },
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (_, g) => {
          setCardGestureActive(false);
          if (!top) return;
          if (g.dx > 90) {
            void onComplete(top.id);
          } else if (g.dx < -90) {
            promptSchedule(top.id);
          }
        },
        onPanResponderTerminate: () => {
          setCardGestureActive(false);
        },
      }),
    [onComplete, promptSchedule, top]
  );

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView scrollEnabled={!cardGestureActive} contentContainerStyle={styles.container}>
        <ThemedText type="title">Review</ThemedText>
        <ThemedText style={styles.subtitle}>Swipe right to complete, left to schedule.</ThemedText>
        {feedback ? <ThemedText style={styles.feedback}>{feedback}</ThemedText> : null}
        {error ? <ThemedText style={styles.error}>{error}</ThemedText> : null}

        {entries.length === 0 ? (
          <View style={styles.empty}>
            <ThemedText>Nothing to review right now.</ThemedText>
          </View>
        ) : (
          entries.map((entry, index) => (
            <View key={entry.id} style={[styles.card, index === 0 && styles.topCard]} {...(index === 0 ? panResponder.panHandlers : {})}>
              <ThemedText style={styles.meta}>
                {new Date(entry.createdAt).toLocaleString()} · {entry.detectedType}
              </ThemedText>
              <ThemedText style={styles.content}>{entry.content}</ThemedText>
              <View style={styles.actions}>
                <Pressable onPress={() => void onComplete(entry.id)} style={styles.actionBtn}>
                  <ThemedText>Complete</ThemedText>
                </Pressable>
                <Pressable onPress={() => setScheduleEntryId(entry.id)} style={styles.actionBtn}>
                  <ThemedText>Schedule</ThemedText>
                </Pressable>
                <Pressable onPress={() => router.push(`/elaborate/${entry.id}` as never)} style={styles.actionBtn}>
                  <ThemedText>Elaborate</ThemedText>
                </Pressable>
                <Pressable onPress={() => void onDelete(entry.id)} style={[styles.actionBtn, styles.deleteBtn]}>
                  <ThemedText style={styles.deleteTxt}>Delete</ThemedText>
                </Pressable>
              </View>
            </View>
          ))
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

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#eef4ef' },
  container: { padding: 18, gap: 12, paddingBottom: 40 },
  subtitle: { opacity: 0.7 },
  empty: {
    marginTop: 20,
    padding: 20,
    borderRadius: 18,
    backgroundColor: '#f5faf6',
  },
  card: {
    borderRadius: 18,
    padding: 14,
    backgroundColor: '#f5faf6',
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#b5c8bf',
  },
  topCard: {
    borderColor: '#7fb39e',
  },
  meta: { fontSize: 12, opacity: 0.65 },
  content: { fontSize: 16, lineHeight: 22 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actionBtn: {
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#9eb8ad',
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#fff',
  },
  deleteBtn: { borderColor: '#d08f8f' },
  deleteTxt: { color: '#8f2d2d' },
  feedback: { color: '#1f6b45', fontWeight: '600' },
  error: { color: '#8f2d2d' },
});
