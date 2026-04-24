import * as SplashScreen from 'expo-splash-screen';
import BrainDumpNative from 'brain-dump-native';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { getDefaultModelForRam, MODEL_CATALOG } from '@/constants/models';
import { getTotalMemoryBytes } from '@/services/hardware';
import { downloadGguf } from '@/services/llm/downloadModel';
import { updateLlmState } from '@/services/storage/appPrefs';

type Step = 'checking' | 'downloading' | 'done' | 'error';

export default function OnboardingScreen() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('checking');
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState('Preparing…');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const finishToTabs = useCallback(async () => {
    await SplashScreen.hideAsync();
    router.replace('/(tabs)');
  }, [router]);

  useEffect(() => {
    if (Platform.OS === 'web') {
      void finishToTabs();
      return;
    }

    let cancelled = false;

    (async () => {
      try {
        setStep('checking');
        setErrorText(null);
        setProgress(0);

        const totalRam = await getTotalMemoryBytes();
        const onDevice = await BrainDumpNative.getOnDeviceLLMStatus();

        if (cancelled) return;

        if (onDevice.available) {
          setMessage('Using on-device intelligence (no model download needed)…');
          await updateLlmState({
            onboardingComplete: true,
            backend: 'on-device',
            activeModelId: null,
            preferDownloadedOverOnDevice: false,
          });
          setStep('done');
          await finishToTabs();
          return;
        }

        const model =
          getDefaultModelForRam(totalRam) ??
          MODEL_CATALOG.slice().sort((a, b) => a.tier - b.tier)[0];

        if (!model) {
          throw new Error('No compatible models are configured.');
        }

        setStep('downloading');
        setMessage(`Downloading ${model.name}…`);

        await downloadGguf(model, (p) => {
          if (!cancelled) setProgress(p.ratio);
        });

        if (cancelled) return;

        await updateLlmState({
          onboardingComplete: true,
          backend: 'local',
          activeModelId: model.id,
          preferDownloadedOverOnDevice: false,
        });

        setStep('done');
        await finishToTabs();
      } catch (e) {
        if (cancelled) return;
        setStep('error');
        setErrorText(e instanceof Error ? e.message : String(e));
        await SplashScreen.hideAsync();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [finishToTabs, retryToken]);

  return (
    <SafeAreaView style={styles.safe}>
      <ThemedView style={styles.container}>
        <ThemedText type="title">Setting up Brain Dump</ThemedText>
        <ThemedText style={styles.body}>
          First launch downloads a small on-device model (unless your phone already exposes a system
          on-device model like Apple Intelligence / Gemini Nano support).
        </ThemedText>

        {step === 'checking' && (
          <View style={styles.row}>
            <ActivityIndicator />
            <ThemedText style={styles.body}>Checking device capabilities…</ThemedText>
          </View>
        )}

        {step === 'downloading' && (
          <View style={styles.download}>
            <ThemedText type="subtitle">{message}</ThemedText>
            <ThemedText style={styles.body}>
              We automatically pick the smallest catalog model whose RAM requirement your device meets.
            </ThemedText>

            <View style={styles.barTrack}>
              <View style={[styles.barFill, { width: `${Math.round(progress * 100)}%` }]} />
            </View>

            <ThemedText style={styles.mono}>{Math.round(progress * 100)}%</ThemedText>
          </View>
        )}

        {step === 'error' && (
          <View style={styles.download}>
            <ThemedText type="subtitle">Couldn’t finish setup</ThemedText>
            <ThemedText style={styles.error}>{errorText}</ThemedText>
            <Pressable accessibilityRole="button" onPress={() => setRetryToken((t) => t + 1)} style={styles.button}>
              <ThemedText type="defaultSemiBold" style={styles.buttonLabel}>
                Try again
              </ThemedText>
            </Pressable>
          </View>
        )}
      </ThemedView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: {
    flex: 1,
    padding: 20,
    gap: 12,
    justifyContent: 'center',
  },
  body: { opacity: 0.9 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  download: { gap: 10 },
  barTrack: {
    height: 10,
    borderRadius: 6,
    backgroundColor: '#d0d7de',
    overflow: 'hidden',
  },
  barFill: {
    height: 10,
    backgroundColor: '#0a7ea4',
  },
  mono: {
    fontVariant: ['tabular-nums'],
    opacity: 0.85,
  },
  error: {
    color: '#b42318',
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
