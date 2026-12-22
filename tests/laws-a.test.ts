import { lawMatters } from './laws.ts';

for (const law of ['nohunt', 'triplets'] as const) lawMatters(law);
