import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

const DB_NAME = 'brain_dump.db';

export type BrainDumpPromptRow = {
  id: number;
  createdAt: number;
  prompt: string;
  response: string | null;
  /** True when the LLM returned a response for this row. */
  llmProcessed: boolean;
  error: string | null;
};

export type EntrySource = 'text' | 'voice';
export type EntryStatus = 'pending' | 'active' | 'completed' | 'snoozed' | 'deleted';
export type DetectedEntryType = 'task' | 'reminder' | 'thought' | 'idea' | 'unknown';

export type BrainDumpChecklistItem = {
  id: string;
  text: string;
  done: boolean;
};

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

let dbPromise: Promise<SQLiteDatabase> | null = null;

async function getDb(): Promise<SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await openDatabaseAsync(DB_NAME);
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS brain_dump_prompts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          created_at INTEGER NOT NULL,
          prompt TEXT NOT NULL,
          response TEXT,
          llm_processed INTEGER NOT NULL DEFAULT 0,
          error TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_brain_dump_prompts_created_at
          ON brain_dump_prompts (created_at);
        CREATE TABLE IF NOT EXISTS brain_dump_entries (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          content TEXT NOT NULL,
          source TEXT NOT NULL DEFAULT 'text',
          status TEXT NOT NULL DEFAULT 'pending',
          detected_type TEXT NOT NULL DEFAULT 'unknown',
          transcript_raw TEXT,
          note TEXT,
          checklist_json TEXT,
          scheduled_for INTEGER,
          snoozed_until INTEGER
        );
        CREATE INDEX IF NOT EXISTS idx_brain_dump_entries_created_at
          ON brain_dump_entries (created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_brain_dump_entries_status_snoozed
          ON brain_dump_entries (status, snoozed_until, created_at DESC);
      `);
      return db;
    })();
  }
  return dbPromise;
}

/** Inserts the user prompt before calling the LLM. Returns the row id. */
export async function insertPendingPrompt(prompt: string): Promise<number> {
  const db = await getDb();
  const createdAt = Date.now();
  const result = await db.runAsync(
    `INSERT INTO brain_dump_prompts (created_at, prompt, llm_processed) VALUES (?, ?, 0)`,
    [createdAt, prompt]
  );
  return Number(result.lastInsertRowId);
}

export async function markPromptCompleteWithResponse(id: number, response: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE brain_dump_prompts SET response = ?, llm_processed = 1, error = NULL WHERE id = ?`,
    [response, id]
  );
}

export async function markPromptFailed(id: number, errorMessage: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE brain_dump_prompts SET error = ?, response = NULL, llm_processed = 0 WHERE id = ?`,
    [errorMessage, id]
  );
}

export async function listRecentPrompts(limit = 50): Promise<BrainDumpPromptRow[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    created_at: number;
    prompt: string;
    response: string | null;
    llm_processed: number;
    error: string | null;
  }>(
    `SELECT id, created_at, prompt, response, llm_processed, error
     FROM brain_dump_prompts
     ORDER BY created_at DESC
     LIMIT ?`,
    [limit]
  );
  return rows.map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    prompt: r.prompt,
    response: r.response,
    llmProcessed: r.llm_processed === 1,
    error: r.error,
  }));
}

export async function createEntry(input: CreateEntryInput): Promise<number> {
  const db = await getDb();
  const now = Date.now();
  const source: EntrySource = input.source ?? 'text';
  const result = await db.runAsync(
    `INSERT INTO brain_dump_entries (
      created_at, updated_at, content, source, status, detected_type, transcript_raw
    ) VALUES (?, ?, ?, ?, 'pending', 'unknown', ?)`,
    [now, now, input.content, source, input.transcriptRaw ?? null]
  );
  return Number(result.lastInsertRowId);
}

export async function updateEntryType(id: number, detectedType: DetectedEntryType): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE brain_dump_entries
     SET detected_type = ?, status = CASE WHEN status = 'pending' THEN 'active' ELSE status END, updated_at = ?
     WHERE id = ?`,
    [detectedType, Date.now(), id]
  );
}

export async function listReviewEntries(limit = 200): Promise<BrainDumpEntryRow[]> {
  const db = await getDb();
  const now = Date.now();
  const rows = await db.getAllAsync<{
    id: number;
    created_at: number;
    updated_at: number;
    content: string;
    source: EntrySource;
    status: EntryStatus;
    detected_type: DetectedEntryType;
    transcript_raw: string | null;
    note: string | null;
    checklist_json: string | null;
    scheduled_for: number | null;
    snoozed_until: number | null;
  }>(
    `SELECT id, created_at, updated_at, content, source, status, detected_type, transcript_raw, note,
            checklist_json, scheduled_for, snoozed_until
     FROM brain_dump_entries
     WHERE status IN ('pending', 'active')
        OR (status = 'snoozed' AND (snoozed_until IS NULL OR snoozed_until <= ?))
     ORDER BY created_at DESC
     LIMIT ?`,
    [now, limit]
  );
  return rows.map(mapEntryRow);
}

export async function listEntryBacklog(limit = 200): Promise<BrainDumpEntryRow[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    created_at: number;
    updated_at: number;
    content: string;
    source: EntrySource;
    status: EntryStatus;
    detected_type: DetectedEntryType;
    transcript_raw: string | null;
    note: string | null;
    checklist_json: string | null;
    scheduled_for: number | null;
    snoozed_until: number | null;
  }>(
    `SELECT id, created_at, updated_at, content, source, status, detected_type, transcript_raw, note,
            checklist_json, scheduled_for, snoozed_until
     FROM brain_dump_entries
     WHERE status NOT IN ('completed', 'deleted')
     ORDER BY created_at DESC
     LIMIT ?`,
    [limit]
  );
  return rows.map(mapEntryRow);
}

export async function getEntryById(id: number): Promise<BrainDumpEntryRow | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{
    id: number;
    created_at: number;
    updated_at: number;
    content: string;
    source: EntrySource;
    status: EntryStatus;
    detected_type: DetectedEntryType;
    transcript_raw: string | null;
    note: string | null;
    checklist_json: string | null;
    scheduled_for: number | null;
    snoozed_until: number | null;
  }>(
    `SELECT id, created_at, updated_at, content, source, status, detected_type, transcript_raw, note,
            checklist_json, scheduled_for, snoozed_until
     FROM brain_dump_entries
     WHERE id = ?
     LIMIT 1`,
    [id]
  );
  return row ? mapEntryRow(row) : null;
}

export async function markEntryCompleted(id: number): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE brain_dump_entries
     SET status = 'completed', updated_at = ?
     WHERE id = ?`,
    [Date.now(), id]
  );
}

export async function snoozeEntry(id: number, snoozedUntil: number): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE brain_dump_entries
     SET status = 'snoozed', snoozed_until = ?, updated_at = ?
     WHERE id = ?`,
    [snoozedUntil, Date.now(), id]
  );
}

export async function deleteEntry(id: number): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE brain_dump_entries
     SET status = 'deleted', updated_at = ?
     WHERE id = ?`,
    [Date.now(), id]
  );
}

export async function scheduleEntry(id: number, scheduledFor: number): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE brain_dump_entries
     SET scheduled_for = ?, updated_at = ?
     WHERE id = ?`,
    [scheduledFor, Date.now(), id]
  );
}

export async function updateEntryDetails(
  id: number,
  updates: { content?: string; note?: string | null; checklist?: BrainDumpChecklistItem[] }
): Promise<void> {
  const db = await getDb();
  const current = await getEntryById(id);
  if (!current) return;
  await db.runAsync(
    `UPDATE brain_dump_entries
     SET content = ?, note = ?, checklist_json = ?, updated_at = ?
     WHERE id = ?`,
    [
      updates.content ?? current.content,
      updates.note ?? current.note,
      JSON.stringify(updates.checklist ?? current.checklist),
      Date.now(),
      id,
    ]
  );
}

function mapEntryRow(r: {
  id: number;
  created_at: number;
  updated_at: number;
  content: string;
  source: EntrySource;
  status: EntryStatus;
  detected_type: DetectedEntryType;
  transcript_raw: string | null;
  note: string | null;
  checklist_json: string | null;
  scheduled_for: number | null;
  snoozed_until: number | null;
}): BrainDumpEntryRow {
  return {
    id: r.id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    content: r.content,
    source: r.source,
    status: r.status,
    detectedType: r.detected_type,
    transcriptRaw: r.transcript_raw,
    note: r.note,
    checklist: parseChecklist(r.checklist_json),
    scheduledFor: r.scheduled_for,
    snoozedUntil: r.snoozed_until,
  };
}

function parseChecklist(raw: string | null): BrainDumpChecklistItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as BrainDumpChecklistItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
