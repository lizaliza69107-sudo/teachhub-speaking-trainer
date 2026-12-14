import type { Correction, IeltsQuestion, VocabularySuggestion } from '../state/types';

/** Clearly labelled sample / demo data for Phase 1 UI only. */
export const SAMPLE_CORRECTIONS: Correction[] = [
  {
    id: 'sample-1',
    original: 'I am living here since three years.',
    corrected: 'I have been living here for three years.',
    explanation: 'Use present perfect continuous with “for” + duration for actions that started in the past and continue now.',
  },
  {
    id: 'sample-2',
    original: 'She suggested me to take the exam.',
    corrected: 'She suggested that I take the exam.',
    explanation: '“Suggest” is not followed by an object + infinitive; use a that-clause or “suggest + -ing”.',
  },
  {
    id: 'sample-3',
    original: 'The informations was useful.',
    corrected: 'The information was useful.',
    explanation: '“Information” is uncountable in English — no plural “s”, and it takes a singular verb.',
  },
];

export const SAMPLE_VOCABULARY: VocabularySuggestion[] = [
  {
    word: 'articulate',
    meaning: 'Express thoughts clearly and effectively (sample suggestion).',
  },
  {
    word: 'nuance',
    meaning: 'A subtle difference in meaning or expression (sample suggestion).',
  },
  {
    word: 'coherent',
    meaning: 'Logical and consistent; easy to follow (sample suggestion).',
  },
];

/** Tiny set of sample / AI-generated IELTS-style placeholder questions. Not real exam items. */
export const IELTS_PLACEHOLDER_QUESTIONS: IeltsQuestion[] = [
  {
    id: 'p1-hometown',
    part: 1,
    topic: 'Hometown',
    text: 'Where is your hometown, and what do you like most about living there? (Sample / AI-generated IELTS-style placeholder — not a real exam question.)',
    isPlaceholder: true,
  },
  {
    id: 'p1-work',
    part: 1,
    topic: 'Work & study',
    text: 'Do you work or are you a student? What do you enjoy about it? (Sample / AI-generated IELTS-style placeholder — not a real exam question.)',
    isPlaceholder: true,
  },
  {
    id: 'p1-hobbies',
    part: 1,
    topic: 'Free time',
    text: 'What do you usually do in your free time? (Sample / AI-generated IELTS-style placeholder — not a real exam question.)',
    isPlaceholder: true,
  },
  {
    id: 'p2-memorable-trip',
    part: 2,
    topic: 'Travel',
    text: 'Describe a memorable trip you have taken. You should say: where you went, who you went with, what you did, and explain why it was memorable. (Sample / AI-generated IELTS-style placeholder — not a real exam question.)',
    isPlaceholder: true,
  },
  {
    id: 'p2-helpful-person',
    part: 2,
    topic: 'People',
    text: 'Describe a person who has helped you. You should say: who the person is, how they helped you, how you felt, and explain why their help was important. (Sample / AI-generated IELTS-style placeholder — not a real exam question.)',
    isPlaceholder: true,
  },
  {
    id: 'p3-travel-tech',
    part: 3,
    topic: 'Travel & technology',
    text: 'How has technology changed the way people travel? (Sample / AI-generated IELTS-style placeholder — not a real exam question.)',
    isPlaceholder: true,
  },
  {
    id: 'p3-community',
    part: 3,
    topic: 'Community',
    text: 'What can communities do to support young people more effectively? (Sample / AI-generated IELTS-style placeholder — not a real exam question.)',
    isPlaceholder: true,
  },
];

export const IELTS_TOPICS_BY_PART: Record<1 | 2 | 3, string[]> = {
  1: ['Hometown', 'Work & study', 'Free time'],
  2: ['Travel', 'People'],
  3: ['Travel & technology', 'Community'],
};
