import * as FileSystem from 'expo-file-system/legacy';

export function getModelsDirectory(): string {
  const base = FileSystem.documentDirectory;
  if (!base) {
    throw new Error('documentDirectory is unavailable.');
  }
  return `${base}models/`;
}

export function getModelFileUri(modelId: string): string {
  return `${getModelsDirectory()}${modelId}.gguf`;
}

export async function ensureModelsDirectory(): Promise<void> {
  const dir = getModelsDirectory();
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
}
