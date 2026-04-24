import BrainDumpNative from 'brain-dump-native';
import * as Device from 'expo-device';
import { Platform } from 'react-native';

/** Practical minimum we enforce for a usable on-device experience (per product note). */
export const MIN_RECOMMENDED_RAM_BYTES = 2 * 1024 * 1024 * 1024;

export async function getTotalMemoryBytes(): Promise<number> {
  if (Platform.OS === 'web') {
    return MIN_RECOMMENDED_RAM_BYTES;
  }

  try {
    const nativeBytes = await BrainDumpNative.getTotalMemoryBytes();
    if (typeof nativeBytes === 'number' && nativeBytes > 0) {
      return nativeBytes;
    }
  } catch {
    // Fall through to expo-device.
  }

  return Device.totalMemory ?? 0;
}

export function isRamBelowRecommended(totalRamBytes: number): boolean {
  return totalRamBytes > 0 && totalRamBytes < MIN_RECOMMENDED_RAM_BYTES;
}
