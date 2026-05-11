import BrainDumpNative from 'brain-dump-native';
import * as SplashScreen from 'expo-splash-screen';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SupportEmailDialog } from '@/components/SupportEmailDialog';
import { ThemedText } from '@/components/themed-text';
import { MODEL_CATALOG, type ModelEntry } from '@/constants/models';
import { getTotalMemoryBytes } from '@/services/hardware';
import { deleteLocalModelFile, downloadGguf } from '@/services/llm/downloadModel';
import { LLMService } from '@/services/llm/llmService';
import { loadLlmState, type PersistedLlmState, updateLlmState } from '@/services/storage/appPrefs';

const SUPPORT_EMAIL = 'honeyanant@gmail.com';
const SUPPORT_APP_NAME = 'Brain Dump';

export default function SettingsScreen() {
  const [ramBytes, setRamBytes] = useState<number | null>(null);
  const [onDevice, setOnDevice] = useState<Awaited<ReturnType<typeof BrainDumpNative.getOnDeviceLLMStatus>> | null>(
    null
  );
  const [state, setState] = useState<PersistedLlmState | null>(null);
  const [busyModelId, setBusyModelId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [supportDialog, setSupportDialog] = useState<'help' | 'feedback' | null>(null);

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

  const submitSupportMail = useCallback(async (category: 'help' | 'feedback', message: string) => {
    setError(null);
    const tag = category === 'help' ? 'Help' : 'Feedback';
    const subject = `[${SUPPORT_APP_NAME}] ${tag}`;
    const body = message.trim();
    const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    try {
      await Linking.openURL(url);
      setSupportDialog(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  const supportEmailDialog = (
    <SupportEmailDialog
      visible={supportDialog !== null}
      category={supportDialog === 'feedback' ? 'feedback' : 'help'}
      onClose={() => setSupportDialog(null)}
      onSend={(msg) => {
        if (supportDialog) void submitSupportMail(supportDialog, msg);
      }}
    />
  );

  const header = (
    <View style={styles.headerRow}>
      <View style={styles.headerIconBtn} />
      <ThemedText style={styles.headerTitle}>Settings</ThemedText>
      <View style={styles.headerRightSpacer} />
    </View>
  );

  if (Platform.OS === 'web') {
    return (
      <Fragment>
        <SafeAreaView style={styles.safe}>
          <ScrollView contentContainerStyle={styles.container}>
            {header}
            <ThemedText style={styles.body}>
              Local models and native on-device runtimes are not available in the web build. Use iOS or
              Android with a Dev Client build.
            </ThemedText>
            <View style={styles.cardPanel}>
              <ThemedText style={styles.sectionLabel}>Help &amp; Feedback</ThemedText>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Contact us"
                onPress={() => setSupportDialog('help')}
                style={styles.secondaryButtonWide}
              >
                <ThemedText style={styles.secondaryLabel}>Contact Us</ThemedText>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Send feedback"
                onPress={() => setSupportDialog('feedback')}
                style={styles.secondaryButtonWide}
              >
                <ThemedText style={styles.secondaryLabel}>Send Us Feedback</ThemedText>
              </Pressable>
            </View>
            {error ? (
              <View style={styles.errorWrap}>
                <ThemedText style={styles.error}>{error}</ThemedText>
              </View>
            ) : null}
          </ScrollView>
        </SafeAreaView>
        {supportEmailDialog}
      </Fragment>
    );
  }

  return (
    <Fragment>
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container}>
        {header}

        <View style={styles.cardPanel}>
          <ThemedText style={styles.sectionLabel}>Model &amp; device</ThemedText>
          <View style={styles.metaBlock}>
            <ThemedText style={styles.body}>Total RAM (best effort): {ramBytes ? formatGb(ramBytes) : '…'}</ThemedText>
            <ThemedText style={styles.body}>
              On-device OS model:{' '}
              {onDevice ? (onDevice.available ? `available (${onDevice.provider})` : 'not available') : '…'}
            </ThemedText>
            <ThemedText style={styles.body}>
              Active backend: {state?.backend ?? '…'} {state?.activeModelId ? `· ${state.activeModelId}` : ''}
            </ThemedText>
          </View>
          {onDevice?.available ? (
            <>
              <View style={styles.row}>
                <ThemedText style={[styles.body, styles.rowLabel]}>
                  Prefer downloaded GGUF over on-device intelligence
                </ThemedText>
                <Switch
                  accessibilityLabel="Prefer downloaded GGUF over on-device intelligence"
                  value={!!state?.preferDownloadedOverOnDevice}
                  onValueChange={onTogglePreferDownloaded}
                  trackColor={{ false: '#E8E8ED', true: '#C5E8DC' }}
                  thumbColor={state?.preferDownloadedOverOnDevice ? '#A7D7C5' : '#f4f3f4'}
                />
              </View>
              <Pressable
                accessibilityRole="button"
                disabled={busyModelId !== null}
                onPress={switchToOnDevice}
                style={[styles.secondaryButtonWide, busyModelId !== null && styles.disabled]}
              >
                <ThemedText style={styles.secondaryLabel}>Use on-device intelligence</ThemedText>
              </Pressable>
            </>
          ) : null}
        </View>

        <View style={styles.cardPanel}>
          <ThemedText style={styles.sectionLabel}>Models</ThemedText>
          {modelRows.map((model, index) => {
            const supported = ramBytes === null || ramBytes >= model.minRamBytes;
            const isActive = state?.activeModelId === model.id;
            const busy = busyModelId === model.id;
            const isLast = index === modelRows.length - 1;

            return (
              <View
                key={model.id}
                style={[styles.modelRow, !isLast && styles.modelRowBorder, !supported && styles.modelRowDisabled]}
              >
                <View style={styles.modelMeta}>
                  <ThemedText style={styles.modelName}>{model.name}</ThemedText>
                  <ThemedText style={styles.small}>
                    Min RAM: {formatGb(model.minRamBytes)} · ~{formatMb(model.approxFileBytes)}
                  </ThemedText>
                  {!supported ? <ThemedText style={styles.warn}>Not supported on this device.</ThemedText> : null}
                  {isActive ? <ThemedText style={styles.ok}>Selected on disk</ThemedText> : null}
                </View>

                <Pressable
                  accessibilityRole="button"
                  disabled={isActive ? busyModelId !== null : !supported || busy || busyModelId === 'delete'}
                  onPress={isActive ? onDeleteModel : () => onDownload(model)}
                  style={[
                    isActive ? styles.dangerButtonCompact : styles.primaryButton,
                    (isActive ? busyModelId !== null : !supported || busy || busyModelId === 'delete') &&
                      styles.disabled,
                  ]}
                >
                  {busy || (isActive && busyModelId === 'delete') ? (
                    <ActivityIndicator color="#1D1D1F" />
                  ) : (
                    <ThemedText style={styles.buttonLabel}>{isActive ? 'Delete model' : 'Download'}</ThemedText>
                  )}
                </Pressable>
              </View>
            );
          })}
        </View>

        <View style={styles.cardPanel}>
          <ThemedText style={styles.sectionLabel}>Help &amp; Feedback</ThemedText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Contact us"
            onPress={() => setSupportDialog('help')}
            style={styles.secondaryButtonWide}
          >
            <ThemedText style={styles.secondaryLabel}>Contact Us</ThemedText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send feedback"
            onPress={() => setSupportDialog('feedback')}
            style={styles.secondaryButtonWide}
          >
            <ThemedText style={styles.secondaryLabel}>Send Us Feedback</ThemedText>
          </Pressable>
        </View>

        {error ? (
          <View style={styles.errorWrap}>
            <ThemedText style={styles.error}>{error}</ThemedText>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
    {supportEmailDialog}
    </Fragment>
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
  container: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 32,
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
  },
  headerTitle: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
    color: '#1D1D1F',
  },
  headerRightSpacer: { minWidth: 56 },
  sectionLabel: {
    fontSize: 13,
    fontFamily: 'Inter-Bold',
    fontWeight: '700',
    color: '#1D1D1F',
    opacity: 0.72,
  },
  metaBlock: { gap: 8 },
  body: {
    fontSize: 15,
    lineHeight: 22,
    color: '#1D1D1F',
    fontFamily: 'Inter-Regular',
    opacity: 0.9,
  },
  rowLabel: { flex: 1, marginRight: 8 },
  cardPanel: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    gap: 14,
    shadowColor: '#BFC8C4',
    shadowOpacity: 0.26,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 5,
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
    paddingVertical: 12,
  },
  modelRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E8E8ED',
  },
  modelRowDisabled: {
    opacity: 0.45,
  },
  modelMeta: { flex: 1, gap: 4 },
  modelName: {
    fontSize: 16,
    fontFamily: 'Inter-Regular',
    fontWeight: '600',
    color: '#1D1D1F',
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
  errorWrap: {
    borderRadius: 12,
    backgroundColor: '#FDEEEE',
    paddingHorizontal: 12,
    paddingVertical: 9,
    alignSelf: 'stretch',
  },
  error: { color: '#1D1D1F', fontFamily: 'Inter-Regular', opacity: 0.9 },
  primaryButton: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: '#A7D7C5',
    minWidth: 110,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#D1D5D8',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  secondaryButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
   // borderWidth: StyleSheet.hairlineWidth,
    borderWidth: 1,
    borderColor: '#E8E8ED',
    backgroundColor: '#FFFFFF',
    alignSelf: 'flex-start',
  },
  secondaryButtonWide: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E8E8ED',
    backgroundColor: '#FFFFFF',
    alignSelf: 'stretch',
  },
  secondaryLabel: {
    color: '#1D1D1F',
    fontFamily: 'Inter-Regular',
    fontWeight: '600',
    fontSize: 14,
  },
  dangerButton: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: '#F28F8F',
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerButtonCompact: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: '#F28F8F',
    minWidth: 110,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonLabel: {
    color: '#1D1D1F',
    fontFamily: 'Inter-Regular',
    fontWeight: '600',
    fontSize: 14,
  },
  disabled: {
    opacity: 0.45,
  },
});
