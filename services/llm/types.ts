export type LlmBackend = 'on-device' | 'local';

export type ChatMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};
