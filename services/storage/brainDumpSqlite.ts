/**
 * TypeScript resolves this file; Metro prefers `brainDumpSqlite.web` / `brainDumpSqlite.native`
 * over this fallback when bundling.
 */
export type {
  BrainDumpChecklistItem,
  BrainDumpEntryRow,
  BrainDumpPromptRow,
  CreateEntryInput,
  DetectedEntryType,
  EntrySource,
  EntryStatus,
} from './brainDumpSqlite.native';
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
} from './brainDumpSqlite.native';
