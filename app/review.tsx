import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useFocusEffect } from '@react-navigation/native';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ScheduleModal } from '@/components/review/ScheduleModal';
import { ConfirmActionDialog } from '@/components/review/ConfirmActionDialog';
import { ThemedText } from '@/components/themed-text';
import { createCalendarEvent } from '@/services/integrations/calendar';
import { suggestNextBestAction } from '@/services/llm/actionSuggestionService';
import {
  deleteEntry,
  listReviewEntries,
  markEntryCompleted,
  scheduleEntry,
  type BrainDumpEntryRow,
  type DetectedEntryType,
} from '@/services/storage/brainDumpPersistence';

type ViewMode = 'deck' | 'list';
type ListFilterKey = 'all' | DetectedEntryType;

type PendingSchedule = { kind: 'single'; id: number } | { kind: 'bulk'; ids: number[] } | null;
type PendingDelete = { mode: 'single'; id: number } | { mode: 'bulk'; ids: number[] } | null;

const LIST_TABS: { key: ListFilterKey; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'task', label: 'Tasks' },
  { key: 'idea', label: 'Ideas' },
  { key: 'thought', label: 'Thoughts' },
  { key: 'reminder', label: 'Reminders' },
  { key: 'unknown', label: 'Other' },
];

function formatRelativeTime(createdAt: number): string {
  const now = Date.now();
  const diffMs = now - createdAt;
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const start = new Date(createdAt);
  const today = new Date();
  const sameDay =
    start.getDate() === today.getDate() &&
    start.getMonth() === today.getMonth() &&
    start.getFullYear() === today.getFullYear();
  if (sameDay) return 'Today';
  const y = new Date(today);
  y.setDate(y.getDate() - 1);
  const yest =
    start.getDate() === y.getDate() &&
    start.getMonth() === y.getMonth() &&
    start.getFullYear() === y.getFullYear();
  if (yest) return 'Yesterday';
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function typeIconName(t: DetectedEntryType) {
  switch (t) {
    case 'task':
      return 'assignment-turned-in';
    case 'idea':
      return 'lightbulb-outline';
    case 'thought':
      return 'psychology';
    case 'reminder':
      return 'event-available';
    default:
      return 'help-outline';
  }
}

function typeDisplayLabel(t: DetectedEntryType): string {
  return t === 'unknown' ? 'OTHER' : t.toUpperCase();
}

export default function ReviewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [entries, setEntries] = useState<BrainDumpEntryRow[]>([]);
  const [pendingSchedule, setPendingSchedule] = useState<PendingSchedule>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<PendingDelete>(null);
  const [error, setError] = useState<string | null>(null);
  const [cardGestureActive, setCardGestureActive] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('deck');
  const [listFilter, setListFilter] = useState<ListFilterKey>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchVisible, setSearchVisible] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [suggestionsById, setSuggestionsById] = useState<Record<number, string>>({});
  const [suggestingId, setSuggestingId] = useState<number | null>(null);
  const suggestionInFlight = useRef<Record<number, boolean>>({});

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

  const hasPendingClassification = useMemo(
    () => entries.some((e) => e.status === 'pending'),
    [entries]
  );

  useEffect(() => {
    if (!hasPendingClassification) return;
    const id = setInterval(() => {
      void refresh();
    }, 750);
    return () => clearInterval(id);
  }, [hasPendingClassification, refresh]);

  const onComplete = useCallback(async (id: number) => {
    await markEntryCompleted(id);
    setFeedback('Task completed.');
    await refresh();
  }, [refresh]);

  const promptDeleteSingle = useCallback((id: number) => {
    setDeleteConfirm({ mode: 'single', id });
  }, []);

  const onSkip = useCallback(() => {
    setEntries((prev) => {
      if (prev.length <= 1) return prev;
      return [...prev.slice(1), prev[0]];
    });
  }, []);

  const onConfirmSchedule = async (date: Date) => {
    const pending = pendingSchedule;
    if (!pending) return;
    try {
      if (pending.kind === 'single') {
        const entry = entries.find((e) => e.id === pending.id);
        if (entry) {
          await createCalendarEvent({
            title: entry.content.slice(0, 60),
            notes: entry.note ?? entry.content,
            startDate: date,
          });
          await scheduleEntry(pending.id, date.getTime());
        }
        setFeedback('Task scheduled.');
      } else {
        for (const id of pending.ids) {
          const entry = entries.find((e) => e.id === id);
          if (!entry) continue;
          await createCalendarEvent({
            title: entry.content.slice(0, 60),
            notes: entry.note ?? entry.content,
            startDate: date,
          });
          await scheduleEntry(id, date.getTime());
        }
        setFeedback('Tasks scheduled.');
        setSelectedIds([]);
      }
      await refresh();
    } finally {
      setPendingSchedule(null);
    }
  };

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = entries.filter((e) => {
      if (listFilter !== 'all' && e.detectedType !== listFilter) return false;
      if (!q) return true;
      const hay = `${e.content} ${e.note ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
    return [...filtered].sort((a, b) => b.createdAt - a.createdAt || b.id - a.id);
  }, [entries, listFilter, searchQuery]);

  const toggleSelected = useCallback((id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  const exitSelectionMode = useCallback(() => {
    setSelectedIds([]);
  }, []);

  const handleDeleteDialogConfirm = useCallback(() => {
    setDeleteConfirm((pending: PendingDelete) => {
      if (!pending) return null;
      void (async () => {
        const deckNextId =
          pending.mode === 'single' && entries[0]?.id === pending.id ? entries[1]?.id : undefined;

        if (pending.mode === 'single') {
          await deleteEntry(pending.id);
          setFeedback('Task deleted.');
        } else {
          for (const id of pending.ids) {
            await deleteEntry(id);
          }
          setFeedback('Deleted.');
          exitSelectionMode();
        }

        const refreshed = await listReviewEntries(100);
        if (deckNextId != null) {
          const idx = refreshed.findIndex((e) => e.id === deckNextId);
          if (idx >= 0) {
            const next = refreshed[idx];
            const rest = refreshed.filter((e) => e.id !== deckNextId);
            setEntries([next, ...rest]);
          } else {
            setEntries(refreshed);
          }
        } else {
          setEntries(refreshed);
        }
      })();
      return null;
    });
  }, [entries, exitSelectionMode]);

  const openListMode = useCallback(() => {
    setViewMode('list');
    setSearchVisible(false);
    setSearchQuery('');
    exitSelectionMode();
  }, [exitSelectionMode]);

  const openDeckMode = useCallback(() => {
    setViewMode('deck');
    setSearchVisible(false);
    setSearchQuery('');
    exitSelectionMode();
  }, [exitSelectionMode]);

  const bulkComplete = useCallback(async () => {
    if (selectedIds.length === 0) return;
    for (const id of selectedIds) {
      await markEntryCompleted(id);
    }
    setFeedback('Completed.');
    exitSelectionMode();
    await refresh();
  }, [exitSelectionMode, refresh, selectedIds]);

  const bulkDelete = useCallback(() => {
    if (selectedIds.length === 0) return;
    setDeleteConfirm({ mode: 'bulk', ids: [...selectedIds] });
  }, [selectedIds]);

  const bulkSchedule = useCallback(() => {
    if (selectedIds.length === 0) return;
    setPendingSchedule({ kind: 'bulk', ids: [...selectedIds] });
  }, [selectedIds]);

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
          (Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy)) || Math.abs(g.dy) > 12,
        onMoveShouldSetPanResponderCapture: (_, g) =>
          (Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy)) || Math.abs(g.dy) > 12,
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
              promptDeleteSingle(top.id);
            });
          } else if (g.dy < -90) {
            Animated.timing(dragY, { toValue: 260, duration: 170, useNativeDriver: false }).start(() => {
              dragX.setValue(0);
              dragY.setValue(0);
              onSkip();
            });
          } else if (g.dy > 90) {
            resetCard();
            setPendingSchedule({ kind: 'single', id: top.id });
          } else {
            resetCard();
          }
        },
        onPanResponderTerminate: () => {
          setCardGestureActive(false);
          resetCard();
        },
      }),
    [dragX, dragY, onComplete, onSkip, promptDeleteSingle, resetCard, top]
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
  const downHintOpacity = dragY.interpolate({
    inputRange: [12, 90, 170],
    outputRange: [0, 0.5, 0.95],
    extrapolate: 'clamp',
  });
  const topSuggestion = top ? suggestionsById[top.id] : null;

  useEffect(() => {
    if (!top) return;
    if (suggestionsById[top.id]) return;
    if (suggestionInFlight.current[top.id]) return;

    suggestionInFlight.current[top.id] = true;
    setSuggestingId(top.id);
    let cancelled = false;
    void (async () => {
      const suggestion = await suggestNextBestAction(top.content);
      if (cancelled) return;
      setSuggestionsById((prev) => {
        if (prev[top.id]) return prev;
        return { ...prev, [top.id]: suggestion };
      });
      setSuggestingId((current) => (current === top.id ? null : current));
      suggestionInFlight.current[top.id] = false;
    })();

    return () => {
      cancelled = true;
      suggestionInFlight.current[top.id] = false;
      setSuggestingId((current) => (current === top.id ? null : current));
    };
  }, [suggestionsById, top]);

  const renderListRow = useCallback(
    ({ item }: { item: BrainDumpEntryRow }) => {
      const selected = selectedIds.includes(item.id);
      const showCheckboxes = selectedIds.length > 0;
      const iconName = typeIconName(item.detectedType);
      const pillBg = listTypeIconBg[item.detectedType];

      return (
        <Pressable
          onPress={() => {
            toggleSelected(item.id);
          }}
          style={({ pressed }) => [
            styles.listRow,
            selected && styles.listRowSelected,
            pressed && styles.listRowPressed,
          ]}
        >
          <View style={[styles.listTypeIconWrap, { backgroundColor: pillBg }]}>
            <MaterialIcons name={iconName} size={20} color="#1D1D1F" style={{ opacity: 0.72 }} />
          </View>
          <View style={styles.listRowCenter}>
            <ThemedText style={styles.listRowTitle} numberOfLines={2}>
              {item.content}
            </ThemedText>
          </View>
          <View style={styles.listRowRight}>
            <ThemedText style={styles.listRowTime}>{formatRelativeTime(item.createdAt)}</ThemedText>
            {showCheckboxes ? (
              <MaterialIcons
                name={selected ? 'check-box' : 'check-box-outline-blank'}
                size={22}
                color={selected ? '#5FAF9A' : '#9A9AA0'}
                style={styles.listRowCheck}
              />
            ) : (
              <Pressable
                onPress={() => router.push(`/elaborate/${item.id}` as never)}
                style={({ pressed }) => [styles.listEditBtn, pressed && styles.listEditBtnPressed]}
                accessibilityRole="button"
                accessibilityLabel="Edit"
              >
                <MaterialIcons name="edit" size={18} color="#6D7380" />
              </Pressable>
            )}
          </View>
        </Pressable>
      );
    },
    [router, selectedIds, toggleSelected]
  );

  const listEmpty = useMemo(() => {
    if (entries.length === 0) {
      return (
        <View style={styles.listEmptyWrap}>
          <ThemedText style={styles.listEmptyTitle}>Nothing here yet</ThemedText>
          <ThemedText style={styles.listEmptyBody}>Start by dumping your thoughts</ThemedText>
          <Pressable onPress={() => router.push('/(tabs)' as never)} style={styles.listEmptyPrimary}>
            <ThemedText style={styles.listEmptyPrimaryLabel}>Go to Home</ThemedText>
          </Pressable>
          <Pressable onPress={openDeckMode} style={styles.listEmptySecondary}>
            <ThemedText style={styles.listEmptySecondaryLabel}>Go to Review</ThemedText>
          </Pressable>
        </View>
      );
    }
    if (filteredEntries.length === 0) {
      return (
        <View style={styles.listEmptyWrap}>
          <ThemedText style={styles.listEmptyTitle}>Nothing here</ThemedText>
          <ThemedText style={styles.listEmptyBody}>Try another filter or search</ThemedText>
          <Pressable
            onPress={() => {
              setListFilter('all');
              setSearchQuery('');
            }}
            style={styles.listEmptyPrimary}
          >
            <ThemedText style={styles.listEmptyPrimaryLabel}>Clear filters</ThemedText>
          </Pressable>
          <Pressable onPress={openDeckMode} style={styles.listEmptySecondary}>
            <ThemedText style={styles.listEmptySecondaryLabel}>Go to Review</ThemedText>
          </Pressable>
        </View>
      );
    }
    return null;
  }, [entries.length, filteredEntries.length, openDeckMode, router]);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.fill}>
        <View style={styles.headerRow}>
          <Pressable onPress={() => router.back()} style={styles.headerIconBtn}>
            <MaterialIcons name="arrow-back-ios-new" size={20} color="#1D1D1F" />
          </Pressable>
          <ThemedText style={styles.headerTitle}>Review</ThemedText>
          <View style={styles.headerRight}>
            {viewMode === 'deck' ? (
              <>
                <ThemedText style={styles.progressText}>
                  {topPosition + ' / ' + entries.length}
                </ThemedText>
                <Pressable
                  onPress={openListMode}
                  style={styles.headerIconBtn}
                  accessibilityRole="button"
                  accessibilityLabel="List view"
                >
                  <MaterialIcons name="filter-list" size={22} color="#1D1D1F" />
                </Pressable>
              </>
            ) : (
              <>
                <Pressable
                  onPress={() => setSearchVisible((v) => !v)}
                  style={styles.headerIconBtn}
                  accessibilityRole="button"
                  accessibilityLabel={searchVisible ? 'Hide search' : 'Search'}
                >
                  <MaterialIcons name="manage-search" size={22} color="#1D1D1F" />
                </Pressable>
                <Pressable
                  onPress={openDeckMode}
                  style={styles.headerIconBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Card review"
                >
                  <MaterialIcons name="view-carousel" size={22} color="#1D1D1F" />
                </Pressable>
              </>
            )}
          </View>
        </View>

        {feedback ? (
          <View style={[styles.feedbackWrap, isDeleteFeedback && styles.feedbackWrapDelete]}>
            <ThemedText style={styles.feedback}>{feedback}</ThemedText>
          </View>
        ) : null}
        {error ? <ThemedText style={styles.error}>{error}</ThemedText> : null}

        {viewMode === 'deck' ? (
          <View style={styles.deckOuter}>
            <ScrollView scrollEnabled={!cardGestureActive} style={styles.fill} contentContainerStyle={styles.deckScroll}>
              {top ? (
                <View style={styles.deckWrap}>
                  {entries.length > 2 ? <View style={[styles.stackCard, styles.stackCardBack]} /> : null}
                  {entries.length > 1 ? <View style={[styles.stackCard, styles.stackCardMid]} /> : null}
                  <Animated.View
                    pointerEvents="none"
                    style={[styles.swipeHint, styles.swipeHintRight, { opacity: rightHintOpacity }]}
                  >
                    <ThemedText style={styles.swipeHintRightText}>Complete</ThemedText>
                  </Animated.View>
                  <Animated.View
                    pointerEvents="none"
                    style={[styles.swipeHint, styles.swipeHintLeft, { opacity: leftHintOpacity }]}
                  >
                    <ThemedText style={styles.swipeHintLeftText}>Delete</ThemedText>
                  </Animated.View>
                  <Animated.View
                    pointerEvents="none"
                    style={[styles.swipeHint, styles.swipeHintUp, { opacity: upHintOpacity }]}
                  >
                    <ThemedText style={styles.swipeHintUpText}>Next</ThemedText>
                  </Animated.View>
                  <Animated.View
                    pointerEvents="none"
                    style={[styles.swipeHint, styles.swipeHintDown, { opacity: downHintOpacity }]}
                  >
                    <ThemedText style={styles.swipeHintDownText}>Schedule</ThemedText>
                  </Animated.View>

                  <Animated.View
                    style={[
                      styles.mainCard,
                      { transform: [{ translateX: dragX }, { translateY: dragY }, { rotate }] },
                    ]}
                    {...panResponder.panHandlers}
                  >
                    <View style={styles.cardTopRow}>
                      <View
                        style={[
                          styles.typePill,
                          top.status === 'pending' ? styles.typePillClassifying : typePillStyles[top.detectedType],
                        ]}
                        accessibilityLabel={
                          top.status === 'pending' ? 'Categorizing entry' : typeDisplayLabel(top.detectedType)
                        }
                      >
                        {top.status === 'pending' ? (
                          <View style={styles.typePillClassifyingInner}>
                            <MaterialIcons name="auto-awesome" size={15} color="#6B5B8C" />
                            <ActivityIndicator size="small" color="#6B5B8C" style={styles.typePillClassifyingSpinner} />
                          </View>
                        ) : (
                          <ThemedText style={[styles.typePillText, typePillTextStyles[top.detectedType]]}>
                            {typeDisplayLabel(top.detectedType)}
                          </ThemedText>
                        )}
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
                    {topSuggestion ? (
                      <ThemedText style={styles.cardSuggestion} numberOfLines={2}>
                        {topSuggestion}
                      </ThemedText>
                    ) : suggestingId === top.id ? (
                      <ThemedText style={styles.cardSuggestion} numberOfLines={1}>
                        Thinking...
                      </ThemedText>
                    ) : null}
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
            </ScrollView>
            {top ? (
              <View style={[styles.deckActionsBar, { paddingBottom: 10 + insets.bottom }]}>
                <View style={styles.actionsRow}>
                  <Pressable onPress={() => void onComplete(top.id)} style={[styles.actionPill, styles.actionComplete]}>
                    <MaterialIcons name="check" size={18} color="#2F7A64" />
                    <ThemedText style={styles.actionLabel}>Complete</ThemedText>
                  </Pressable>
                  <Pressable
                    onPress={() => setPendingSchedule({ kind: 'single', id: top.id })}
                    style={[styles.actionPill, styles.actionSchedule]}
                  >
                    <MaterialIcons name="event" size={18} color="#3E6D9C" />
                    <ThemedText style={styles.actionLabel}>Schedule</ThemedText>
                  </Pressable>
                  <Pressable onPress={() => promptDeleteSingle(top.id)} style={[styles.actionPill, styles.actionDelete]}>
                    <MaterialIcons name="delete-outline" size={18} color="#B14D4D" />
                    <ThemedText style={styles.actionLabel}>Delete</ThemedText>
                  </Pressable>
                </View>
              </View>
            ) : null}
          </View>
        ) : (
          <View style={styles.listOuter}>
            <View style={styles.segmentWrap}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.segmentRow}>
                {LIST_TABS.map((tab) => {
                  const active = listFilter === tab.key;
                  return (
                    <Pressable
                      key={tab.key}
                      onPress={() => setListFilter(tab.key)}
                      style={[styles.segment, active && styles.segmentActive]}
                    >
                      <ThemedText style={[styles.segmentLabel, active && styles.segmentLabelActive]}>{tab.label}</ThemedText>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {searchVisible ? (
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search…"
                placeholderTextColor="#B4B4BA"
                style={styles.searchInput}
                returnKeyType="search"
              />
            ) : null}

            <FlatList
              data={filteredEntries}
              keyExtractor={(item) => String(item.id)}
              renderItem={renderListRow}
              style={styles.fill}
              contentContainerStyle={[
                styles.listContent,
                selectedIds.length > 0 ? { paddingBottom: 88 + insets.bottom } : { paddingBottom: 24 },
                filteredEntries.length === 0 && styles.listContentEmpty,
              ]}
              ItemSeparatorComponent={() => <View style={styles.listRowSpacer} />}
              ListEmptyComponent={listEmpty}
              keyboardShouldPersistTaps="handled"
            />

            {selectedIds.length > 0 ? (
              <View style={[styles.bulkBar, { paddingBottom: 10 + insets.bottom }]}>
                <Pressable onPress={() => void bulkComplete()} style={[styles.bulkPill, styles.bulkComplete]}>
                  <MaterialIcons name="check" size={18} color="#2F7A64" />
                  <ThemedText style={styles.bulkLabel}>Complete</ThemedText>
                </Pressable>
                <Pressable onPress={bulkSchedule} style={[styles.bulkPill, styles.bulkSchedule]}>
                  <MaterialIcons name="event" size={18} color="#3E6D9C" />
                  <ThemedText style={styles.bulkLabel}>Schedule</ThemedText>
                </Pressable>
                <Pressable onPress={bulkDelete} style={[styles.bulkPill, styles.bulkDelete]}>
                  <MaterialIcons name="delete-outline" size={18} color="#B14D4D" />
                  <ThemedText style={styles.bulkLabel}>Delete</ThemedText>
                </Pressable>
              </View>
            ) : null}
          </View>
        )}
      </View>

      <ScheduleModal
        visible={pendingSchedule !== null}
        onClose={() => setPendingSchedule(null)}
        onConfirm={async (date) => {
          try {
            setError(null);
            await onConfirmSchedule(date);
          } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
          }
        }}
      />
      <ConfirmActionDialog
        visible={deleteConfirm !== null}
        title={deleteConfirm?.mode === 'bulk' ? 'Delete entries?' : 'Delete this task?'}
        message={
          deleteConfirm?.mode === 'bulk'
            ? `This will remove ${deleteConfirm.ids.length} item(s) from review.`
            : 'This will remove the task from review.'
        }
        confirmLabel="Delete"
        confirmVariant="destructive"
        onClose={() => setDeleteConfirm(null)}
        onConfirm={handleDeleteDialogConfirm}
      />
    </SafeAreaView>
  );
}

const listTypeIconBg: Record<DetectedEntryType, string> = {
  task: '#E8F5F1',
  idea: '#FFF4E0',
  reminder: '#EEF3FF',
  thought: '#F3F1FF',
  unknown: '#E8E8ED',
};

const typePillStyles = StyleSheet.create({
  task: { backgroundColor: '#E8F5F1' },
  idea: { backgroundColor: '#FFF4E0' },
  reminder: { backgroundColor: '#EEF3FF' },
  thought: { backgroundColor: '#F3F1FF' },
  unknown: { backgroundColor: '#E8E8ED' },
});

const typePillTextStyles = StyleSheet.create({
  task: { color: '#5FAF9A' },
  idea: { color: '#B8890B' },
  reminder: { color: '#5C7FBA' },
  thought: { color: '#7A6AB0' },
  unknown: { color: '#6D7380' },
});

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7FAF9' },
  fill: { flex: 1 },
  deckOuter: { flex: 1 },
  deckActionsBar: {
    paddingHorizontal: 20,
    paddingTop: 12,
    backgroundColor: '#F7FAF9',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E8E8ED',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: -2 },
    elevation: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    minHeight: 42,
    paddingTop: 8,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
    color: '#1D1D1F',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 2,
    minWidth: 88,
  },
  progressText: {
    fontSize: 14,
    fontFamily: 'Inter-Regular',
    color: '#1D1D1F',
    opacity: 0.7,
    marginRight: 4,
  },
  feedbackWrap: {
    marginHorizontal: 20,
    borderRadius: 12,
    backgroundColor: '#E8F5F1',
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  feedbackWrapDelete: {
    backgroundColor: '#FDEEEE',
  },
  feedback: { color: '#1D1D1F', fontFamily: 'Inter-Regular', opacity: 0.9 },
  error: { color: '#1D1D1F', fontFamily: 'Inter-Regular', marginHorizontal: 20, marginTop: 4 },
  deckScroll: {
    paddingHorizontal: 20,
    paddingBottom: 16,
    paddingTop: 8,
    gap: 16,
    flexGrow: 1,
  },
  deckWrap: {
    marginTop: '20%',
    height: 410,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stackCard: {
    position: 'absolute',
    width: '89%',
    height: 364,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E8E8ED',
    shadowColor: '#C9D3CF',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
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
    backgroundColor: '#F3F0EA',
  },
  swipeHintDown: {
    bottom: 16,
    alignSelf: 'center',
    backgroundColor: '#EAF1FB',
  },
  swipeHintRightText: { color: '#2F7A64', fontFamily: 'Inter-Regular', fontSize: 12, fontWeight: '600' },
  swipeHintLeftText: { color: '#B14D4D', fontFamily: 'Inter-Regular', fontSize: 12, fontWeight: '600' },
  swipeHintUpText: { color: '#7A6B52', fontFamily: 'Inter-Regular', fontSize: 12, fontWeight: '600' },
  swipeHintDownText: { color: '#3E6D9C', fontFamily: 'Inter-Regular', fontSize: 12, fontWeight: '600' },
  mainCard: {
    width: '93%',
    alignSelf: 'center',
    minHeight: 372,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    padding: 24,
    gap: 18,
    shadowColor: '#BFC8C4',
    shadowOpacity: 0.18,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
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
  typePillClassifying: {
    backgroundColor: '#EEEAF5',
    paddingVertical: 5,
  },
  typePillClassifyingInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 20,
  },
  typePillClassifyingSpinner: {
    transform: [{ scale: 0.78 }],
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
    fontSize: 24,
    lineHeight: 36,
    fontFamily: 'Inter-Regular',
    color: '#1D1D1F',
    textAlign: 'center',
  },
  cardSuggestion: {
    marginTop: 'auto',
    textAlign: 'center',
    fontSize: 14,
    lineHeight: 20,
    fontStyle: 'italic',
    color: '#6D7380',
    paddingTop: 4,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'space-between',
  },
  actionPill: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionComplete: { backgroundColor: '#E8F5F1' },
  actionSchedule: { backgroundColor: '#EAF1FB' },
  actionDelete: { backgroundColor: '#FDEEEE' },
  actionLabel: {
    fontSize: 13,
    fontFamily: 'Inter-Regular',
    fontWeight: '600',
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
  listOuter: { flex: 1, marginTop: 6 },
  segmentWrap: {
    paddingHorizontal: 20,
    marginBottom: 10,
  },
  segmentRow: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingRight: 4,
  },
  segment: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E8E8ED',
  },
  segmentActive: {
    backgroundColor: '#E8F5F1',
    borderColor: '#D4EBE3',
  },
  segmentLabel: {
    fontSize: 13,
    fontFamily: 'Inter-Regular',
    color: '#6D7380',
    fontWeight: '500',
  },
  segmentLabelActive: {
    color: '#1D1D1F',
    fontFamily: 'Inter-Regular',
    fontWeight: '600',
  },
  searchInput: {
    marginHorizontal: 20,
    marginBottom: 10,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E8E8ED',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    fontFamily: 'Inter-Regular',
    color: '#1D1D1F',
    shadowColor: '#BFC8C4',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  listContent: {
    paddingHorizontal: 20,
    flexGrow: 1,
  },
  listContentEmpty: {
    justifyContent: 'center',
    minHeight: 280,
  },
  listRowSpacer: { height: 10 },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    gap: 12,
    shadowColor: '#BFC8C4',
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  listRowSelected: {
    backgroundColor: '#E8F5F1',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#C5E8DC',
  },
  listRowPressed: {
    opacity: 0.92,
  },
  listTypeIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listRowCenter: {
    flex: 1,
    minWidth: 0,
  },
  listRowTitle: {
    fontSize: 15,
    lineHeight: 21,
    fontFamily: 'Inter-Regular',
    color: '#1D1D1F',
  },
  listRowRight: {
    alignItems: 'flex-end',
    gap: 4,
    minWidth: 56,
  },
  listRowTime: {
    fontSize: 12,
    fontFamily: 'Inter-Regular',
    color: '#6D7380',
  },
  listRowCheck: {
    marginTop: 2,
  },
  listEditBtn: {
    padding: 6,
    borderRadius: 12,
  },
  listEditBtnPressed: {
    backgroundColor: '#E8E8ED',
  },
  listEmptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    paddingHorizontal: 24,
    gap: 10,
  },
  listEmptyTitle: {
    fontSize: 20,
    fontFamily: 'Inter-Bold',
    fontWeight: '700',
    color: '#1D1D1F',
    textAlign: 'center',
  },
  listEmptyBody: {
    fontSize: 15,
    fontFamily: 'Inter-Regular',
    color: '#1D1D1F',
    opacity: 0.65,
    textAlign: 'center',
  },
  listEmptyPrimary: {
    marginTop: 8,
    borderRadius: 20,
    backgroundColor: '#A7D7C5',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  listEmptyPrimaryLabel: {
    fontSize: 14,
    fontFamily: 'Inter-Regular',
    fontWeight: '600',
    color: '#1D1D1F',
  },
  listEmptySecondary: {
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  listEmptySecondaryLabel: {
    fontSize: 14,
    fontFamily: 'Inter-Regular',
    color: '#5C7FBA',
    fontWeight: '600',
  },
  bulkBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: '#F7FAF9',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E8E8ED',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: -2 },
    elevation: 8,
  },
  bulkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bulkComplete: { backgroundColor: '#E8F5F1' },
  bulkSchedule: { backgroundColor: '#EAF1FB' },
  bulkDelete: { backgroundColor: '#FDEEEE' },
  bulkLabel: {
    fontSize: 13,
    fontFamily: 'Inter-Regular',
    fontWeight: '600',
    color: '#1D1D1F',
  },
});
