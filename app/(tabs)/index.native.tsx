import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Keyboard,
  KeyboardAvoidingView,
  LayoutChangeEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ReviewOptionsSheet } from '@/components/ReviewOptionsSheet';
import { ThemedText } from '@/components/themed-text';
import { VoiceWaveform } from '@/components/voice/VoiceWaveform';
import { LLMService } from '@/services/llm/llmService';
import { createEntry, updateEntryType } from '@/services/storage/brainDumpPersistence';
import { cleanupSpeechToText, isSpeechToTextActive, startSpeechToText, stopSpeechToText } from '@/services/voice/speechToText';

export default function HomeScreen() {
  const NO_SPEECH_MESSAGE = 'No speech detected. Tap and try again.';
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [amplitude, setAmplitude] = useState(0);
  const [hasSpoken, setHasSpoken] = useState(false);
  const [reviewSheetVisible, setReviewSheetVisible] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const mainScrollRef = useRef<ScrollView | null>(null);
  const transcriptRef = useRef<ScrollView | null>(null);
  const latestPayloadRef = useRef('');
  const latestTranscriptRef = useRef('');
  const didSaveCurrentSessionRef = useRef(false);
  const noSpeechTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressNextSpeechErrorRef = useRef(false);
  const heardSpeechRef = useRef(false);
  const fly = useSharedValue(0);
  const flyVisible = useSharedValue(0);
  const flyFromX = useSharedValue(32);
  const flyFromY = useSharedValue(340);
  const flyToX = useSharedValue(168);
  const flyToY = useSharedValue(644);
  const micPulse = useSharedValue(1);
  const micRipple = useSharedValue(0);
  const micGlow = useSharedValue(0.25);

  useEffect(
    () => () => {
      if (noSpeechTimeoutRef.current) {
        clearTimeout(noSpeechTimeoutRef.current);
        noSpeechTimeoutRef.current = null;
      }
      cleanupSpeechToText();
    },
    []
  );

  const classifyEntry = useCallback(async (entryId: number, text: string) => {
    try {
      const reply = await LLMService.chat([
        {
          role: 'system',
          content:
            'You are an intelligent task classification system inside a “Brain Dump” productivity app.\n' +
              '\n' +
              'Your job is to analyze a raw user input and convert it into structured actionable data.\n' +
              'INPUT:\n' +
              '\n' +
              'A single text entry from a user’s brain dump.\n' +
              '\n' +
              'OUTPUT (STRICT JSON):\n' +
              '\n' +
              'Return ONLY valid JSON in this format: \n' +
              '\n' +
              '{\n' +
              '"type": "task" | "idea" | "thought" | "reminder"| "unknown"' +
              '"title": "short clean version of the input,"' +
              '"original": "exact user input",\n' +
              '"actionable": true | false,\n' +
              '"suggestedActions": ["complete", "schedule", "delete", "elaborate"],\n' +
              '"priority": "low" | "medium" | "high",\n' +
              '"dueSuggestion": "none or inferred time like \'today\', \'tomorrow\', \'this week\'",\n' +
              '"tags": ["work", "personal", "health", "creative", "errands"]\n' +
              '}\n' +
              '\n' +
              'RULES:\n' +
              'Do NOT include explanations\n' +
              'Do NOT add markdown\n' +
              'Keep title under 8 words\n' +
              'If input is not actionable, set "actionable": false\n' +
              'Be conservative with priority (default low unless urgent keywords exist)\n' +
              'Infer tags only if strongly implied\n' +
              'If unsure, choose "thought"\n' +
              'EXAMPLES:\n' +
              '\n' +
              'Input: "buy milk and call mom"\n' +
              'Output:\n' +
              '{\n' +
              '"type": "task",\n' +
              '"title": "buy milk and call mom",\n' +
              '"original": "buy milk and call mom",\n' +
              '"actionable": true,\n' +
              '"suggestedActions": ["complete", "schedule", "delete", "elaborate"],\n' +
              '"priority": "medium",\n' +
              '"dueSuggestion": "today",\n' +
              '"tags": ["errands", "personal"]\n' +
              '}\n' +
              '\n' +
              'Input: "I feel like I’m not doing enough"\n' +
              'Output:\n' +
              '{\n' +
              '"type": "thought",\n' +
              '"title": "feeling not productive enough",\n' +
              '"original": "I feel like I’m not doing enough",\n' +
              '"actionable": false,\n' +
              '"suggestedActions": ["delete", "elaborate"],\n' +
              '"priority": "low",\n' +
              '"dueSuggestion": "none",\n' +
              '"tags": ["personal"]\n' +
              '}'
              //+ 'Classify this text as exactly one of: task, reminder or thought. Return one lowercase word only.',
        },
        { role: 'user', content: text },
      ]);
      console.log("reply@@@ ", JSON.parse(reply.toString()).type);
      const normalized = String(JSON.parse(reply.toString()).type ?? '')
        .toLowerCase()
        .trim();
      const detectedType = normalized.includes('task')
        ? 'task'
        : normalized.includes('reminder')
          ? 'reminder'
          : normalized.includes('idea')
            ? 'idea'
            : normalized.includes('thought')
              ? 'thought'
              : 'unknown';
      await updateEntryType(entryId, detectedType);
    } catch {
      await updateEntryType(entryId, 'unknown');
    }
  }, []);

  const triggerLandingFeedback = useCallback(() => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, []);

  const submitDump = useCallback(async (text: string, source: 'text' | 'voice') => {
    const trimmed = query.trim();
    const payload = (source === 'voice' ? text : trimmed).trim();
    if (!payload) return;

    setBusy(true);
    setError(null);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    latestPayloadRef.current = payload;
    flyVisible.value = 1;
    fly.value = 0;
    fly.value = withTiming(1, {
      duration: 620,
      easing: Easing.out(Easing.cubic),
    }, (finished) => {
      if (finished) {
        runOnJS(triggerLandingFeedback)();
        flyVisible.value = 0;
        fly.value = 0;
      }
    });

    try {
      const entryId = await createEntry({
        content: payload,
        source,
        transcriptRaw: source === 'voice' ? text : null,
      });
      setQuery('');
      setLiveTranscript('');
      void classifyEntry(entryId, payload);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(message);
    } finally {
      setBusy(false);
    }
  }, [classifyEntry, fly, flyVisible, query, triggerLandingFeedback]);

  useEffect(() => {
    latestTranscriptRef.current = liveTranscript;
  }, [liveTranscript]);

  useEffect(() => {
    if (recording) {
      micPulse.value = withRepeat(
        withSequence(
          withTiming(1.08, { duration: 900, easing: Easing.inOut(Easing.quad) }),
          withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) })
        ),
        -1,
        false
      );
      micRipple.value = withRepeat(withTiming(1, { duration: 1300, easing: Easing.out(Easing.cubic) }), -1, false);
      micGlow.value = withTiming(0.62, { duration: 200 });
      return;
    }
    cancelAnimation(micPulse);
    cancelAnimation(micRipple);
    micPulse.value = withRepeat(
      withSequence(
        withTiming(1.04, { duration: 1200, easing: Easing.inOut(Easing.quad) }),
        withTiming(1, { duration: 1200, easing: Easing.inOut(Easing.quad) })
      ),
      -1,
      false
    );
    micRipple.value = 0;
    micGlow.value = withTiming(0.35, { duration: 240 });
  }, [micGlow, micPulse, micRipple, recording]);

  const finalizeVoiceDump = useCallback(async () => {
    if (didSaveCurrentSessionRef.current) return;
    const finalText = latestTranscriptRef.current.trim();
    if (!finalText) return;
    didSaveCurrentSessionRef.current = true;
    await submitDump(finalText, 'voice');
  }, [submitDump]);

  const transcriptLines = useMemo(() => liveTranscript.split(/[.!?]/).map((s) => s.trim()).filter(Boolean), [liveTranscript]);

  const toggleRecording = useCallback(async () => {
    setError(null);
    if (isSpeechToTextActive()) {
      await stopSpeechToText();
      setRecording(false);
      setAmplitude(0);
      setHasSpoken(false);
      suppressNextSpeechErrorRef.current = false;
      if (noSpeechTimeoutRef.current) {
        clearTimeout(noSpeechTimeoutRef.current);
        noSpeechTimeoutRef.current = null;
      }
      await finalizeVoiceDump();
      return;
    }
    setLiveTranscript('');
    latestTranscriptRef.current = '';
    didSaveCurrentSessionRef.current = false;
    heardSpeechRef.current = false;
    setAmplitude(0.08);
    setHasSpoken(false);
    if (noSpeechTimeoutRef.current) {
      clearTimeout(noSpeechTimeoutRef.current);
    }
    noSpeechTimeoutRef.current = setTimeout(() => {
      if (!heardSpeechRef.current && isSpeechToTextActive()) {
        setError(NO_SPEECH_MESSAGE);
        suppressNextSpeechErrorRef.current = true;
        setRecording(false);
        void stopSpeechToText();
      }
    }, 3500);
    setRecording(true);
    try {
      await startSpeechToText({
        onPartial: (text) => {
          heardSpeechRef.current = true;
          setHasSpoken(true);
          if (noSpeechTimeoutRef.current) {
            clearTimeout(noSpeechTimeoutRef.current);
            noSpeechTimeoutRef.current = null;
          }
          // Some devices provide sparse volume callbacks; keep waveform responsive from speech activity too.
          setAmplitude((prev) => Math.max(prev * 0.65, Math.min(0.95, 0.34 + text.length * 0.006)));
          setLiveTranscript(text);
          transcriptRef.current?.scrollToEnd({ animated: true });
        },
        onFinal: (text) => {
          heardSpeechRef.current = true;
          setHasSpoken(true);
          if (noSpeechTimeoutRef.current) {
            clearTimeout(noSpeechTimeoutRef.current);
            noSpeechTimeoutRef.current = null;
          }
          setAmplitude((prev) => Math.max(prev * 0.6, Math.min(1, 0.46 + text.length * 0.005)));
          setLiveTranscript(text);
          transcriptRef.current?.scrollToEnd({ animated: true });
        },
        onVolume: (value) => {
          setAmplitude((prev) => prev * 0.35 + value * 0.65);
          if (value > 0.18) {
            heardSpeechRef.current = true;
            setHasSpoken(true);
            if (noSpeechTimeoutRef.current) {
              clearTimeout(noSpeechTimeoutRef.current);
              noSpeechTimeoutRef.current = null;
            }
          }
        },
        onError: (message) => {
          if (noSpeechTimeoutRef.current) {
            clearTimeout(noSpeechTimeoutRef.current);
            noSpeechTimeoutRef.current = null;
          }
          if (suppressNextSpeechErrorRef.current) {
            suppressNextSpeechErrorRef.current = false;
            return;
          }
          setAmplitude(0);
          setHasSpoken(false);
          const normalized = /no speech/i.test(message) ? NO_SPEECH_MESSAGE : message;
          setError(normalized);
          setRecording(false);
        },
        onEnd: () => {
          if (noSpeechTimeoutRef.current) {
            clearTimeout(noSpeechTimeoutRef.current);
            noSpeechTimeoutRef.current = null;
          }
          setAmplitude(0);
          setHasSpoken(false);
          setRecording(false);
          void finalizeVoiceDump();
        },
      });
    } catch (e) {
      setAmplitude(0);
      setHasSpoken(false);
      setRecording(false);
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [NO_SPEECH_MESSAGE, finalizeVoiceDump]);

  const flyDotStyle = useAnimatedStyle(() => ({
    opacity: flyVisible.value ? 0.95 : 0,
    left: flyFromX.value,
    top: flyFromY.value,
    transform: [
      { translateX: interpolate(fly.value, [0, 1], [0, flyToX.value - flyFromX.value]) },
      { translateY: interpolate(fly.value, [0, 1], [0, flyToY.value - flyFromY.value]) },
      { scale: interpolate(fly.value, [0, 1], [1, 0.2]) },
    ],
  }));

  const onSubmitAreaLayout = useCallback((event: LayoutChangeEvent) => {
    const { x, y, width, height } = event.nativeEvent.layout;
    flyFromX.value = x + width / 2 - 12;
    flyFromY.value = y + height / 2 - 12;
  }, [flyFromX, flyFromY]);

  const onFolderLayout = useCallback((event: LayoutChangeEvent) => {
    const { x, y, width, height } = event.nativeEvent.layout;
    // Align to icon center (icon starts after left padding, before optional label).
    const iconCenterX = x + 16 + 13;
    flyToX.value = iconCenterX - 12;
    flyToY.value = y + height / 2 - 12;
  }, [flyToX, flyToY]);

  const micWrapStyle = useAnimatedStyle(() => ({
    transform: [{ scale: recording ? withTiming(1.05, { duration: 180 }) : micPulse.value }],
    shadowOpacity: interpolate(micGlow.value, [0.2, 0.65], [0.14, 0.34]),
    shadowRadius: interpolate(micGlow.value, [0.2, 0.65], [16, 30]),
  }));

  const micGlowStyle = useAnimatedStyle(() => ({
    opacity: micGlow.value,
    transform: [{ scale: interpolate(micGlow.value, [0.25, 0.62], [1, 1.16]) }],
  }));

  const micRippleStyle = useAnimatedStyle(() => ({
    opacity: recording ? 0.26 - micRipple.value * 0.22 : 0,
    transform: [{ scale: 1 + micRipple.value * 0.45 }],
  }));

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.keyboardAvoid}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={insets.top}
      >
        <Animated.View pointerEvents="none" style={[styles.flyDot, flyDotStyle]}>
          <MaterialIcons name="folder" size={18} color="#ffffff" />
        </Animated.View>
        <ScrollView
          ref={mainScrollRef}
          contentInsetAdjustmentBehavior="always"
          keyboardShouldPersistTaps="handled"
          style={styles.scroll}
          contentContainerStyle={[styles.padding, { paddingBottom: Math.max(32, insets.bottom + 24) }]}
        >
        <View style={styles.headerRow}>
          <Image source={require('@/assets/images/logo.png')} style={styles.headerLogo} resizeMode="contain" />
          <Pressable onLayout={onFolderLayout} onPress={() => setReviewSheetVisible(true)} style={styles.folderButton}>
            <MaterialIcons name="folder" size={26} color="#ffffff" />
          </Pressable>
        </View>
        <ThemedText style={styles.pageHeader}>What&apos;s on your mind?</ThemedText>
        <ThemedText style={styles.pageSubtext}>Dump everything here...</ThemedText>

        <View style={styles.micCenterWrap}>
          <View style={styles.micVisualStack}>
            <Animated.View style={[styles.micGlowHalo, micGlowStyle]} />
            <Animated.View style={[styles.micRipple, micRippleStyle]} />
            <Animated.View style={[styles.micButtonShadowWrap, micWrapStyle]}>
              <Pressable accessibilityRole="button" onPress={toggleRecording} style={[styles.micCircle, recording && styles.micCircleActive]}>
                <MaterialIcons name="mic" size={52} color="#ffffff" />
              </Pressable>
            </Animated.View>
          </View>
          <ThemedText style={styles.micSubtext}>{recording ? 'Listening...' : 'Tap to speak'}</ThemedText>
        </View>

        {recording && hasSpoken ? (
          <View style={styles.voiceFeedbackBlock}>
            <VoiceWaveform active={recording} amplitude={amplitude} />
            {transcriptLines.length > 0 ? (
              <ScrollView ref={transcriptRef} style={styles.transcriptBox} contentContainerStyle={styles.transcriptContent}>
                {transcriptLines.map((line, idx) => (
                  <ThemedText key={`${line}-${idx}`} style={[styles.transcriptLine, idx < transcriptLines.length - 2 && styles.oldTranscript]}>
                    {line}
                  </ThemedText>
                ))}
              </ScrollView>
            ) : null}
          </View>
        ) : null}

        <View style={styles.dividerRow}>
          <View style={styles.dividerLine} />
          <ThemedText style={styles.dividerText}>or</ThemedText>
          <View style={styles.dividerLine} />
        </View>

        <Animated.View onLayout={onSubmitAreaLayout} style={styles.floatInputWrap}>
          <TextInput
            multiline
            value={query}
            onChangeText={setQuery}
            onFocus={() => mainScrollRef.current?.scrollToEnd({ animated: true })}
            placeholder="Type your thoughts..."
            placeholderTextColor="#E8E8ED"
            style={styles.input}
          />
          <View style={styles.inputActions}>
            {query.trim().length > 0 ? (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => {
                  Keyboard.dismiss();
                  void submitDump(query, 'text');
                }}
                style={[styles.button, busy && styles.disabled]}
              >
                <ThemedText type="defaultSemiBold" style={styles.buttonLabel}>
                  Dump
                </ThemedText>
              </Pressable>
            ) : null}
          </View>
        </Animated.View>

        {error ? (
          <View style={styles.errorWrap}>
            <ThemedText style={styles.error}>{error}</ThemedText>
          </View>
        ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
      <ReviewOptionsSheet
        visible={reviewSheetVisible}
        onClose={() => setReviewSheetVisible(false)}
        onStartReview={() => router.push('/review' as never)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7FAF9' },
  keyboardAvoid: { flex: 1 },
  scroll: { flex: 1 },
  padding: {
    padding: 20,
    gap: 12,
  },
  body: { opacity: 0.84 },
  pageHeader: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '500',
    fontFamily: 'Inter-Bold',
    color: '#1D1D1F',
    textAlign: 'center',
  },
  pageSubtext: {
    opacity: 0.84,
    textAlign: 'center',
    fontSize: 16,
    fontFamily: 'Inter-Regular',
    color: '#1D1D1F',
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerLogo: {
    width: 70,
    height: 70,
  },
  floatInputWrap: {
    borderRadius: 20,
    padding: 14,
    gap: 12,
    shadowColor: '#2d4e44',
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  input: {
    minHeight: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E8E8ED',
    backgroundColor: '#ffffff',
    textAlignVertical: 'top',
    fontSize: 18,
    lineHeight: 26,
    fontFamily: 'Inter-Regular',
    color: '#1D1D1F',
  },
  inputActions: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  button: {
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 999,
    backgroundColor: '#A7D7C5',
    alignSelf: 'center',
    minWidth: 110,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonLabel: { color: '#1D1D1F', fontFamily: 'Inter-Regular' },
  disabled: { opacity: 0.45 },
  micCenterWrap: {
    marginTop: 4,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 164,
  },
  micVisualStack: {
    width: 150,
    height: 150,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micGlowHalo: {
    position: 'absolute',
    width: 152,
    height: 152,
    borderRadius: 999,
    backgroundColor: 'rgba(167, 215, 197, 0.38)',
  },
  micRipple: {
    position: 'absolute',
    width: 144,
    height: 144,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: '#A7D7C5',
  },
  micButtonShadowWrap: {
    borderRadius: 999,
    shadowColor: '#A7D7C5',
    shadowOffset: { width: 0, height: 8 },
  },
  micCircle: {
    width: 100,
    height: 100,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#A7D7C5',
  },
  micCircleActive: {
    backgroundColor: '#95CBB8',
  },
  micSubtext: {
    marginTop: 15,
    opacity: 0.72,
    fontWeight: '600',
    fontFamily: 'Inter-Regular',
    color: '#1D1D1F',
  },
  errorWrap: {
    width: '100%',
    borderRadius: 12,
    backgroundColor: '#FDEEEE',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  error: {
    color: '#1D1D1F',
    fontSize: 14,
    lineHeight: 20,
    flexShrink: 1,
  },
  voiceFeedbackBlock: {
    gap: 2,
    marginTop: -8,
  },
  transcriptBox: {
    maxHeight: 130,
    borderRadius: 16,
  },
  transcriptContent: {
    padding: 12,
    gap: 6,
    alignItems: 'center',
  },
  transcriptHint: { opacity: 0.55, fontStyle: 'italic', textAlign: 'center' },
  transcriptLine: { fontSize: 14, lineHeight: 20, textAlign: 'center', fontFamily: 'Inter-Regular', color: '#1D1D1F' },
  oldTranscript: { opacity: 0.48 },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 4,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#E8E8ED',
  },
  dividerText: {
    opacity: 0.6,
    fontSize: 14,
    fontWeight: '600',
    fontFamily: 'Inter-Light',
    color: '#1D1D1F',
  },
  pending: { fontSize: 13, opacity: 0.7, fontStyle: 'italic' },
  folderButton: {
    width: 56,
    height: 56,
    borderRadius: 999,
    paddingHorizontal: 0,
    paddingVertical: 0,
    backgroundColor: '#A7D7C5',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#2d4e44',
    shadowOpacity: 0.15,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  flyDot: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderRadius: 999,
    backgroundColor: '#A7D7C5',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
});
