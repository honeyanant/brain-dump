import { useLocalSearchParams } from 'expo-router';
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
        <ThemedText type="title">Elaborate</ThemedText>
        <TextInput multiline value={content} onChangeText={setContent} style={styles.input} />
        <TextInput
          multiline
          value={note}
          onChangeText={setNote}
          placeholder="Detailed note..."
          style={[styles.input, styles.note]}
        />

        <ThemedText type="subtitle">Checklist</ThemedText>
        {checklist.map((item) => (
          <Pressable
            key={item.id}
            style={[styles.item, item.done && styles.itemDone]}
            onPress={() => setChecklist((prev) => prev.map((it) => (it.id === item.id ? { ...it, done: !it.done } : it)))}
            onLongPress={() => setChecklist((prev) => prev.filter((it) => it.id !== item.id))}
          >
            <ThemedText>{item.done ? '✓ ' : '○ '}{item.text}</ThemedText>
          </Pressable>
        ))}
        <View style={styles.addRow}>
          <TextInput
            value={newItem}
            onChangeText={setNewItem}
            placeholder="Add checklist item"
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
        <Pressable onPress={() => void save()} style={styles.saveBtn}>
          <ThemedText style={styles.saveText}>{saved ? 'Saved' : 'Save'}</ThemedText>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#eef4ef' },
  container: { padding: 18, gap: 12, paddingBottom: 40 },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#b5c8bf',
    borderRadius: 14,
    backgroundColor: '#f5faf6',
    padding: 12,
    minHeight: 56,
  },
  note: { minHeight: 120, textAlignVertical: 'top' },
  item: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#f5faf6',
  },
  itemDone: { opacity: 0.6 },
  addRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  addInput: { flex: 1, minHeight: 44 },
  addBtn: { backgroundColor: '#4a6787', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 9 },
  addText: { color: '#fff' },
  saveBtn: {
    marginTop: 8,
    alignSelf: 'flex-start',
    backgroundColor: '#3f7264',
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  saveText: { color: '#fff' },
});
