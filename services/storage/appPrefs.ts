import AsyncStorage from '@react-native-async-storage/async-storage';

import type { LlmBackend } from '@/services/llm/types';

const STORAGE_KEY = '@brain-dump/llm-state-v1';

export type PersistedLlmState = {
  onboardingComplete: boolean;
  backend: LlmBackend | null;
  activeModelId: string | null;
  /** When true, use downloaded GGUF even if on-device LLM is available. */
  preferDownloadedOverOnDevice: boolean;
  reviewReminderHour: number | null;
  reviewReminderMinute: number | null;
};

const defaultState: PersistedLlmState = {
  onboardingComplete: false,
  backend: null,
  activeModelId: null,
  preferDownloadedOverOnDevice: false,
  reviewReminderHour: null,
  reviewReminderMinute: null,
};

export async function loadLlmState(): Promise<PersistedLlmState> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...defaultState };
    const parsed = JSON.parse(raw) as Partial<PersistedLlmState>;
    return { ...defaultState, ...parsed };
  } catch {
    return { ...defaultState };
  }
}

export async function saveLlmState(next: PersistedLlmState): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}

export async function updateLlmState(partial: Partial<PersistedLlmState>): Promise<PersistedLlmState> {
  const current = await loadLlmState();
  const merged = { ...current, ...partial };
  await saveLlmState(merged);
  return merged;
}
