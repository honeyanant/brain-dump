export type ModelEntry = {
  id: string;
  name: string;
  /** Direct GGUF download URL (Hugging Face resolve). */
  downloadUrl: string;
  /** Minimum device RAM we enforce for allowing this tier (bytes). */
  minRamBytes: number;
  /** Rough file size for progress UI (bytes). */
  approxFileBytes: number;
  /** Lower is smaller / default-first. */
  tier: number;
};

/** Tier ordering: lowest first; first-run picks lowest tier that fits `minRamBytes`. */
export const MODEL_CATALOG: ModelEntry[] = [
  {
    id: 'qwen2-0.5b-q4',
    name: 'Qwen2 0.5B Instruct (Q4_K_M)',
    downloadUrl:
       'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf',
    minRamBytes: 2 * 1024 * 1024 * 1024,
    approxFileBytes: 400 * 1024 * 1024,
    tier: 1,
  },
  {
    id: 'qwen2-1.5b-q4',
    name: 'Qwen2 1.5B Instruct (Q4_K_M)',
    downloadUrl:
      'https://huggingface.co/Qwen/Qwen2-1.5B-Instruct-GGUF/resolve/main/qwen2-1.5b-instruct-q4_k_m.gguf',
    minRamBytes: 6 * 1024 * 1024 * 1024,
    approxFileBytes: 950 * 1024 * 1024,
    tier: 2,
  },
  {
    id: 'qwen2.5-3b-q4',
    name: 'Qwen2.5 3B Instruct (Q4_K_M)',
    downloadUrl:
      'https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF/resolve/main/qwen2.5-3b-instruct-q4_k_m.gguf',
    minRamBytes: 8 * 1024 * 1024 * 1024,
    approxFileBytes: 2 * 1024 * 1024 * 1024,
    tier: 3,
  },
];

export function getDefaultModelForRam(totalRamBytes: number): ModelEntry | null {
  const sorted = [...MODEL_CATALOG].sort((a, b) => a.tier - b.tier);
  for (const model of sorted) {
    if (totalRamBytes >= model.minRamBytes) {
      return model;
    }
  }
  return sorted[0] ?? null;
}

export function getModelById(id: string): ModelEntry | undefined {
  return MODEL_CATALOG.find((m) => m.id === id);
}
