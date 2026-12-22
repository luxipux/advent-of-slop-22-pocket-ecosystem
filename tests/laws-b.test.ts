import { lawMatters } from './laws.ts';

for (const law of ['immortal', 'moon'] as const) lawMatters(law);
