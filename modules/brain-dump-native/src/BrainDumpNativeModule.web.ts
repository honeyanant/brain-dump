import { registerWebModule, NativeModule } from 'expo';

import type { ChangeEventPayload, OnDeviceLLMStatus } from './BrainDumpNative.types';

type BrainDumpNativeModuleEvents = {
  onChange: (params: ChangeEventPayload) => void;
};

class BrainDumpNativeModule extends NativeModule<BrainDumpNativeModuleEvents> {
  PI = Math.PI;

  async setValueAsync(value: string): Promise<void> {
    this.emit('onChange', { value });
  }

  hello() {
    return 'Hello world! 👋';
  }

  async getTotalMemoryBytes(): Promise<number> {
    return 8 * 1024 * 1024 * 1024;
  }

  async getOnDeviceLLMStatus(): Promise<OnDeviceLLMStatus> {
    return { available: false, provider: 'none' };
  }

  async generateOnDevice(_prompt: string): Promise<{ text: string }> {
    throw new Error('On-device LLM is not available on web.');
  }
}

export default registerWebModule(BrainDumpNativeModule, 'BrainDumpNative');
