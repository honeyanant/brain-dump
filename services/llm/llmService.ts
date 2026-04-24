import BrainDumpNative from 'brain-dump-native';
import * as Device from 'expo-device';
import type { LlamaContext } from 'llama.rn';
import { Platform } from 'react-native';

import { loadLlmState } from '@/services/storage/appPrefs';

import { assertLocalGgufLooksValid, fileExists } from '@/services/llm/downloadModel';
import { getModelFileUri } from '@/services/llm/modelPaths';
import type { ChatMessage, LlmBackend } from '@/services/llm/types';

const STOP_WORDS = [
  '</s>',
  '<|end|>',
  '<|eot_id|>',
  '<|end_of_text|>',
  '<|im_end|>',
  '<|EOT|>',
  '<|END_OF_TURN_TOKEN|>',
  '<|end_of_turn|>',
  '<|endoftext|>',
];


let llamaModule: typeof import('llama.rn') | null = null;

let llamaContext: LlamaContext | null = null;
let loadedModelFileUri: string | null = null;

async function getLlama(): Promise<typeof import('llama.rn')> {
  if (Platform.OS === 'web') {
    throw new Error('Local GGUF inference is not supported on web.');
  }
  if (!llamaModule) {
    llamaModule = await import('llama.rn');
  }
  return llamaModule;
}

function toFileUrl(modelFileUri: string): string {
  if (modelFileUri.startsWith('file://')) {
    return modelFileUri;
  }
  return `file://${modelFileUri}`;
}

export async function releaseLocalLlama(): Promise<void> {
  if (llamaContext) {
    try {
      await llamaContext.release();
    } catch {
      // Ignore release errors during teardown.
    }
  }
  llamaContext = null;
  loadedModelFileUri = null;
}

function buildInitAttempts(): Array<{ n_gpu_layers: number; n_ctx: number }> {
  const attempts: Array<{ n_gpu_layers: number; n_ctx: number }> = [];
  // Simulators/emulators often cannot use Metal / GPU paths; loading with high n_gpu_layers fails there.
  const canTryIosGpu = Platform.OS === 'ios' && Device.isDevice;
  if (canTryIosGpu) {
    attempts.push({ n_gpu_layers: 99, n_ctx: 2048 });
  }
  attempts.push({ n_gpu_layers: 0, n_ctx: 2048 });
  attempts.push({ n_gpu_layers: 0, n_ctx: 1024 });
  attempts.push({ n_gpu_layers: 0, n_ctx: 512 });
  return attempts;
}

async function ensureLocalLlamaLoaded(modelId: string): Promise<void> {
  const uri = getModelFileUri(modelId);
  if (!(await fileExists(uri))) {
    throw new Error(`Model file is missing for ${modelId}. Download it from Settings.`);
  }
  await assertLocalGgufLooksValid(uri);

  const fileUrl = toFileUrl(uri);
  if (llamaContext && loadedModelFileUri === fileUrl) {
    return;
  }

  await releaseLocalLlama();

  const { initLlama } = await getLlama();
  const attempts = buildInitAttempts();
  let lastErr: unknown;

  for (const trial of attempts) {
    try {
      llamaContext = await initLlama({
        model: fileUrl,
        use_mlock: false,
        n_gpu_layers: trial.n_gpu_layers,
        n_ctx: trial.n_ctx,
      });
      loadedModelFileUri = fileUrl;
      return;
    } catch (e) {
      lastErr = e;
    }
  }

  const hint = lastErr instanceof Error ? lastErr.message : String(lastErr);
  throw new Error(
    `Failed to load the GGUF model after ${attempts.length} attempts. ${hint}\nDelete the model in Settings and re-download if the file may be corrupt or an HTML error page was saved instead of GGUF.`
  );
}

function flattenForOnDevicePrompt(messages: ChatMessage[]): string {
  const system = messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content.trim())
    .join('\n');
  const nonSystem = messages.filter((m) => m.role !== 'system');
  const tail = nonSystem.map((m) => `${m.role.toUpperCase()}: ${m.content}`).join('\n\n');
  if (system) {
    return `SYSTEM RULES:\n${system}\n\n${tail}`;
  }
  return tail;
}

export async function activeBackend(): Promise<LlmBackend | null> {
  const state = await loadLlmState();
  return state.backend;
}

export const LLMService = {
  /**
   * Sends a chat-style prompt to whichever backend the user configured.
   */
  async chat(messages: ChatMessage[]): Promise<string> {
    if (Platform.OS === 'web') {
      throw new Error('brain-dump LLM features require iOS/Android builds (not Expo Web).');
    }

    const state = await loadLlmState();
    if (!state.onboardingComplete || !state.backend) {
      throw new Error('LLM is not ready yet. Finish onboarding first.');
    }

    const shouldUseLocalGguf =
      state.backend === 'local' ||
      (state.backend === 'on-device' && state.preferDownloadedOverOnDevice && !!state.activeModelId);

    if (!shouldUseLocalGguf) {
      if (state.backend !== 'on-device') {
        throw new Error('No on-device backend configured.');
      }

      const prompt = flattenForOnDevicePrompt(messages);
      const result = await BrainDumpNative.generateOnDevice(prompt);
      return result.text;
    }

    if (!state.activeModelId) {
      throw new Error('No local model is selected. Download a model in Settings.');
    }

    await ensureLocalLlamaLoaded(state.activeModelId);
    if (!llamaContext) {
      throw new Error('Failed to initialize local model context.');
    }

    const completion = await llamaContext.completion(
      {
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
        n_predict: 512,
        temperature: 0.7,
        stop: STOP_WORDS,
      },
      () => {}
    );

    return completion.text?.trim() ?? '';
  },

  async resetLocalModelRuntime(): Promise<void> {
    await releaseLocalLlama();
  },
};
