export type AppMode = 'free-talk' | 'ielts';

export type Screen =
  | 'welcome'
  | 'free-talk'
  | 'ielts-setup'
  | 'ielts-session'
  | 'results'
  | 'account'
  | 'billing'
  | 'admin';

export type MicStatus = 'idle' | 'listening' | 'speaking' | 'paused' | 'error';

export type IeltsPart = 1 | 2 | 3;

export type IeltsPhase = 'setup' | 'prep' | 'speaking' | 'done';

export interface Correction {
  id: string;
  original: string;
  corrected: string;
  explanation: string;
}

export interface VocabularySuggestion {
  word: string;
  meaning: string;
}

export interface SessionResults {
  mode: AppMode;
  durationSeconds: number;
  corrections: Correction[];
  vocabulary: VocabularySuggestion[];
  /** Unofficial estimate placeholder only — not a real IELTS score. */
  ieltsEstimate?: {
    fluency: string;
    lexical: string;
    grammar: string;
    pronunciation: string;
    overall: string;
    disclaimer: string;
  };
}

export interface IeltsQuestion {
  id: string;
  part: IeltsPart;
  topic: string;
  text: string;
  /** Always true in Phase 1 — sample / AI-generated IELTS-style placeholders. */
  isPlaceholder: true;
}
