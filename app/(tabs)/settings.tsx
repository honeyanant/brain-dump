import DateTimePicker from '@react-native-community/datetimepicker';
import BrainDumpNative from 'brain-dump-native';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MODEL_CATALOG, type ModelEntry } from '@/constants/models';
import { getTotalMemoryBytes } from '@/services/hardware';
import { deleteLocalModelFile, downloadGguf } from '@/services/llm/downloadModel';
import { LLMService } from '@/services/llm/llmService';
import {
  clearDailyReviewReminder,
  ensureNotificationPermission,
  scheduleDailyReviewReminder,
} from '@/services/notifications/reviewReminder';
import { loadLlmState, type PersistedLlmState, updateLlmState } from '@/services/storage/appPrefs';

export default function SettingsScreen() {
  const [ramBytes, setRamBytes] = useState<number | null>(null);
  const [onDevice, setOnDevice] = useState<Awaited<ReturnType<typeof BrainDumpNative.getOnDeviceLLMStatus>> | null>(
    null
  );
  const [state, setState] = useState<PersistedLlmState | null>(null);
  const [busyModelId, setBusyModelId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reminderTime, setReminderTime] = useState(() => new Date());

  const refresh = useCallback(async () => {
    try {
      setError(null);
      const [totalRam, nativeOnDevice, persisted] = await Promise.all([
        getTotalMemoryBytes(),
        Platform.OS === 'web'
          ? Promise.resolve({ available: false as const, provider: 'none' as const })
          : BrainDumpNative.getOnDeviceLLMStatus(),
        loadLlmState(),
      ]);
      setRamBytes(totalRam);
      setOnDevice(nativeOnDevice);
      setState(persisted);
      if (persisted.reviewReminderHour != null && persisted.reviewReminderMinute != null) {
        const d = new Date();
        d.setHours(persisted.reviewReminderHour, persisted.reviewReminderMinute, 0, 0);
        setReminderTime(d);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const modelRows = useMemo(() => {
    return MODEL_CATALOG.slice().sort((a, b) => a.tier - b.tier);
  }, []);

  const onTogglePreferDownloaded = useCallback(
    async (next: boolean) => {
      if (!state) return;
      setError(null);
      const merged = await updateLlmState({ preferDownloadedOverOnDevice: next });
      setState(merged);
      await LLMService.resetLocalModelRuntime();
    },
    [state]
  );

  const onDeleteModel = useCallback(async () => {
    if (!state?.activeModelId) return;
    setBusyModelId('delete');
    setError(null);
    try {
      await deleteLocalModelFile(state.activeModelId);
      await LLMService.resetLocalModelRuntime();
      const merged = await updateLlmState({
        activeModelId: null,
        backend: onDevice?.available ? 'on-device' : state.backend,
      });
      setState(merged);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyModelId(null);
    }
  }, [onDevice?.available, state]);

  const onDownload = useCallback(
    async (model: ModelEntry) => {
      setBusyModelId(model.id);
      setError(null);
      try {
        await downloadGguf(model, () => {});
        const merged = await updateLlmState({
          backend: 'local',
          activeModelId: model.id,
          preferDownloadedOverOnDevice: true,
          onboardingComplete: true,
        });
        setState(merged);
        await LLMService.resetLocalModelRuntime();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusyModelId(null);
      }
    },
    []
  );

  const switchToOnDevice = useCallback(async () => {
    if (!onDevice?.available) return;
    setBusyModelId('on-device');
    setError(null);
    try {
      await LLMService.resetLocalModelRuntime();
      const merged = await updateLlmState({
        backend: 'on-device',
        activeModelId: null,
        preferDownloadedOverOnDevice: false,
        onboardingComplete: true,
      });
      setState(merged);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyModelId(null);
    }
  }, [onDevice?.available]);

  const saveReminder = useCallback(async () => {
    setError(null);
    try {
      await scheduleDailyReviewReminder(reminderTime.getHours(), reminderTime.getMinutes());
      const merged = await updateLlmState({
        reviewReminderHour: reminderTime.getHours(),
        reviewReminderMinute: reminderTime.getMinutes(),
      });
      setState(merged);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [reminderTime]);

  const clearReminder = useCallback(async () => {
    await clearDailyReviewReminder();
    const merged = await updateLlmState({ reviewReminderHour: null, reviewReminderMinute: null });
    setState(merged);
  }, []);

  if (Platform.OS === 'web') {
    return (
      <SafeAreaView style={styles.safe}>
        <ThemedView style={styles.padding}>
          <ThemedText type="title">Settings</ThemedText>
          <ThemedText style={styles.body}>
            Local models and native on-device runtimes are not available in the web build. Use iOS or
            Android with a Dev Client build.
          </ThemedText>
        </ThemedView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.padding}>
        <View style={styles.panel}>
          <ThemedText type="subtitle">Daily review reminder</ThemedText>
          <DateTimePicker
            mode="time"
            value={reminderTime}
            onChange={(_, d) => {
              if (d) setReminderTime(d);
            }}
          />
          <View style={styles.row}>
            <Pressable
              accessibilityRole="button"
              onPress={saveReminder}
              style={[styles.primaryButton, { minWidth: 130 }]}
            >
              <ThemedText type="defaultSemiBold" style={styles.buttonLabel}>
                Save reminder
              </ThemedText>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={clearReminder} style={styles.secondaryButton}>
              <ThemedText type="defaultSemiBold" style={styles.secondaryLabel}>
                Clear
              </ThemedText>
            </Pressable>
          </View>
          {state?.reviewReminderHour == null ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void ensureNotificationPermission()}
              style={styles.secondaryButton}
            >
              <ThemedText style={styles.secondaryLabel}>
                Enable notifications for reminder setup
              </ThemedText>
            </Pressable>
          ) : null}
        </View>

        <ThemedText type="subtitle">Model &amp; device</ThemedText>
        <ThemedText style={styles.body}>
          Total RAM (best effort): {ramBytes ? formatGb(ramBytes) : '…'}
        </ThemedText>

        <ThemedText style={styles.body}>
          On-device OS model:{' '}
          {onDevice ? (onDevice.available ? `available (${onDevice.provider})` : 'not available') : '…'}
        </ThemedText>

        <ThemedText style={styles.body}>
          Active backend: {state?.backend ?? '…'} {state?.activeModelId ? `· ${state.activeModelId}` : ''}
        </ThemedText>

        {onDevice?.available ? (
          <View style={styles.panel}>
            <View style={styles.row}>
              <ThemedText style={styles.body}>Prefer downloaded GGUF over on-device intelligence</ThemedText>
              <Switch
                accessibilityLabel="Prefer downloaded GGUF over on-device intelligence"
                value={!!state?.preferDownloadedOverOnDevice}
                onValueChange={onTogglePreferDownloaded}
              />
            </View>

            <Pressable
              accessibilityRole="button"
              disabled={busyModelId !== null}
              onPress={switchToOnDevice}
              style={[styles.secondaryButton, busyModelId !== null && styles.disabled]}
            >
              <ThemedText type="defaultSemiBold" style={styles.secondaryLabel}>
                Use on-device intelligence
              </ThemedText>
            </Pressable>
          </View>
        ) : null}

        <ThemedText type="subtitle" style={styles.sectionTitle}>
          Downloaded models
        </ThemedText>

        <Pressable
          accessibilityRole="button"
          disabled={!state?.activeModelId || busyModelId !== null}
          onPress={onDeleteModel}
          style={[styles.dangerButton, (!state?.activeModelId || busyModelId !== null) && styles.disabled]}
        >
          {busyModelId === 'delete' ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <ThemedText type="defaultSemiBold" style={styles.buttonLabel}>
              Delete downloaded model file
            </ThemedText>
          )}
        </Pressable>

        <ThemedText type="subtitle" style={styles.sectionTitle}>
          Models
        </ThemedText>

        {modelRows.map((model) => {
          const supported = ramBytes === null || ramBytes >= model.minRamBytes;
          const isActive = state?.activeModelId === model.id;
          const busy = busyModelId === model.id;

          return (
            <View key={model.id} style={[styles.modelRow, !supported && styles.modelRowDisabled]}>
              <View style={{ flex: 1, gap: 4 }}>
                <ThemedText type="defaultSemiBold">{model.name}</ThemedText>
                <ThemedText style={styles.small}>
                   Min RAM: {formatGb(model.minRamBytes)} · ~{formatMb(model.approxFileBytes)}
                </ThemedText>
                {!supported ? (
                  <ThemedText style={styles.warn}>Not supported on this device.</ThemedText>
                ) : null}
                {isActive ? <ThemedText style={styles.ok}>Selected on disk</ThemedText> : null}
              </View>

              <Pressable
                accessibilityRole="button"
                disabled={!supported || busy || busyModelId === 'delete'}
                onPress={() => onDownload(model)}
                style={[styles.primaryButton, (!supported || busy || busyModelId === 'delete') && styles.disabled]}
              >
                {busy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <ThemedText type="defaultSemiBold" style={styles.buttonLabel}>
                    Download
                  </ThemedText>
                )}
              </Pressable>
            </View>
          );
        })}

        {error ? <ThemedText style={styles.error}>{error}</ThemedText> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function formatGb(bytes: number): string {
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)}GB`;
}

function formatMb(bytes: number): string {
  return `${Math.round(bytes / (1024 * 1024))}MB`;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7FAF9' },
  padding: {
    paddingHorizontal: 20,
    paddingBottom: 32,
    gap: 12,
  },
  body: { opacity: 0.9, color: '#1D1D1F', fontFamily: 'Inter-Regular' },
  sectionTitle: { marginTop: 8 },
  panel: {
    borderRadius: 12,
    padding: 12,
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E8E8ED',
    backgroundColor: '#fff',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  modelRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E8E8ED',
  },
  modelRowDisabled: {
    opacity: 0.45,
  },
  small: {
    fontSize: 12,
    opacity: 0.85,
    color: '#1D1D1F',
    fontFamily: 'Inter-Regular',
  },
  warn: {
    color: '#1D1D1F',
    fontSize: 12,
    fontFamily: 'Inter-Regular',
  },
  ok: {
    color: '#1D1D1F',
    fontSize: 12,
    fontFamily: 'Inter-Regular',
  },
  error: { color: '#1D1D1F', fontFamily: 'Inter-Regular' },
  primaryButton: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#A7D7C5',
    minWidth: 110,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButton: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E8E8ED',
    alignSelf: 'flex-start',
  },
  secondaryLabel: {
    color: '#1D1D1F',
  },
  dangerButton: {
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#E8E8ED',
    alignSelf: 'flex-start',
  },
  buttonLabel: { color: '#1D1D1F', fontFamily: 'Inter-Regular' },
  disabled: {
    opacity: 0.45,
  },
});
