import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import {
  getEntryById,
  updateEntryDetails,
  type BrainDumpChecklistItem,
} from '@/services/storage/brainDumpPersistence';

export default function ElaborateScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const entryId = useMemo(() => Number(id), [id]);
  const [content, setContent] = useState('');
  const [note, setNote] = useState('');
  const [checklist, setChecklist] = useState<BrainDumpChecklistItem[]>([]);
  const [newItem, setNewItem] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const load = async () => {
      const row = await getEntryById(entryId);
      if (!row) return;
      setContent(row.content);
      setNote(row.note ?? '');
      setChecklist(row.checklist);
    };
    void load();
  }, [entryId]);

  const save = async () => {
    await updateEntryDetails(entryId, { content, note, checklist });
    setSaved(true);
    setTimeout(() => setSaved(false), 1200);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.headerRow}>
          <Pressable onPress={() => router.back()} style={styles.headerIconBtn} accessibilityRole="button" accessibilityLabel="Back">
            <MaterialIcons name="arrow-back-ios-new" size={20} color="#1D1D1F" />
          </Pressable>
          <ThemedText style={styles.headerTitle}>Elaborate</ThemedText>
          <View style={styles.headerRightSpacer} />
        </View>

        {saved ? (
          <View style={styles.feedbackWrap}>
            <ThemedText style={styles.feedback}>Saved.</ThemedText>
          </View>
        ) : null}

        <View style={styles.fieldSection}>
          <ThemedText style={styles.sectionLabel}>Main text</ThemedText>
          <TextInput
            multiline
            value={content}
            onChangeText={setContent}
            placeholder="What’s this about?"
            placeholderTextColor="#E8E8ED"
            style={styles.input}
          />
        </View>

        <View style={styles.fieldSection}>
          <ThemedText style={styles.sectionLabel}>Notes</ThemedText>
          <TextInput
            multiline
            value={note}
            onChangeText={setNote}
            placeholder="Detailed note..."
            placeholderTextColor="#E8E8ED"
            style={[styles.input, styles.noteInput]}
          />
        </View>

        <View style={styles.checklistSection}>
          <ThemedText style={styles.sectionLabel}>Checklist</ThemedText>
          {checklist.map((item) => (
            <Pressable
              key={item.id}
              style={[styles.checkItem, item.done && styles.checkItemDone]}
              onPress={() => setChecklist((prev) => prev.map((it) => (it.id === item.id ? { ...it, done: !it.done } : it)))}
              onLongPress={() => setChecklist((prev) => prev.filter((it) => it.id !== item.id))}
            >
              <ThemedText style={styles.checkItemText}>
                {item.done ? '✓ ' : '○ '}
                {item.text}
              </ThemedText>
            </Pressable>
          ))}
          <View style={styles.addRow}>
            <TextInput
              value={newItem}
              onChangeText={setNewItem}
              placeholder="Add checklist item"
              placeholderTextColor="#E8E8ED"
              style={[styles.input, styles.addInput]}
            />
            <Pressable
              style={styles.addBtn}
              onPress={() => {
                const t = newItem.trim();
                if (!t) return;
                setChecklist((prev) => [...prev, { id: `${Date.now()}`, text: t, done: false }]);
                setNewItem('');
              }}
            >
              <ThemedText style={styles.addText}>Add</ThemedText>
            </Pressable>
          </View>
        </View>

        <Pressable onPress={() => void save()} style={styles.saveBtn}>
          <ThemedText style={styles.saveText}>Save</ThemedText>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7FAF9' },
  container: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 40,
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
  headerRightSpacer: { minWidth: 56 },
  feedbackWrap: {
    borderRadius: 12,
    backgroundColor: '#E8F5F1',
    paddingHorizontal: 12,
    paddingVertical: 9,
    alignSelf: 'stretch',
  },
  feedback: { color: '#1D1D1F', fontFamily: 'Inter-Regular', opacity: 0.9 },
  fieldSection: { gap: 8 },
  checklistSection: { gap: 12 },
  sectionLabel: {
    fontSize: 13,
    fontFamily: 'Inter-Bold',
    fontWeight: '700',
    color: '#1D1D1F',
    opacity: 0.72,
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E8E8ED',
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    padding: 14,
    minHeight: 56,
    fontSize: 17,
    lineHeight: 24,
    fontFamily: 'Inter-Regular',
    color: '#1D1D1F',
  },
  noteInput: { minHeight: 120, textAlignVertical: 'top' },
  checkItem: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E8E8ED',
  },
  checkItemDone: { opacity: 0.55 },
  checkItemText: {
    fontSize: 16,
    fontFamily: 'Inter-Regular',
    color: '#1D1D1F',
  },
  addRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  addInput: { flex: 1, minHeight: 48 },
  addBtn: {
    backgroundColor: '#A7D7C5',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  addText: { color: '#1D1D1F', fontFamily: 'Inter-Regular', fontWeight: '600' },
  saveBtn: {
    alignSelf: 'stretch',
    backgroundColor: '#A7D7C5',
    borderRadius: 20,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#D1D5D8',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  saveText: { color: '#1D1D1F', fontFamily: 'Inter-Regular', fontWeight: '600', fontSize: 16 },
});
