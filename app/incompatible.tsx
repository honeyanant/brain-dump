import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MIN_RECOMMENDED_RAM_BYTES, getTotalMemoryBytes } from '@/services/hardware';

export default function IncompatibleScreen() {
  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

  const acknowledge = useCallback(async () => {
    if (Platform.OS === 'android') {
      BackHandler.exitApp();
      return;
    }

    // iOS cannot quit apps; we still dismiss splash and inform the user.
    // If you want a harder stop, consider linking people to Settings or showing the Home indicator hint.
    await getTotalMemoryBytes();
  }, []);

  return (
    <SafeAreaView style={styles.safe}>
      <ThemedView style={styles.container}>
        <ThemedText type="title">Device not compatible</ThemedText>
        <ThemedText style={styles.body}>
          This app needs at least {formatGb(MIN_RECOMMENDED_RAM_BYTES)} of total system RAM for a
          reasonable on-device AI experience. Your device reports less than that.
        </ThemedText>
        <ThemedText style={styles.body}>
          On iOS, Apple does not allow apps to exit themselves. You can leave the app now from the
          Home gesture. On Android, tapping below will close the app.
        </ThemedText>

        {Platform.OS === 'android' ? (
          <Pressable accessibilityRole="button" onPress={acknowledge} style={styles.button}>
            <ThemedText type="defaultSemiBold" style={styles.buttonLabel}>
              Acknowledge and close
            </ThemedText>
          </Pressable>
        ) : (
          <Pressable accessibilityRole="button" onPress={acknowledge} style={styles.button}>
            <ThemedText type="defaultSemiBold" style={styles.buttonLabel}>
              Acknowledge
            </ThemedText>
          </Pressable>
        )}
      </ThemedView>
    </SafeAreaView>
  );
}

function formatGb(bytes: number): string {
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(0)}GB`;
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  container: {
    flex: 1,
    padding: 20,
    gap: 12,
    justifyContent: 'center',
  },
  body: {
    opacity: 0.9,
  },
  button: {
    marginTop: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#0a7ea4',
    alignSelf: 'flex-start',
  },
  buttonLabel: {
    color: '#fff',
  },
});
