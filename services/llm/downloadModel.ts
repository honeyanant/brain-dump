import * as FileSystem from 'expo-file-system/legacy';

import type { ModelEntry } from '@/constants/models';

import { ensureModelsDirectory, getModelFileUri } from '@/services/llm/modelPaths';

/** Reject tiny files (common when a CDN returns HTML/JSON instead of GGUF). */
export const MIN_GGUF_BYTES = 32 * 1024 * 1024;

const DOWNLOAD_HEADERS: Record<string, string> = {
  Accept: 'application/octet-stream,*/*;q=0.9',
  'User-Agent': 'brain-dump/1.0 (Expo; local GGUF download)',
};

export type DownloadProgress = {
  bytesWritten: number;
  bytesExpected: number;
  ratio: number;
};

export async function fileExists(uri: string): Promise<boolean> {
  const info = await FileSystem.getInfoAsync(uri);
  return info.exists;
}

export async function assertLocalGgufLooksValid(uri: string): Promise<void> {
  const info = await FileSystem.getInfoAsync(uri);
  if (!info.exists) {
    throw new Error(
      'Model file is missing. Open Settings and download the model again.'
    );
  }
  if (info.isDirectory || info.size < MIN_GGUF_BYTES) {
    throw new Error(
      `Model file is too small (${info.size} bytes) or not a file — not a valid GGUF. Delete it in Settings and download again.`
    );
  }
}

export async function deleteLocalModelFile(modelId: string): Promise<void> {
  const uri = getModelFileUri(modelId);
  const info = await FileSystem.getInfoAsync(uri);
  if (info.exists) {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  }
}

export async function downloadGguf(
  model: ModelEntry,
  onProgress: (p: DownloadProgress) => void
): Promise<string> {
  await ensureModelsDirectory();
  const destination = getModelFileUri(model.id);

  const existing = await FileSystem.getInfoAsync(destination);
  if (existing.exists && existing.size && existing.size >= MIN_GGUF_BYTES) {
    onProgress({
      bytesWritten: existing.size,
      bytesExpected: existing.size,
      ratio: 1,
    });
    return destination;
  }

  if (existing.exists) {
    await FileSystem.deleteAsync(destination, { idempotent: true });
  }

  const download = FileSystem.createDownloadResumable(
    model.downloadUrl,
    destination,
    { headers: DOWNLOAD_HEADERS },
    (event) => {
      const bytesExpected = event.totalBytesExpectedToWrite;
      const bytesWritten = event.totalBytesWritten;
      const ratio =
        bytesExpected > 0 ? Math.min(1, bytesWritten / bytesExpected) : bytesWritten > 0 ? 0.01 : 0;
      onProgress({ bytesWritten, bytesExpected, ratio });
    }
  );

  const result = await download.downloadAsync();
  if (!result?.uri) {
    throw new Error('Download failed (no URI).');
  }

  if (result.status < 200 || result.status >= 300) {
    await FileSystem.deleteAsync(result.uri, { idempotent: true }).catch(() => {});
    throw new Error(`Model download failed with HTTP ${result.status}. Try again from Settings.`);
  }

  const info = await FileSystem.getInfoAsync(result.uri);
  const size = info.exists ? info.size : 0;
  if (size < MIN_GGUF_BYTES) {
    await FileSystem.deleteAsync(result.uri, { idempotent: true }).catch(() => {});
    throw new Error(
      `Downloaded file is too small (${size} bytes) to be a valid GGUF. The server may have returned an error page — delete and re-download from Settings.`
    );
  }
  onProgress({
    bytesWritten: size,
    bytesExpected: size,
    ratio: 1,
  });

  return result.uri;
}
