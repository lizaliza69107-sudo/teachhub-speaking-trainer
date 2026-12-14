/** Canonical Speak packages — Free Talk + IELTS share one minute balance. */

export const FREE_TRIAL_MINUTES = 2;
export const LESSON_BONUS_MINUTES = 10;

export const PACKAGE_CATALOG = [
  {
    id: 'speak-mini',
    name: 'Speak Mini',
    priceEur: 5,
    priceEurCents: 500,
    minutes: 15,
    validityDays: null,
    featured: false,
    description: '€5 for 15 voice minutes.',
  },
  {
    id: 'speak-plus',
    name: 'Speak Plus',
    priceEur: 10,
    priceEurCents: 1000,
    minutes: 30,
    validityDays: null,
    featured: true,
    description: '€10 for 30 voice minutes — featured package.',
  },
  {
    id: 'speak-weekly',
    name: 'Speak Weekly',
    priceEur: 16,
    priceEurCents: 1600,
    minutes: 60,
    validityDays: 7,
    featured: false,
    description: '€16 for 60 minutes, valid 7 days after purchase.',
  },
];

export function packageById(id) {
  return PACKAGE_CATALOG.find((p) => p.id === id) || null;
}
