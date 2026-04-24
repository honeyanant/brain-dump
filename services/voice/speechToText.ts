import { ExpoSpeechRecognitionModule, type ExpoSpeechRecognitionResultEvent } from 'expo-speech-recognition';

type SpeechCallbacks = {
  onPartial: (text: string) => void;
  onFinal: (text: string) => void;
  onVolume: (value: number) => void;
  onError: (message: string) => void;
  onEnd: () => void;
};

let active = false;
let partialTranscript = '';
let finalTranscript = '';
let silenceTimer: ReturnType<typeof setTimeout> | null = null;
const subscriptions: Array<{ remove: () => void }> = [];

function normalizeVolume(raw: number): number {
  if (Number.isNaN(raw)) return 0;
  // Some platforms already emit 0..1, others emit dB-like values.
  if (raw >= 0 && raw <= 1) return raw;
  return Math.max(0, Math.min(1, (raw + 2) / 12));
}

function clearSilenceTimer() {
  if (silenceTimer) {
    clearTimeout(silenceTimer);
    silenceTimer = null;
  }
}

function resetSilenceTimer(onTimeout: () => void) {
  clearSilenceTimer();
  silenceTimer = setTimeout(onTimeout, 2300);
}

export async function startSpeechToText(callbacks: SpeechCallbacks): Promise<void> {
  if (active) return;
  const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Microphone and speech permissions are required.');
  }

  partialTranscript = '';
  finalTranscript = '';
  active = true;

  subscriptions.push(
    ExpoSpeechRecognitionModule.addListener('result', (event: ExpoSpeechRecognitionResultEvent) => {
      const text = event.results[0]?.transcript?.trim() ?? '';
      if (!text) return;
      if (event.isFinal) {
        finalTranscript = [finalTranscript, text].filter(Boolean).join(' ').trim();
        partialTranscript = '';
        callbacks.onFinal(finalTranscript);
      } else {
        partialTranscript = text;
        callbacks.onPartial([finalTranscript, partialTranscript].filter(Boolean).join(' ').trim());
      }
      resetSilenceTimer(() => {
        void stopSpeechToText();
      });
    }),
    ExpoSpeechRecognitionModule.addListener('volumechange', (event: { value: number }) => {
      callbacks.onVolume(normalizeVolume(event.value));
      resetSilenceTimer(() => {
        void stopSpeechToText();
      });
    }),
    ExpoSpeechRecognitionModule.addListener('error', (event: { message: string }) => {
      callbacks.onError(event.message);
    }),
    ExpoSpeechRecognitionModule.addListener('end', () => {
      active = false;
      clearSilenceTimer();
      callbacks.onEnd();
    })
  );

  ExpoSpeechRecognitionModule.start({
    lang: 'en-US',
    interimResults: true,
    continuous: true,
    maxAlternatives: 1,
    addsPunctuation: true,
  });
}

export async function stopSpeechToText(): Promise<void> {
  if (!active) return;
  clearSilenceTimer();
  ExpoSpeechRecognitionModule.stop();
}

export function cleanupSpeechToText(): void {
  active = false;
  clearSilenceTimer();
  subscriptions.splice(0).forEach((s) => s.remove());
}

export function isSpeechToTextActive(): boolean {
  return active;
}
