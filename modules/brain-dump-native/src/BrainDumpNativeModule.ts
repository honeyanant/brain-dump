import { NativeModule, requireNativeModule } from 'expo';

import type { BrainDumpNativeModuleEvents, OnDeviceLLMStatus } from './BrainDumpNative.types';

export type { OnDeviceLLMStatus };

declare class BrainDumpNativeModuleClass extends NativeModule<BrainDumpNativeModuleEvents> {
  PI: number;
  hello(): string;
  setValueAsync(value: string): Promise<void>;
  getTotalMemoryBytes(): Promise<number>;
  getOnDeviceLLMStatus(): Promise<OnDeviceLLMStatus>;
  generateOnDevice(prompt: string): Promise<{ text: string }>;
}

export default requireNativeModule<BrainDumpNativeModuleClass>('BrainDumpNative');
