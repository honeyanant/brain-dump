/**
 * Re-exports SQLite helpers from a non-platform file so Metro can resolve
 * `brainDumpSqlite.web` on web even when the UI lives in `*.native.tsx`.
 */
export type {
  BrainDumpChecklistItem,
  BrainDumpEntryRow,
  BrainDumpPromptRow,
  CreateEntryInput,
  DetectedEntryType,
  EntrySource,
  EntryStatus,
} from './brainDumpSqlite';
export {
  createEntry,
  deleteEntry,
  getEntryById,
  insertPendingPrompt,
  listEntryBacklog,
  listRecentPrompts,
  listReviewEntries,
  markEntryCompleted,
  markPromptCompleteWithResponse,
  markPromptFailed,
  scheduleEntry,
  snoozeEntry,
  updateEntryDetails,
  updateEntryType,
} from './brainDumpSqlite';
