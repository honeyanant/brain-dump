import { LLMService } from '@/services/llm/llmService';

const SYSTEM_PROMPT = `You are a calm, helpful assistant inside a brain dump app.

Your goal is to take raw, messy thoughts and suggest the most logical and next best action.

Task: Analyze the user's input and provide a single, actionable suggestion based on these categories:
Time-Based: If they mention a time/day (e.g., "tomorrow"), suggest a specific reminder slot.
Project-Based: If they mention work or specific topics, suggest a category.
Context-Aware: If it’s a generic task, suggest a "Review" time.
If unclear, suggest to keep or revisit.
If it’s random, suggest deleting the task.
If user mentions remind, then suggest a specific time to schedule the task.

Tone:
- Professional, minimalist, and helpful. Do not be wordy.
- No exclamation marks
- No emojis

Reply with ONLY the suggestion: one short sentence, at most 10 words. No labels, no quotes, no preamble.`;

/** Phrases the model often regurgitates from the flattened system prompt. */
const INSTRUCTION_ECHO_SNIPPETS = [
  'single full sentence',
  'no lists, no second sentence',
  'maximum of 10 words',
  'maximum of ten words',
  'output format',
  'system rules',
  'actionable suggestion based on these categories',
  'do not be wordy',
  'no emojis',
  'no exclamation marks',
];

function lineLooksLikeInstructions(line: string): boolean {
  const t = line.trim();
  if (!t) return true;
  if (/^(you are|your goal|task:|tone:|output format:|rules:|time-based:|project-based:|context-aware:)/i.test(t))
    return true;
  if (/^reply with only/i.test(t)) return true;
  if (/^if unclear,?\s*suggest\b/i.test(t)) return true;
  if (/^if it'?s random,?\s*suggest\b/i.test(t)) return true;
  if (/^if user mentions remind/i.test(t)) return true;
  if (/^[-•]\s*(professional|no exclamation|no emoji)/i.test(t)) return true;
  if (/^(user|assistant|system)\s*:/i.test(t)) return true;
  const lower = t.toLowerCase();
  for (const snip of INSTRUCTION_ECHO_SNIPPETS) {
    if (lower.includes(snip)) return true;
  }
  if (/\bmaximum of\s+\d+\s+words\b/i.test(t)) return true;
  return false;
}

function stripInstructionEchoes(raw: string): string {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const kept = lines.filter((l) => !lineLooksLikeInstructions(l));
  if (kept.length > 0) return kept.join(' ').replace(/\s+/g, ' ').trim();
  return '';
}

function cleanSuggestion(raw: string): string {
  let s = stripInstructionEchoes(raw);
  s = s.replace(/\s+/g, ' ').trim();
  s = s.replace(/^["'`]+|["'`]+$/g, '').trim();
  s = s.replace(/!/g, '');

  const sentences = s
    .split(/(?<=[.?!])\s+/)
    .map((x) => x.trim())
    .filter(Boolean);

  const sentenceIsJunk = (text: string) => lineLooksLikeInstructions(text);

  let candidate = sentences.find((line) => !sentenceIsJunk(line)) ?? '';
  if (!candidate && s && !lineLooksLikeInstructions(s)) candidate = s;
  candidate = candidate.replace(/^(suggestion:|answer:|reply with only:?)\s*/i, '').trim();

  if (!candidate || lineLooksLikeInstructions(candidate)) return 'Keep as thought.';
  if (!/[.?!]$/.test(candidate)) candidate += '.';
  return candidate;
}

export async function suggestNextBestAction(input: string): Promise<string> {
  const text = input.trim();
  if (!text) return 'Review later.';

  try {
    const reply = await LLMService.chat([
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: text },
    ]);
    return cleanSuggestion(reply);
  } catch {
    return 'Review later.';
  }
}
