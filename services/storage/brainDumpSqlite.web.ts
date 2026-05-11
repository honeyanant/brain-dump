export type BrainDumpPromptRow = {
  id: number;
  createdAt: number;
  prompt: string;
  response: string | null;
  llmProcessed: boolean;
  error: string | null;
};

export type EntrySource = 'text' | 'voice';
export type EntryStatus = 'pending' | 'active' | 'completed' | 'snoozed' | 'deleted';
export type DetectedEntryType = 'task' | 'reminder' | 'thought' | 'idea' | 'unknown';
export type BrainDumpChecklistItem = { id: string; text: string; done: boolean };
export type BrainDumpEntryRow = {
  id: number;
  createdAt: number;
  updatedAt: number;
  content: string;
  source: EntrySource;
  status: EntryStatus;
  detectedType: DetectedEntryType;
  transcriptRaw: string | null;
  note: string | null;
  checklist: BrainDumpChecklistItem[];
  scheduledFor: number | null;
  snoozedUntil: number | null;
};
export type CreateEntryInput = {
  content: string;
  source?: EntrySource;
  transcriptRaw?: string | null;
};

export async function insertPendingPrompt(_prompt: string): Promise<number> {
  throw new Error('SQLite history is only available in the iOS/Android app.');
}

export async function markPromptCompleteWithResponse(_id: number, _response: string): Promise<void> {}

export async function markPromptFailed(_id: number, _errorMessage: string): Promise<void> {}

export async function listRecentPrompts(_limit = 50): Promise<BrainDumpPromptRow[]> {
  return [];
}

export async function createEntry(_input: CreateEntryInput): Promise<number> {
  throw new Error('Entry storage is only available in the iOS/Android app.');
}
export async function updateEntryType(_id: number, _detectedType: DetectedEntryType): Promise<void> {}
export async function listReviewEntries(_limit = 200): Promise<BrainDumpEntryRow[]> {
  return [];
}
export async function listEntryBacklog(_limit = 200): Promise<BrainDumpEntryRow[]> {
  return [];
}
export async function getEntryById(_id: number): Promise<BrainDumpEntryRow | null> {
  return null;
}
export async function markEntryCompleted(_id: number): Promise<void> {}
export async function snoozeEntry(_id: number, _snoozedUntil: number): Promise<void> {}
export async function deleteEntry(_id: number): Promise<void> {}
export async function scheduleEntry(_id: number, _scheduledFor: number): Promise<void> {}
export async function updateEntryDetails(
  _id: number,
  _updates: { content?: string; note?: string | null; checklist?: BrainDumpChecklistItem[] }
): Promise<void> {}
