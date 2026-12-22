import { lawMatters } from './laws.ts';

for (const law of ['huge', 'winter'] as const) lawMatters(law);
