import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';

export default function HomeScreenWeb() {
  const router = useRouter();
  const [query, setQuery] = useState('');

  return (
    <SafeAreaView style={styles.safe}>
      <ThemedView style={styles.padding}>
        <ThemedText type="title">Quick Dump</ThemedText>
        <ThemedText style={styles.body}>
          Type and dump quickly. Voice, local inference, and review persistence are available in iOS/Android
          dev client builds.
        </ThemedText>
        <TextInput
          multiline
          value={query}
          onChangeText={setQuery}
          placeholder="What’s on your mind?"
          style={styles.input}
        />
        <Pressable onPress={() => setQuery('')} style={styles.button}>
          <ThemedText style={styles.buttonText}>Clear</ThemedText>
        </Pressable>
        <Pressable onPress={() => router.push('/review' as never)} style={styles.link}>
          <ThemedText>Open Review</ThemedText>
        </Pressable>
      </ThemedView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  padding: {
    padding: 20,
    gap: 12,
    paddingBottom: 32,
  },
  body: { opacity: 0.9 },
  input: {
    minHeight: 120,
    padding: 12,
    borderRadius: 14,
    borderColor: '#c8d1dc',
    borderWidth: StyleSheet.hairlineWidth,
    textAlignVertical: 'top',
  },
  button: {
    backgroundColor: '#4a6787',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignSelf: 'flex-start',
  },
  buttonText: { color: '#fff' },
  link: { marginTop: 10 },
});
